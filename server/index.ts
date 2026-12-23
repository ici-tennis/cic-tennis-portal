import express from 'express'
import cors from 'cors'
import path from 'path'
import fs from 'fs'
import crypto from 'node:crypto'
import { fileURLToPath } from 'url'
import db, {
  DB_PATH,
  getAcademySetting,
  getAllAcademySettings,
  initializeDatabase,
  migratePlaintextPasswords,
  setAcademySetting,
} from './db.js'
import { seedDatabase } from './seed.js'
import {
  buildSafeUpdate,
  hashPassword,
  isManagerRole,
  isStaffRole,
  requireAuth,
  requireRole,
  signToken,
  verifyPassword,
  verifyToken,
} from './auth.js'
import { getActiveResendKey, isEmailConfigured, sendEmail } from './email.js'
import {
  createPaymentIntent,
  getActiveMollieKey,
  getActiveStripeKey,
  getActiveTikkieKey,
  getPaymentProviderConfig,
  getTikkiePaymentRequest,
  isTikkieSandbox,
  subscribeTikkieWebhook,
} from './payments.js'
import {
  buildMandateDocument,
  buildPain008,
  isValidCreditorId,
  isValidIban,
  mandateAuthorisation,
  mandateReference,
  normalizeIban,
} from './sepa.js'
import {
  dueDateFor,
  getBillingProfile,
  isBillingProfileId,
  listBillingProfiles,
  nextInvoiceNumber,
  publicBillingProfile,
  cents,
  invoiceVatLines,
  reportPeriod,
  vatFromGross,
  vatOnNet,
} from './billing.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)
app.use(cors())
app.use(express.json({ limit: '10mb' }))
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=()')
  next()
})

const authRateWindows = new Map<string, number[]>()
function authRateLimit(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (process.env.DISABLE_RATE_LIMIT === '1') return next()
  const ip = req.ip || req.socket.remoteAddress || 'unknown'
  const now = Date.now()
  const windowMs = 15 * 60 * 1000
  const maxAttempts = 30
  const timestamps = (authRateWindows.get(ip) || []).filter((ts) => now - ts < windowMs)
  if (timestamps.length >= maxAttempts) {
    const retryAfter = Math.ceil((windowMs - (now - timestamps[0])) / 1000)
    res.setHeader('Retry-After', String(retryAfter))
    return res.status(429).json({ error: 'Too many authentication attempts, try again later.' })
  }
  timestamps.push(now)
  authRateWindows.set(ip, timestamps)
  next()
}

const apiRateWindows = new Map<string, number[]>()
function apiRateLimit(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (
    process.env.DISABLE_RATE_LIMIT === '1' ||
    req.path === '/health' ||
    req.path === '/stream'
  ) {
    return next()
  }
  const ip = req.ip || req.socket.remoteAddress || 'unknown'
  const now = Date.now()
  const windowMs = 60 * 1000
  const maxRequests = 300
  const timestamps = (apiRateWindows.get(ip) || []).filter((ts) => now - ts < windowMs)
  if (timestamps.length >= maxRequests) {
    return res.status(429).json({ error: 'Rate limit exceeded, please slow down.' })
  }
  timestamps.push(now)
  apiRateWindows.set(ip, timestamps)
  next()
}
app.use('/api', apiRateLimit)

// Initialize DB + seed + migrate plaintext passwords
initializeDatabase()
seedDatabase()
migratePlaintextPasswords()

// ─── Helpers ─────────────────────────────────────────────────────────────────

const VIP_RANK: Record<string, number> = {
  standard: 0,
  priority: 1,
  gold: 2,
  platinum: 3,
}

const MAERO_TIERS = ['priority', 'gold', 'platinum'] as const

/** Een goedgekeurde Maéro-aanmelding die nog op een account wacht, toepassen op dit account. */
function applyApprovedMembership(userId: string, email: string) {
  const app = db
    .prepare(
      `SELECT id, tier FROM membership_applications
       WHERE status = 'approved' AND user_id IS NULL AND LOWER(email) = LOWER(?)
       ORDER BY datetime(decided_at) DESC LIMIT 1`,
    )
    .get(email) as { id: string; tier: string } | undefined
  if (!app) return
  db.prepare('UPDATE users SET vip_tier = ? WHERE id = ?').run(app.tier, userId)
  db.prepare('UPDATE membership_applications SET user_id = ? WHERE id = ?').run(userId, app.id)
}

function parseJsonCols<T extends Record<string, unknown>>(row: T, ...cols: string[]): T {
  if (!row) return row
  const copy = { ...row }
  for (const col of cols) {
    if (typeof (copy as any)[col] === 'string') {
      try {
        ;(copy as any)[col] = JSON.parse((copy as any)[col])
      } catch {
        /* keep as-is */
      }
    }
  }
  return copy
}

function parseRows<T extends Record<string, unknown>>(rows: T[], ...cols: string[]): T[] {
  return rows.map((r) => parseJsonCols(r, ...cols))
}

function sanitizeUser(user: any) {
  if (!user) return null
  const { password_hash, ...safe } = user
  const clubs = db
    .prepare('SELECT club_id FROM user_club_assignments WHERE user_id = ?')
    .all(user.id) as { club_id: string }[]
  const methods = db
    .prepare('SELECT method FROM user_payment_methods WHERE user_id = ?')
    .all(user.id) as { method: string }[]
  return {
    ...safe,
    is_active: Boolean(user.is_active),
    club_ids: clubs.map((c) => c.club_id),
    allowed_payment_methods: methods.length > 0 ? methods.map((m) => m.method) : ['sepa'],
  }
}

function escapeHtml(v: string) {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

function createNotification(
  userId: string,
  title: string,
  message: string,
  type = 'info',
  link?: string,
) {
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, type, read, link)
     VALUES (?, ?, ?, ?, ?, 0, ?)`,
  ).run(crypto.randomUUID(), userId, title, message, type, link || null)
  pushRealtimeEvent([userId], 'notification', { title, type, link: link || null })
}

const sseClients = new Map<string, Set<express.Response>>()

function pushRealtimeEvent(
  userIds: string[] | 'all',
  eventName: string,
  payload: Record<string, unknown>,
) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`
  if (userIds === 'all') {
    for (const clients of sseClients.values()) {
      for (const client of clients) {
        try {
          client.write(frame)
        } catch {
          /* ignore closed stream */
        }
      }
    }
    return
  }
  for (const uid of new Set(userIds)) {
    const clients = sseClients.get(uid)
    if (!clients) continue
    for (const client of clients) {
      try {
        client.write(frame)
      } catch {
        /* ignore closed stream */
      }
    }
  }
}

function recordAudit(
  actor: { id?: string; full_name?: string } | undefined,
  action: string,
  targetType: string,
  targetId: string | null,
  details?: string,
) {
  try {
    db.prepare(
      `INSERT INTO audit_logs (id, actor_id, actor_name, action, target_type, target_id, details)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      actor?.id || null,
      actor?.full_name || 'System',
      action,
      targetType,
      targetId,
      details || null,
    )
  } catch {
    /* ignore if audit_logs unavailable */
  }
}

function getManagedUserIds(userId: string): string[] {
  const rows = db
    .prepare('SELECT child_id FROM family_links WHERE parent_id = ?')
    .all(userId) as { child_id: string }[]
  return [userId, ...rows.map((r) => r.child_id)]
}

function formatBookingRow(r: any) {
  const participants = db
    .prepare(
      `SELECT bp.user_id, u.full_name, bp.attendance
       FROM booking_participants bp
       INNER JOIN users u ON bp.user_id = u.id
       WHERE bp.booking_id = ?`,
    )
    .all(r.id) as { user_id: string; full_name: string; attendance: string | null }[]

  return {
    id: r.id,
    user_id: r.user_id,
    coach_id: r.coach_id,
    club_id: r.club_id,
    court_id: r.court_id || undefined,
    court_name: r.court_name || undefined,
    court_surface: r.court_surface || undefined,
    court_indoor: r.court_indoor !== null && r.court_indoor !== undefined ? Boolean(r.court_indoor) : undefined,
    drill_template_id: r.drill_template_id || undefined,
    drill_title: r.drill_title || undefined,
    drill_description: r.drill_description || undefined,
    user_package_id: r.user_package_id || undefined,
    date: r.date,
    start_time: r.start_time,
    end_time: r.end_time,
    duration: r.duration,
    status: r.status,
    lesson_type: r.lesson_type || 'private',
    max_participants: r.max_participants || 1,
    recurrence_group_id: r.recurrence_group_id || undefined,
    notes: r.notes,
    coach_notes: r.coach_notes || undefined,
    attendance: r.attendance || undefined,
    participants: participants.map((p) => ({
      user_id: p.user_id,
      full_name: p.full_name,
      attendance: p.attendance || undefined,
    })),
    created_at: r.created_at,
    user: r.user_name
      ? {
          id: r.user_id,
          email: r.user_email,
          full_name: r.user_name,
          role: r.user_role,
          vip_tier: r.user_vip,
          created_at: '',
        }
      : undefined,
    coach: r.coach_name
      ? {
          id: r.coach_id,
          email: r.coach_email,
          full_name: r.coach_name,
          role: r.coach_role,
          vip_tier: r.coach_vip,
          created_at: '',
        }
      : undefined,
    club: r.club_name
      ? {
          id: r.club_id,
          name: r.club_name,
          location: r.club_location,
          courts_day: r.courts_day,
          courts_evening: r.courts_evening,
          facilities: (() => {
            try {
              return JSON.parse(r.club_facilities || '[]')
            } catch {
              return []
            }
          })(),
          hourly_rate: r.hourly_rate,
          evening_rate: r.evening_rate,
          created_at: '',
        }
      : undefined,
  }
}

const BOOKING_SELECT = `
  SELECT b.*,
    u.full_name as user_name, u.email as user_email, u.role as user_role, u.vip_tier as user_vip,
    c.full_name as coach_name, c.email as coach_email, c.role as coach_role, c.vip_tier as coach_vip,
    cl.name as club_name, cl.location as club_location, cl.courts_day, cl.courts_evening,
    cl.facilities as club_facilities, cl.hourly_rate, cl.evening_rate,
    ct.name as court_name, ct.surface as court_surface, ct.indoor as court_indoor,
    dt.title as drill_title, dt.description as drill_description
  FROM bookings b
  LEFT JOIN users u ON b.user_id = u.id
  LEFT JOIN users c ON b.coach_id = c.id
  LEFT JOIN clubs cl ON b.club_id = cl.id
  LEFT JOIN courts ct ON b.court_id = ct.id
  LEFT JOIN drill_templates dt ON b.drill_template_id = dt.id
`

function getJoinedBooking(id: string) {
  const row = db.prepare(`${BOOKING_SELECT} WHERE b.id = ?`).get(id) as any
  return row ? formatBookingRow(row) : null
}

function getJoinedUserPackage(id: string) {
  const r = db
    .prepare(
      `
    SELECT up.*, u.full_name as user_name,
           p.name as package_name, p.description as package_description, p.price as package_price,
           p.lessons as package_lessons, p.validity_days as package_validity_days, p.lesson_duration as package_lesson_duration,
           p.available_days as package_available_days, p.available_times as package_available_times,
           p.package_type as package_package_type, p.club_id as package_club_id,
           p.vip_tier_required as package_vip_tier_required, p.vip_tier_upgrade as package_vip_tier_upgrade,
           p.active as package_active, p.created_at as package_created_at
    FROM user_packages up
    LEFT JOIN users u ON up.user_id = u.id
    LEFT JOIN packages p ON up.package_id = p.id
    WHERE up.id = ?
  `,
    )
    .get(id) as any
  if (!r) return null
  return {
    id: r.id,
    user_id: r.user_id,
    user_name: r.user_name,
    package_id: r.package_id,
    lessons_remaining: r.lessons_remaining,
    lessons_total: r.lessons_total,
    expires_at: r.expires_at,
    purchased_at: r.purchased_at,
    active: Boolean(r.active),
    package: r.package_name
      ? {
          id: r.package_id,
          name: r.package_name,
          description: r.package_description,
          price: r.package_price,
          lessons: r.package_lessons,
          validity_days: r.package_validity_days,
          lesson_duration: r.package_lesson_duration,
          available_days: JSON.parse(r.package_available_days || '[]'),
          available_times: JSON.parse(r.package_available_times || '[]'),
          package_type: r.package_package_type,
          club_id: r.package_club_id,
          vip_tier_required: r.package_vip_tier_required,
          vip_tier_upgrade: r.package_vip_tier_upgrade,
          active: Boolean(r.package_active),
          created_at: r.package_created_at,
        }
      : undefined,
  }
}

// ─── HEALTH ──────────────────────────────────────────────────────────────────

app.get('/api/health', (_req, res) => {
  try {
    db.prepare('SELECT 1').get()
    res.json({
      status: 'ok',
      db_ok: true,
      uptime_seconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    })
  } catch {
    res.status(503).json({
      status: 'error',
      db_ok: false,
      uptime_seconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    })
  }
})

// ─── PUBLIC INTAKE (/proefles) ──────────────────────────────────────────────

app.get('/api/public/clubs', (_req, res) => {
  const clubs = db.prepare('SELECT id, name, location FROM clubs ORDER BY sort_order, name').all()
  res.json(clubs)
})

app.post('/api/public/trial-requests', authRateLimit, (req, res) => {
  const fullName = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : ''
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() || null : null
  const clubId = req.body?.club_id ? String(req.body.club_id) : null
  const level = ['beginner', 'intermediate', 'advanced', 'competition'].includes(
    String(req.body?.experience_level || ''),
  )
    ? String(req.body.experience_level)
    : 'beginner'
  const preferredDays = Array.isArray(req.body?.preferred_days)
    ? req.body.preferred_days.map(String).slice(0, 7)
    : []
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() || null : null

  if (!fullName || !email || !email.includes('@')) {
    return res.status(400).json({ error: 'Naam en geldig e-mailadres zijn verplicht' })
  }

  const id = crypto.randomUUID()
  db.transaction(() => {
    db.prepare(
      `INSERT INTO trial_requests (id, full_name, email, phone, club_id, experience_level, preferred_days, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    ).run(id, fullName, email, phone, clubId, level, JSON.stringify(preferredDays), notes)

    const managers = db
      .prepare("SELECT id FROM users WHERE role IN ('manager', 'owner') AND is_active = 1")
      .all() as { id: string }[]
    for (const m of managers) {
      createNotification(
        m.id,
        'Nieuwe proefles-aanvraag',
        `${fullName} (${email}) heeft een proefles aangevraagd.`,
        'info',
        '/players',
      )
    }
  })()

  sendEmail({
    to: email,
    subject: 'CIC Tennis — Proefles-aanvraag ontvangen!',
    html: `<p>Beste ${fullName},</p><p>Bedankt voor je aanvraag bij CIC Tennis Academy! Een van onze coaches of managers neemt snel contact met je op om een proefles in te plannen.</p>`,
  }).catch(() => {})

  pushRealtimeEvent('all', 'trial_updated', { trial_id: id })
  const created = db.prepare('SELECT * FROM trial_requests WHERE id = ?').get(id) as any
  res.status(201).json(parseJsonCols(created, 'preferred_days'))
})

// ─── PUBLIC WIDGET API (read-only catalogue + enquiry, used by cic-widgets.js) ───

app.get('/api/public/packages', (req, res) => {
  const clubId = req.query.club_id ? String(req.query.club_id) : null
  const type = req.query.type ? String(req.query.type) : null
  const rows = db
    .prepare(
      `SELECT p.id, p.name, p.description, p.price, p.lessons, p.validity_days, p.lesson_duration,
              p.package_type, p.club_id, c.name AS club_name, p.no_membership,
              p.age_group, p.group_size, p.weeks, p.location, p.court_type, p.course_code,
              p.lesson_time, p.available_days, p.private_lesson, p.duo_lesson
       FROM packages p LEFT JOIN clubs c ON c.id = p.club_id
       WHERE p.active = 1 AND p.vip_tier_required IS NULL
         AND (? IS NULL OR p.club_id = ?) AND (? IS NULL OR p.package_type = ?)
       ORDER BY p.price`,
    )
    .all(clubId, clubId, type, type) as any[]
  res.setHeader('Cache-Control', 'public, max-age=60')
  res.json(
    rows.map((p) => ({
      ...p,
      no_membership: Boolean(p.no_membership),
      private_lesson: Boolean(p.private_lesson),
      duo_lesson: Boolean(p.duo_lesson),
      available_days: (() => {
        try {
          return JSON.parse(p.available_days || '[]')
        } catch {
          return []
        }
      })(),
    })),
  )
})

app.get('/api/public/events', (req, res) => {
  const clubId = req.query.club_id ? String(req.query.club_id) : null
  const type = req.query.type ? String(req.query.type) : null
  const today = new Date().toISOString().slice(0, 10)
  const rows = db
    .prepare(
      `SELECT e.id, e.title, e.description, e.event_type, e.date, e.start_time, e.end_time,
              e.location, e.club_id, c.name AS club_name, e.capacity, e.registered_count,
              e.ticket_price, e.junior_only
       FROM events e LEFT JOIN clubs c ON c.id = e.club_id
       WHERE e.status = 'open' AND e.vip_only = 0 AND e.date >= ?
         AND (? IS NULL OR e.club_id = ?) AND (? IS NULL OR e.event_type = ?)
       ORDER BY e.date, e.start_time`,
    )
    .all(today, clubId, clubId, type, type) as any[]
  res.setHeader('Cache-Control', 'public, max-age=60')
  res.json(
    rows.map((e) => ({
      ...e,
      junior_only: Boolean(e.junior_only),
      spots_left: e.capacity > 0 ? Math.max(0, e.capacity - e.registered_count) : null,
    })),
  )
})

// A visitor asks for a package, an event or a trial from the website. It lands in the
// same inbox as trial requests (managers get a notification), tagged with what was asked.
app.post('/api/public/enquiries', authRateLimit, (req, res) => {
  const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const fullName = str(req.body?.full_name, 120)
  const email = str(req.body?.email, 200).toLowerCase()
  const phone = str(req.body?.phone, 40) || null
  const message = str(req.body?.message, 1000)
  const kind = ['package', 'event', 'trial'].includes(str(req.body?.kind)) ? str(req.body?.kind) : 'trial'
  const itemId = str(req.body?.item_id, 80)
  const source = str(req.body?.source, 200)

  if (!fullName || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return res.status(400).json({ error: 'Naam en geldig e-mailadres zijn verplicht' })
  }

  let label = 'Proefles'
  let clubId: string | null = req.body?.club_id ? String(req.body.club_id) : null
  if (kind === 'package') {
    const p = db.prepare('SELECT name, club_id FROM packages WHERE id = ? AND active = 1').get(itemId) as any
    if (!p) return res.status(404).json({ error: 'Pakket niet gevonden' })
    label = `Pakket: ${p.name}`
    clubId = p.club_id || clubId
  } else if (kind === 'event') {
    const e = db.prepare("SELECT title, club_id FROM events WHERE id = ? AND status = 'open'").get(itemId) as any
    if (!e) return res.status(404).json({ error: 'Event niet gevonden' })
    label = `Event: ${e.title}`
    clubId = e.club_id || clubId
  }
  if (clubId && !db.prepare('SELECT 1 FROM clubs WHERE id = ?').get(clubId)) clubId = null

  const notes = [`[Website · ${label}]`, message, source && `Bron: ${source}`].filter(Boolean).join('\n')
  const id = crypto.randomUUID()
  db.transaction(() => {
    db.prepare(
      `INSERT INTO trial_requests (id, full_name, email, phone, club_id, experience_level, preferred_days, notes, status)
       VALUES (?, ?, ?, ?, ?, 'beginner', '[]', ?, 'pending')`,
    ).run(id, fullName, email, phone, clubId, notes)
    const managers = db
      .prepare("SELECT id FROM users WHERE role IN ('manager', 'owner') AND is_active = 1")
      .all() as { id: string }[]
    for (const m of managers) {
      createNotification(
        m.id,
        'Nieuwe aanvraag via de website',
        `${fullName} (${email}) — ${label}`,
        'info',
        '/players',
      )
    }
  })()

  sendEmail({
    to: email,
    subject: 'Aanvraag ontvangen',
    html: `<p>Beste ${escapeHtml(fullName)},</p><p>Bedankt voor je aanvraag (${escapeHtml(label)}). We nemen snel contact met je op.</p>`,
  }).catch(() => {})

  pushRealtimeEvent('all', 'trial_updated', { trial_id: id })
  res.status(201).json({ ok: true, id })
})

// ─── MAÉRO-LIDMAATSCHAP (aanmelding via join.html op de Maéro-site) ─────────

app.post('/api/public/memberships', authRateLimit, (req, res) => {
  const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const fullName = str(req.body?.full_name, 120).replace(/\s+/g, ' ')
  const email = str(req.body?.email, 200).toLowerCase()
  const tier = str(req.body?.tier, 20).toLowerCase()
  const lang = str(req.body?.lang, 5) === 'nl' ? 'nl' : 'en'
  if (!fullName || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return res.status(400).json({ error: 'Naam en geldig e-mailadres zijn verplicht' })
  }
  if (!(MAERO_TIERS as readonly string[]).includes(tier)) {
    return res.status(400).json({ error: 'Kies Priority, Gold of Platinum' })
  }
  const label = tier.charAt(0).toUpperCase() + tier.slice(1)
  const id = crypto.randomUUID()
  db.transaction(() => {
    db.prepare(
      'INSERT INTO membership_applications (id, full_name, email, tier, lang) VALUES (?, ?, ?, ?, ?)',
    ).run(id, fullName, email, tier, lang)
    const managers = db
      .prepare("SELECT id FROM users WHERE role IN ('manager', 'owner') AND is_active = 1")
      .all() as { id: string }[]
    for (const m of managers) {
      createNotification(m.id, 'Nieuwe Maéro-aanmelding', `${fullName} (${email}) — ${label}`, 'info', '/users')
    }
  })()
  sendEmail({
    to: email,
    subject: lang === 'nl' ? 'Aanmelding Maéro ontvangen' : 'Maéro application received',
    html:
      lang === 'nl'
        ? `<p>Beste ${escapeHtml(fullName)},</p><p>Bedankt voor je aanmelding voor Maéro ${escapeHtml(label)}. We nemen snel contact met je op.</p>`
        : `<p>Dear ${escapeHtml(fullName)},</p><p>Thank you for applying for Maéro ${escapeHtml(label)}. We will be in touch shortly.</p>`,
  }).catch(() => {})
  res.status(201).json({ ok: true, id })
})

app.get('/api/memberships', requireAuth, requireRole('manager', 'owner'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT m.*, u.full_name AS user_name, u.vip_tier AS user_vip_tier,
              (SELECT id FROM users WHERE LOWER(email) = LOWER(m.email)) AS account_id
       FROM membership_applications m LEFT JOIN users u ON u.id = m.user_id
       ORDER BY CASE m.status WHEN 'pending' THEN 0 ELSE 1 END, datetime(m.created_at) DESC
       LIMIT 200`,
    )
    .all()
  res.json(rows)
})

app.post('/api/memberships/:id/:action', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const { id, action } = req.params as { id: string; action: string }
  if (action !== 'approve' && action !== 'reject') return res.status(400).json({ error: 'Onbekende actie' })
  const app = db.prepare('SELECT * FROM membership_applications WHERE id = ?').get(id) as any
  if (!app) return res.status(404).json({ error: 'Aanmelding niet gevonden' })
  if (app.status !== 'pending') return res.status(409).json({ error: 'Deze aanmelding is al afgehandeld' })
  let applied = false
  db.transaction(() => {
    db.prepare(
      "UPDATE membership_applications SET status = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ?",
    ).run(action === 'approve' ? 'approved' : 'rejected', req.user!.id, id)
    if (action === 'approve') {
      const user = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(app.email) as
        | { id: string }
        | undefined
      if (user) {
        applyApprovedMembership(user.id, app.email)
        createNotification(user.id, 'Welkom bij Maéro', `Je lidmaatschap is actief: ${app.tier.charAt(0).toUpperCase() + app.tier.slice(1)}`, 'success', '/')
        applied = true
      }
    }
    recordAudit(req.user, `membership_${action}`, 'membership_application', id, `${app.email} → ${app.tier}`)
  })()
  res.json({ ok: true, applied })
})

app.get(
  '/api/trial-requests',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (_req, res) => {
    const rows = db
      .prepare(
        `SELECT tr.*, cl.name as club_name
         FROM trial_requests tr
         LEFT JOIN clubs cl ON tr.club_id = cl.id
         ORDER BY CASE tr.status WHEN 'pending' THEN 0 WHEN 'contacted' THEN 1 ELSE 2 END, datetime(tr.created_at) DESC`,
      )
      .all() as any[]
    res.json(parseRows(rows, 'preferred_days'))
  },
)

app.put('/api/trial-requests/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const id = String(req.params.id)
  const nextStatus = String(req.body?.status || '')
  if (!['pending', 'contacted', 'archived'].includes(nextStatus)) {
    return res.status(400).json({ error: 'Invalid status' })
  }
  const existing = db.prepare('SELECT * FROM trial_requests WHERE id = ?').get(id)
  if (!existing) return res.status(404).json({ error: 'Trial request not found' })

  db.prepare('UPDATE trial_requests SET status = ? WHERE id = ?').run(nextStatus, id)
  pushRealtimeEvent('all', 'trial_updated', { trial_id: id })
  const updated = db
    .prepare(
      `SELECT tr.*, cl.name as club_name FROM trial_requests tr LEFT JOIN clubs cl ON tr.club_id = cl.id WHERE tr.id = ?`,
    )
    .get(id) as any
  res.json(parseJsonCols(updated, 'preferred_days'))
})

app.post(
  '/api/trial-requests/:id/convert',
  requireAuth,
  requireRole('manager', 'owner'),
  (req, res) => {
    const id = String(req.params.id)
    const trial = db.prepare('SELECT * FROM trial_requests WHERE id = ?').get(id) as any
    if (!trial) return res.status(404).json({ error: 'Trial request not found' })
    if (trial.status === 'converted') {
      return res.status(400).json({ error: 'Trial request has already been converted' })
    }

    const dup = db
      .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)')
      .get(trial.email)
    if (dup) {
      return res.status(409).json({ error: 'A user with this email already exists' })
    }

    const levelRatingMap: Record<string, { knltb: number; cic: number }> = {
      beginner: { knltb: 8.0, cic: 4.0 },
      intermediate: { knltb: 6.5, cic: 5.5 },
      advanced: { knltb: 4.5, cic: 7.0 },
      competition: { knltb: 3.5, cic: 8.0 },
    }
    const ratings = levelRatingMap[String(trial.experience_level)] || levelRatingMap.beginner
    const newUserId = crypto.randomUUID()
    const tempPassword = `cic-${crypto.randomBytes(4).toString('hex')}`
    const pwHash = hashPassword(tempPassword)

    db.transaction(() => {
      db.prepare(
        `INSERT INTO users (id, email, full_name, password_hash, phone, role, vip_tier, knltb_rating, cic_rating, is_active)
         VALUES (?, ?, ?, ?, ?, 'trainee', 'standard', ?, ?, 1)`,
      ).run(newUserId, trial.email, trial.full_name, pwHash, trial.phone || null, ratings.knltb, ratings.cic)
      applyApprovedMembership(newUserId, trial.email)

      db.prepare('INSERT OR IGNORE INTO user_payment_methods (user_id, method) VALUES (?, ?)').run(
        newUserId,
        'sepa',
      )
      if (trial.club_id) {
        db.prepare('INSERT OR IGNORE INTO user_club_assignments (user_id, club_id) VALUES (?, ?)').run(
          newUserId,
          trial.club_id,
        )
      }
      db.prepare(
        `INSERT INTO settings (user_id, key, value) VALUES (?, 'pref_days', ?)
         ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
      ).run(newUserId, trial.preferred_days || '[]')
      db.prepare(
        `INSERT INTO settings (user_id, key, value) VALUES (?, 'pref_level', ?)
         ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
      ).run(newUserId, String(trial.experience_level || 'beginner'))

      db.prepare(
        "UPDATE trial_requests SET status = 'converted', converted_user_id = ? WHERE id = ?",
      ).run(newUserId, id)

      recordAudit(
        req.user,
        'trial_converted',
        'trial_request',
        id,
        `${trial.full_name} (${trial.email}) → user ${newUserId}`,
      )
    })()

    sendEmail({
      to: trial.email,
      subject: 'Welkom bij CIC Tennis Portal — Je account is geactiveerd',
      html: `<p>Beste ${trial.full_name},</p><p>Je account bij CIC Tennis Portal is aangemaakt!</p><p>Inloggen met: <strong>${trial.email}</strong><br/>Tijdelijk wachtwoord: <strong>${tempPassword}</strong></p>`,
    }).catch(() => {})

    pushRealtimeEvent('all', 'trial_updated', { trial_id: id })

    const updatedTrial = db
      .prepare(
        `SELECT tr.*, cl.name as club_name FROM trial_requests tr LEFT JOIN clubs cl ON tr.club_id = cl.id WHERE tr.id = ?`,
      )
      .get(id) as any
    const createdUser = db.prepare('SELECT * FROM users WHERE id = ?').get(newUserId) as any
    res.status(201).json({
      trial: parseJsonCols(updatedTrial, 'preferred_days'),
      user: sanitizeUser(createdUser),
      temp_password: tempPassword,
    })
  },
)

// ─── REAL-TIME SSE STREAM ────────────────────────────────────────────────────

app.get('/api/stream', (req, res) => {
  const authHeader = req.headers.authorization
  const token =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : typeof req.query.token === 'string'
        ? req.query.token.trim()
        : ''
  const payload = token ? verifyToken(token) : null
  if (!payload) {
    return res.status(401).json({ error: 'Invalid or missing token' })
  }

  const user = db
    .prepare('SELECT id, is_active FROM users WHERE id = ?')
    .get(payload.sub) as { id: string; is_active: number } | undefined
  if (!user || user.is_active === 0) {
    return res.status(401).json({ error: 'Account inactive or not found' })
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders?.()
  res.write('event: connected\ndata: {"ok":true}\n\n')

  let set = sseClients.get(user.id)
  if (!set) {
    set = new Set()
    sseClients.set(user.id, set)
  }
  set.add(res)

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n')
    } catch {
      clearInterval(heartbeat)
    }
  }, 25000)

  req.on('close', () => {
    clearInterval(heartbeat)
    const currentSet = sseClients.get(user.id)
    if (currentSet) {
      currentSet.delete(res)
      if (currentSet.size === 0) sseClients.delete(user.id)
    }
  })
})

// ─── PUBLIC AUTH ─────────────────────────────────────────────────────────────

app.post('/api/auth/signin', authRateLimit, (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password required' })
  }

  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email) as any
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid credentials' })
  }
  if (user.is_active === 0) {
    return res.status(403).json({ error: 'Account is deactivated' })
  }

  // Upgrade legacy plaintext password if needed
  if (!String(user.password_hash).startsWith('scrypt$')) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), user.id)
  }

  db.prepare('UPDATE users SET last_login = ? WHERE id = ?').run(new Date().toISOString(), user.id)
  const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as any
  const token = signToken({ sub: user.id, role: user.role, email: user.email })
  res.json({ token, user: sanitizeUser(freshUser) })
})

app.post('/api/auth/signup', authRateLimit, (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  const full_name = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : ''

  if (!email || !password || !full_name) {
    return res.status(400).json({ error: 'All fields required' })
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' })
  }

  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email)
  if (existing) {
    return res.status(409).json({ error: 'Email already exists' })
  }

  const id = crypto.randomUUID()
  const hash = hashPassword(password)
  db.transaction(() => {
    db.prepare(
      'INSERT INTO users (id, email, full_name, password_hash, role, vip_tier, is_active, last_login) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
    ).run(id, email, full_name, hash, 'trainee', 'standard', new Date().toISOString())
    db.prepare('INSERT OR IGNORE INTO user_payment_methods (user_id, method) VALUES (?, ?)').run(
      id,
      'sepa',
    )
    applyApprovedMembership(id, email)
  })()

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any
  const token = signToken({ sub: user.id, role: user.role, email: user.email })
  res.status(201).json({ token, user: sanitizeUser(user) })
})

app.post('/api/auth/forgot-password', authRateLimit, (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  if (!email) {
    return res.status(400).json({ error: 'Email is required' })
  }

  const user = db.prepare('SELECT id, email FROM users WHERE LOWER(email) = LOWER(?)').get(email) as
    | { id: string; email: string }
    | undefined

  let devResetToken: string | undefined
  if (user) {
    const token = crypto.randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    db.prepare(
      'INSERT INTO password_reset_tokens (token, user_id, expires_at, used) VALUES (?, ?, ?, 0)',
    ).run(token, user.id, expiresAt)
    const resetUrl = `${process.env.APP_URL || 'http://localhost:5173'}/reset-password?token=${token}`
    sendEmail({
      to: user.email,
      subject: 'CIC Tennis Portal — Wachtwoord resetten',
      html: `<p>Gebruik deze link om je wachtwoord te resetten: <a href="${resetUrl}">${resetUrl}</a></p>`,
      text: `Reset je wachtwoord via: ${resetUrl}`,
    }).catch(() => {})
    if (process.env.NODE_ENV !== 'production') {
      devResetToken = token
    }
  }

  res.json({
    success: true,
    message: 'If an account exists, a reset link has been sent.',
    ...(devResetToken ? { devResetToken } : {}),
  })
})

app.post('/api/auth/reset-password', authRateLimit, (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (!token || password.length < 6) {
    return res.status(400).json({ error: 'Valid token and password (min 6 chars) required' })
  }

  const row = db
    .prepare('SELECT * FROM password_reset_tokens WHERE token = ?')
    .get(token) as { token: string; user_id: string; expires_at: string; used: number } | undefined

  if (!row || row.used === 1 || new Date(row.expires_at).getTime() <= Date.now()) {
    return res.status(400).json({ error: 'Invalid or expired reset token' })
  }

  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(password),
      row.user_id,
    )
    db.prepare('UPDATE password_reset_tokens SET used = 1 WHERE token = ?').run(token)
  })()

  res.json({ success: true })
})

// ─── PROTECTED AUTH / PROFILE ────────────────────────────────────────────────

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as any
  if (!user) return res.status(404).json({ error: 'User not found' })
  res.json(sanitizeUser(user))
})

const SELF_PROFILE_COLS = [
  'full_name',
  'phone',
  'date_of_birth',
  'avatar_url',
  'knltb_rating',
  'cic_rating',
] as const

app.patch('/api/auth/me', requireAuth, (req, res) => {
  const upd = buildSafeUpdate(req.body, SELF_PROFILE_COLS)
  if (!upd) return res.status(400).json({ error: 'No valid fields to update' })
  db.prepare(`UPDATE users SET ${upd.sets} WHERE id = ?`).run(...upd.values, req.user!.id)
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as any
  res.json(sanitizeUser(user))
})

app.patch('/api/auth/user/:id', requireAuth, (req, res) => {
  const { id } = req.params
  const isSelf = id === req.user!.id
  const isMgr = isManagerRole(req.user!.role)
  if (!isSelf && !isMgr) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }

  const allowed = isMgr
    ? [...SELF_PROFILE_COLS, 'vip_tier', 'is_active']
    : [...SELF_PROFILE_COLS]

  const upd = buildSafeUpdate(req.body, allowed, ['is_active'])
  if (!upd) return res.status(400).json({ error: 'No valid fields to update' })

  db.prepare(`UPDATE users SET ${upd.sets} WHERE id = ?`).run(...upd.values, id)
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any
  if (!user) return res.status(404).json({ error: 'User not found' })
  res.json(sanitizeUser(user))
})

app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : ''
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : ''
  if (!currentPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'Current password and new password (min 6 chars) required' })
  }

  const user = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(req.user!.id) as any
  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect' })
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    req.user!.id,
  )
  res.json({ success: true })
})

app.post(
  '/api/auth/users/:id/reset-password',
  requireAuth,
  requireRole('manager', 'owner'),
  (req, res) => {
    const id = String(req.params.id)
    const target = db.prepare('SELECT id, email, role FROM users WHERE id = ?').get(id) as any
    if (!target) return res.status(404).json({ error: 'User not found' })
    if (req.user!.role === 'manager' && target.role === 'owner') {
      return res.status(403).json({ error: 'Managers cannot reset an owner password' })
    }

    const token = crypto.randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    db.prepare(
      'INSERT INTO password_reset_tokens (token, user_id, expires_at, used) VALUES (?, ?, ?, 0)',
    ).run(token, target.id, expiresAt)

    const resetLink = `/reset-password?token=${token}`
    console.log(`🔑 Admin reset link for ${target.email}: ${resetLink}`)
    res.json({ success: true, resetLink })
  },
)

// ─── USERS (management + scoped views) ───────────────────────────────────────

app.get('/api/users', requireAuth, (req, res) => {
  const role = req.user!.role
  const assignments = db.prepare('SELECT * FROM user_club_assignments').all() as any[]
  const methods = db.prepare('SELECT * FROM user_payment_methods').all() as any[]

  if (isManagerRole(role)) {
    const users = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all() as any[]
    return res.json(
      users.map((u) => {
        const { password_hash, ...safe } = u
        return {
          ...safe,
          is_active: Boolean(u.is_active),
          club_ids: assignments.filter((a) => a.user_id === u.id).map((a) => a.club_id),
          allowed_payment_methods: methods.filter((m) => m.user_id === u.id).map((m) => m.method),
        }
      }),
    )
  }

  if (role === 'coach') {
    const users = db
      .prepare("SELECT * FROM users WHERE role IN ('trainee', 'coach', 'manager') ORDER BY full_name")
      .all() as any[]
    return res.json(
      users.map((u) => {
        const { password_hash, ...safe } = u
        return {
          ...safe,
          is_active: Boolean(u.is_active),
          club_ids: assignments.filter((a) => a.user_id === u.id).map((a) => a.club_id),
        }
      }),
    )
  }

  // Trainee / beta_tester: self (full) + minimal coach directory (no PII)
  const self = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as any
  const coaches = db
    .prepare(
      "SELECT id, full_name, role, vip_tier, knltb_rating, cic_rating, avatar_url, created_at FROM users WHERE role = 'coach' AND is_active = 1 ORDER BY full_name",
    )
    .all() as any[]

  const list = [
    ...(self ? [sanitizeUser(self)] : []),
    ...coaches
      .filter((c) => c.id !== req.user!.id)
      .map((c) => ({
        ...c,
        email: '',
        is_active: true,
        club_ids: assignments.filter((a) => a.user_id === c.id).map((a) => a.club_id),
      })),
  ]
  res.json(list)
})

const ADMIN_USER_COLS = [
  'email',
  'full_name',
  'phone',
  'date_of_birth',
  'role',
  'vip_tier',
  'knltb_rating',
  'cic_rating',
  'avatar_url',
  'stripe_connect_id',
  'is_active',
] as const

app.post('/api/users', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const { club_ids, allowed_payment_methods, password, ...userData } = req.body
  const email = typeof userData.email === 'string' ? userData.email.trim().toLowerCase() : ''
  const fullName =
    typeof userData.full_name === 'string' && userData.full_name.trim()
      ? userData.full_name.trim()
      : email.split('@')[0]
  if (!email) return res.status(400).json({ error: 'Email is required' })

  const requestedRole = userData.role || 'trainee'
  if (req.user!.role === 'manager' && requestedRole === 'owner') {
    return res.status(403).json({ error: 'Managers cannot create owner accounts' })
  }

  const dup = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email)
  if (dup) return res.status(409).json({ error: 'Email already exists' })

  const id = userData.id || crypto.randomUUID()
  const pwdHash = hashPassword(typeof password === 'string' && password.length >= 6 ? password : 'demo123')

  db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, email, full_name, password_hash, role, vip_tier, is_active, phone)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      email,
      fullName,
      pwdHash,
      requestedRole,
      userData.vip_tier || 'standard',
      userData.is_active === false || userData.is_active === 0 ? 0 : 1,
      userData.phone || null,
    )
    if (!userData.vip_tier || userData.vip_tier === 'standard') applyApprovedMembership(id, email)
    if (Array.isArray(club_ids)) {
      const ins = db.prepare('INSERT OR IGNORE INTO user_club_assignments (user_id, club_id) VALUES (?, ?)')
      for (const cid of club_ids) ins.run(id, cid)
    }
    const methodsToSave =
      Array.isArray(allowed_payment_methods) && allowed_payment_methods.length > 0
        ? allowed_payment_methods
        : ['sepa']
    const insM = db.prepare('INSERT OR IGNORE INTO user_payment_methods (user_id, method) VALUES (?, ?)')
    for (const m of methodsToSave) insM.run(id, m)
  })()

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any
  res.status(201).json(sanitizeUser(created))
})

app.put('/api/users/:id', requireAuth, (req, res) => {
  const id = String(req.params.id)
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any
  if (!target) return res.status(404).json({ error: 'User not found' })

  const isMgr = isManagerRole(req.user!.role)
  const isSelf = id === req.user!.id

  // Coaches may update only their own stripe_connect_id; otherwise require manager/owner
  if (!isMgr) {
    if (!isSelf) {
      return res.status(403).json({ error: 'Insufficient permissions' })
    }
    const selfUpd = buildSafeUpdate(req.body, [...SELF_PROFILE_COLS, 'stripe_connect_id'])
    if (!selfUpd) return res.status(400).json({ error: 'No valid fields to update' })
    db.prepare(`UPDATE users SET ${selfUpd.sets} WHERE id = ?`).run(...selfUpd.values, id)
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any
    return res.json(sanitizeUser(updated))
  }

  if (req.user!.role === 'manager' && (target.role === 'owner' || req.body.role === 'owner')) {
    return res.status(403).json({ error: 'Managers cannot modify or promote to owner' })
  }

  const { club_ids, allowed_payment_methods, ...userData } = req.body
  const upd = buildSafeUpdate(userData, ADMIN_USER_COLS, ['is_active'])

  db.transaction(() => {
    if (upd) {
      db.prepare(`UPDATE users SET ${upd.sets} WHERE id = ?`).run(...upd.values, id)
    }
    if (Array.isArray(club_ids)) {
      db.prepare('DELETE FROM user_club_assignments WHERE user_id = ?').run(id)
      const ins = db.prepare('INSERT OR IGNORE INTO user_club_assignments (user_id, club_id) VALUES (?, ?)')
      for (const cid of club_ids) ins.run(id, cid)
    }
    if (Array.isArray(allowed_payment_methods)) {
      db.prepare('DELETE FROM user_payment_methods WHERE user_id = ?').run(id)
      const ins = db.prepare('INSERT OR IGNORE INTO user_payment_methods (user_id, method) VALUES (?, ?)')
      for (const m of allowed_payment_methods) ins.run(id, m)
    }
  })()

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any
  res.json(sanitizeUser(updated))
})

app.delete('/api/users/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const id = String(req.params.id)
  if (id === req.user!.id) {
    return res.status(400).json({ error: 'Cannot delete your own account' })
  }
  const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(id) as any
  if (!target) return res.status(404).json({ error: 'User not found' })
  if (req.user!.role === 'manager' && target.role === 'owner') {
    return res.status(403).json({ error: 'Managers cannot delete owner accounts' })
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(id)
  res.json({ success: true })
})

// ─── CLUBS ───────────────────────────────────────────────────────────────────

app.get('/api/clubs', requireAuth, (_req, res) => {
  const clubs = db.prepare('SELECT * FROM clubs ORDER BY sort_order, name').all() as any[]
  res.json(parseRows(clubs, 'facilities'))
})

app.post('/api/clubs', requireAuth, requireRole('owner', 'manager'), (req, res) => {
  const c = req.body
  const id = c.id || crypto.randomUUID()
  db.prepare(
    `INSERT INTO clubs (id, name, location, courts_day, courts_evening, facilities, hourly_rate, evening_rate, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    c.name,
    c.location || '',
    c.courts_day || 0,
    c.courts_evening || 0,
    JSON.stringify(c.facilities || []),
    c.hourly_rate || 0,
    c.evening_rate || 0,
    Number(c.sort_order) || ((db.prepare('SELECT MAX(sort_order) AS m FROM clubs').get() as { m: number | null }).m ?? 0) + 10,
  )
  const created = db.prepare('SELECT * FROM clubs WHERE id = ?').get(id) as any
  res.status(201).json(parseJsonCols(created, 'facilities'))
})

app.put('/api/clubs/:id', requireAuth, requireRole('owner', 'manager'), (req, res) => {
  const upd = buildSafeUpdate(
    req.body,
    ['name', 'location', 'courts_day', 'courts_evening', 'facilities', 'hourly_rate', 'evening_rate', 'sort_order'],
    [],
    ['facilities'],
  )
  if (!upd) return res.status(400).json({ error: 'No valid fields to update' })
  db.prepare(`UPDATE clubs SET ${upd.sets} WHERE id = ?`).run(...upd.values, req.params.id)
  const updated = db.prepare('SELECT * FROM clubs WHERE id = ?').get(req.params.id) as any
  if (!updated) return res.status(404).json({ error: 'Club not found' })
  res.json(parseJsonCols(updated, 'facilities'))
})

app.delete('/api/clubs/:id', requireAuth, requireRole('owner', 'manager'), (req, res) => {
  db.prepare('DELETE FROM clubs WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

// ─── COURTS ──────────────────────────────────────────────────────────────────

app.get('/api/courts', requireAuth, (req, res) => {
  const clubId = typeof req.query.club_id === 'string' ? req.query.club_id : ''
  const rows = clubId
    ? (db.prepare('SELECT * FROM courts WHERE club_id = ? ORDER BY name').all(clubId) as any[])
    : (db.prepare('SELECT * FROM courts ORDER BY club_id, name').all() as any[])
  res.json(
    rows.map((c) => ({
      ...c,
      indoor: Boolean(c.indoor),
      has_lighting: Boolean(c.has_lighting),
    })),
  )
})

app.post('/api/courts', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const c = req.body
  if (!c.club_id || !c.name) {
    return res.status(400).json({ error: 'club_id and name are required' })
  }
  const id = c.id || crypto.randomUUID()
  db.prepare(
    `INSERT INTO courts (id, club_id, name, surface, indoor, has_lighting, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    c.club_id,
    String(c.name).trim(),
    c.surface || 'clay',
    c.indoor ? 1 : 0,
    c.has_lighting === false || c.has_lighting === 0 ? 0 : 1,
    c.status || 'active',
  )
  const created = db.prepare('SELECT * FROM courts WHERE id = ?').get(id) as any
  res.status(201).json({
    ...created,
    indoor: Boolean(created.indoor),
    has_lighting: Boolean(created.has_lighting),
  })
})

app.put('/api/courts/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const upd = buildSafeUpdate(
    req.body,
    ['name', 'surface', 'indoor', 'has_lighting', 'status'],
    ['indoor', 'has_lighting'],
  )
  if (!upd) return res.status(400).json({ error: 'No valid fields to update' })
  db.prepare(`UPDATE courts SET ${upd.sets} WHERE id = ?`).run(...upd.values, req.params.id)
  const updated = db.prepare('SELECT * FROM courts WHERE id = ?').get(req.params.id) as any
  if (!updated) return res.status(404).json({ error: 'Court not found' })
  res.json({
    ...updated,
    indoor: Boolean(updated.indoor),
    has_lighting: Boolean(updated.has_lighting),
  })
})

app.delete('/api/courts/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  db.prepare('DELETE FROM courts WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

// ─── USER CLUB ASSIGNMENTS ──────────────────────────────────────────────────

app.get('/api/user-club-assignments', requireAuth, (req, res) => {
  const rows = isManagerRole(req.user!.role)
    ? (db.prepare('SELECT * FROM user_club_assignments').all() as any[])
    : (db.prepare('SELECT * FROM user_club_assignments WHERE user_id = ?').all(req.user!.id) as any[])
  const result: Record<string, string[]> = {}
  for (const r of rows) {
    if (!result[r.user_id]) result[r.user_id] = []
    result[r.user_id].push(r.club_id)
  }
  res.json(result)
})

// ─── PACKAGES ────────────────────────────────────────────────────────────────

app.get('/api/packages', requireAuth, (_req, res) => {
  const pkgs = db.prepare('SELECT * FROM packages ORDER BY created_at').all() as any[]
  res.json(
    parseRows(pkgs, 'available_days', 'available_times').map((p: any) => ({
      ...p,
      active: Boolean(p.active),
      no_membership: Boolean(p.no_membership),
      private_lesson: Boolean(p.private_lesson),
      duo_lesson: Boolean(p.duo_lesson),
    })),
  )
})

function packageOut(row: any) {
  return {
    ...parseJsonCols(row, 'available_days', 'available_times'),
    active: Boolean(row.active),
    no_membership: Boolean(row.no_membership),
    private_lesson: Boolean(row.private_lesson),
    duo_lesson: Boolean(row.duo_lesson),
  }
}

app.post('/api/packages', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const p = req.body
  const id = p.id || crypto.randomUUID()
  db.prepare(
    `INSERT INTO packages (id, name, description, price, lessons, validity_days, lesson_duration, available_days, available_times, package_type, club_id, vip_tier_required, vip_tier_upgrade, active, no_membership,
       age_group, group_size, weeks, location, court_type, course_code, lesson_time, private_lesson, duo_lesson)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    p.name,
    p.description || '',
    Number(p.price) || 0,
    Number(p.lessons) || 0,
    Number(p.validity_days) || 365,
    p.lesson_duration === undefined || p.lesson_duration === null ? 60 : Number(p.lesson_duration) || 0,
    JSON.stringify(p.available_days || []),
    JSON.stringify(p.available_times || []),
    p.package_type || 'one_time',
    p.club_id || null,
    p.vip_tier_required || null,
    p.vip_tier_upgrade || null,
    p.active === false || p.active === 0 ? 0 : 1,
    p.no_membership ? 1 : 0,
    p.age_group || null,
    p.group_size || null,
    Number(p.weeks) || null,
    p.location || null,
    p.court_type || null,
    p.course_code || null,
    p.lesson_time || null,
    p.private_lesson ? 1 : 0,
    p.duo_lesson ? 1 : 0,
  )
  const created = db.prepare('SELECT * FROM packages WHERE id = ?').get(id) as any
  res.status(201).json(packageOut(created))
})

app.put('/api/packages/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const upd = buildSafeUpdate(
    req.body,
    [
      'name',
      'description',
      'price',
      'lessons',
      'validity_days',
      'lesson_duration',
      'available_days',
      'available_times',
      'package_type',
      'club_id',
      'vip_tier_required',
      'vip_tier_upgrade',
      'active',
      'no_membership',
      'age_group',
      'group_size',
      'weeks',
      'location',
      'court_type',
      'course_code',
      'lesson_time',
      'private_lesson',
      'duo_lesson',
    ],
    ['active', 'no_membership', 'private_lesson', 'duo_lesson'],
    ['available_days', 'available_times'],
  )
  if (!upd) return res.status(400).json({ error: 'No valid fields to update' })
  db.prepare(`UPDATE packages SET ${upd.sets} WHERE id = ?`).run(...upd.values, req.params.id)
  const updated = db.prepare('SELECT * FROM packages WHERE id = ?').get(req.params.id) as any
  if (!updated) return res.status(404).json({ error: 'Package not found' })
  res.json(packageOut(updated))
})

app.delete('/api/packages/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  db.prepare('DELETE FROM packages WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

function evaluatePromoCode(rawCode: string, basePrice: number) {
  const normalized = String(rawCode || '').trim().toUpperCase()
  if (!normalized) {
    return { error: 'Voer een geldige kortingscode in' as const }
  }
  const promo = db.prepare('SELECT * FROM promo_codes WHERE UPPER(code) = ?').get(normalized) as any
  if (!promo || !promo.active) {
    return { error: 'Kortingscode is ongeldig of niet actief' as const }
  }
  if (promo.expires_at && new Date(promo.expires_at).getTime() < Date.now()) {
    return { error: 'Kortingscode is verlopen' as const }
  }
  if (promo.max_uses !== null && promo.max_uses !== undefined && promo.uses_count >= promo.max_uses) {
    return { error: 'Maximaal aantal gebruiken voor deze kortingscode is bereikt' as const }
  }

  const orig = Math.max(0, Number(basePrice) || 0)
  let discountAmount = 0
  if (promo.discount_type === 'percent') {
    discountAmount = Math.round(orig * (Number(promo.discount_value) / 100) * 100) / 100
  } else {
    discountAmount = Math.min(orig, Math.max(0, Number(promo.discount_value) || 0))
  }
  discountAmount = Math.min(orig, Math.round(discountAmount * 100) / 100)
  const finalPrice = Math.max(0, Math.round((orig - discountAmount) * 100) / 100)
  return { promo, originalPrice: orig, discountAmount, finalPrice }
}

class PromoValidationError extends Error {}

// Atomic package purchase endpoint
app.post('/api/packages/purchase', requireAuth, (req, res) => {
  const packageId = typeof req.body?.package_id === 'string' ? req.body.package_id : ''
  const paymentMethod = req.body?.payment_method === 'wero' ? 'wero' : 'sepa'
  const rawPromoCode = typeof req.body?.promo_code === 'string' ? req.body.promo_code.trim() : ''
  if (!packageId) return res.status(400).json({ error: 'package_id is required' })

  const pkg = db.prepare('SELECT * FROM packages WHERE id = ? AND active = 1').get(packageId) as any
  if (!pkg) return res.status(404).json({ error: 'Package not found' })

  const buyer = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as any
  if (!buyer) return res.status(404).json({ error: 'User not found' })

  if (pkg.vip_tier_required) {
    const userRank = VIP_RANK[buyer.vip_tier] ?? 0
    const reqRank = VIP_RANK[pkg.vip_tier_required] ?? 0
    if (userRank < reqRank) {
      return res.status(403).json({
        error: `Requires VIP tier ${pkg.vip_tier_required}`,
      })
    }
  }

  let result: any
  try {
    result = db.transaction(() => {
      const now = new Date()
      const expiresAt = new Date(now.getTime() + (pkg.validity_days || 90) * 86400000).toISOString()
      const upId = crypto.randomUUID()

      let subtotal = Number(pkg.price) || 0
      let appliedPromoCode: string | null = null
      let discountAmount = 0

      if (rawPromoCode) {
        const evalRes = evaluatePromoCode(rawPromoCode, subtotal)
        if ('error' in evalRes) {
          throw new PromoValidationError(evalRes.error)
        }
        subtotal = evalRes.finalPrice
        discountAmount = evalRes.discountAmount
        appliedPromoCode = evalRes.promo.code
        db.prepare('UPDATE promo_codes SET uses_count = uses_count + 1 WHERE id = ?').run(
          evalRes.promo.id,
        )
      }

      db.prepare(
        `INSERT INTO user_packages (id, user_id, package_id, lessons_remaining, lessons_total, expires_at, purchased_at, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      ).run(upId, buyer.id, pkg.id, pkg.lessons, pkg.lessons, expiresAt, now.toISOString())

      const vatAmount = vatOnNet(subtotal, getBillingProfile('lessons').vat_rate)
      const totalAmount = Math.round((subtotal + vatAmount) * 100) / 100
      const invoiceNumber = nextInvoiceNumber('lessons')
      const invoiceId = crypto.randomUUID()
      const promoSuffix = appliedPromoCode ? ` (Kortingscode: ${appliedPromoCode})` : ''

      db.prepare(
        `INSERT INTO invoices (id, invoice_number, user_id, amount, vat_amount, description, status, due_date, paid_at)
         VALUES (?, ?, ?, ?, ?, ?, 'paid', ?, ?)`,
      ).run(
        invoiceId,
        invoiceNumber,
        buyer.id,
        totalAmount,
        vatAmount,
        `${pkg.name}${promoSuffix}`,
        new Date(now.getTime() + 30 * 86400000).toISOString(),
        now.toISOString(),
      )

      const txId = crypto.randomUUID()
      db.prepare(
        `INSERT INTO transactions (id, user_id, amount, type, description, category, reference_id, created_at)
         VALUES (?, ?, ?, 'expense', ?, 'package', ?, ?)`,
      ).run(
        txId,
        buyer.id,
        totalAmount,
        `${pkg.name} aankoop (${paymentMethod.toUpperCase()})${promoSuffix}`,
        invoiceId,
        now.toISOString(),
      )

      db.prepare('INSERT OR IGNORE INTO purchased_packages (user_id, package_id) VALUES (?, ?)').run(
        buyer.id,
        pkg.id,
      )

      let upgradedVipTier: string | null = null
      if (pkg.vip_tier_upgrade) {
        const currentRank = VIP_RANK[buyer.vip_tier] ?? 0
        const targetRank = VIP_RANK[pkg.vip_tier_upgrade] ?? 0
        if (targetRank > currentRank) {
          db.prepare('UPDATE users SET vip_tier = ? WHERE id = ?').run(pkg.vip_tier_upgrade, buyer.id)
          upgradedVipTier = pkg.vip_tier_upgrade
        }
      }

      createNotification(
        buyer.id,
        'Pakket geactiveerd',
        `${pkg.name} (${pkg.lessons} lessen) is actief. Factuur ${invoiceNumber} aangemaakt.`,
        'invoice',
        '/billing',
      )

      return {
        userPackage: getJoinedUserPackage(upId),
        invoice: db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId) as any,
        transaction: db.prepare('SELECT * FROM transactions WHERE id = ?').get(txId) as any,
        upgradedVipTier,
        promo_code: appliedPromoCode,
        discount_amount: discountAmount,
      }
    })()
  } catch (err: any) {
    if (err instanceof PromoValidationError) {
      return res.status(400).json({ error: err.message })
    }
    throw err
  }

  if (buyer.email) {
    sendEmail({
      to: buyer.email,
      subject: `CIC Tennis — Bevestiging pakket ${pkg.name}`,
      html: `<p>Beste ${buyer.full_name},</p><p>Je pakket <strong>${pkg.name}</strong> (${pkg.lessons} lessen) is geactiveerd. Factuurnummer: <strong>${result.invoice?.invoice_number}</strong>.</p>`,
    }).catch(() => {})
  }

  res.status(201).json(result)
})

// ─── USER PACKAGES ───────────────────────────────────────────────────────────

app.get('/api/user-packages', requireAuth, (req, res) => {
  const role = req.user!.role
  const baseQuery = `
    SELECT up.*, u.full_name as user_name,
           p.name as package_name, p.description as package_description, p.price as package_price,
           p.lessons as package_lessons, p.validity_days as package_validity_days, p.lesson_duration as package_lesson_duration,
           p.available_days as package_available_days, p.available_times as package_available_times,
           p.package_type as package_package_type, p.club_id as package_club_id,
           p.vip_tier_required as package_vip_tier_required, p.vip_tier_upgrade as package_vip_tier_upgrade,
           p.active as package_active, p.created_at as package_created_at
    FROM user_packages up
    LEFT JOIN users u ON up.user_id = u.id
    LEFT JOIN packages p ON up.package_id = p.id
  `
  const managedIds = getManagedUserIds(req.user!.id)
  const ph = managedIds.map(() => '?').join(',')
  const rows = isStaffRole(role)
    ? (db.prepare(`${baseQuery} ORDER BY up.purchased_at DESC`).all() as any[])
    : (db
        .prepare(`${baseQuery} WHERE up.user_id IN (${ph}) ORDER BY up.purchased_at DESC`)
        .all(...managedIds) as any[])

  const result = rows.map((r) => ({
    id: r.id,
    user_id: r.user_id,
    user_name: r.user_name,
    package_id: r.package_id,
    lessons_remaining: r.lessons_remaining,
    lessons_total: r.lessons_total,
    expires_at: r.expires_at,
    purchased_at: r.purchased_at,
    active: Boolean(r.active),
    package: r.package_name
      ? {
          id: r.package_id,
          name: r.package_name,
          description: r.package_description,
          price: r.package_price,
          lessons: r.package_lessons,
          validity_days: r.package_validity_days,
          lesson_duration: r.package_lesson_duration,
          available_days: JSON.parse(r.package_available_days || '[]'),
          available_times: JSON.parse(r.package_available_times || '[]'),
          package_type: r.package_package_type,
          club_id: r.package_club_id,
          vip_tier_required: r.package_vip_tier_required,
          vip_tier_upgrade: r.package_vip_tier_upgrade,
          active: Boolean(r.package_active),
          created_at: r.package_created_at,
        }
      : undefined,
  }))
  res.json(result)
})

app.post('/api/user-packages', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const { user_id, package_id } = req.body
  if (!user_id || !package_id) {
    return res.status(400).json({ error: 'user_id and package_id required' })
  }
  const pkg = db.prepare('SELECT * FROM packages WHERE id = ?').get(package_id) as any
  if (!pkg) return res.status(404).json({ error: 'Package not found' })

  const id = req.body.id || crypto.randomUUID()
  const lessonsTotal = Number(req.body.lessons_total ?? pkg.lessons) || 10
  const lessonsRemaining = Number(req.body.lessons_remaining ?? lessonsTotal)
  const expiresAt =
    req.body.expires_at ||
    new Date(Date.now() + (pkg.validity_days || 90) * 86400000).toISOString()

  db.prepare(
    `INSERT INTO user_packages (id, user_id, package_id, lessons_remaining, lessons_total, expires_at, purchased_at, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    user_id,
    package_id,
    lessonsRemaining,
    lessonsTotal,
    expiresAt,
    req.body.purchased_at || new Date().toISOString(),
    req.body.active === false || req.body.active === 0 ? 0 : 1,
  )

  createNotification(
    user_id,
    'Pakket toegewezen',
    `Er is een pakket (${pkg.name}) aan je account toegewezen.`,
    'package',
    '/billing',
  )

  res.status(201).json(getJoinedUserPackage(id))
})

app.put('/api/user-packages/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const upd = buildSafeUpdate(
    req.body,
    ['lessons_remaining', 'lessons_total', 'expires_at', 'active'],
    ['active'],
  )
  if (!upd) return res.status(400).json({ error: 'No valid fields to update' })
  db.prepare(`UPDATE user_packages SET ${upd.sets} WHERE id = ?`).run(...upd.values, req.params.id)
  const updated = getJoinedUserPackage(String(req.params.id))
  if (!updated) return res.status(404).json({ error: 'User package not found' })
  res.json(updated)
})

// ─── BOOKINGS ────────────────────────────────────────────────────────────────

function formatIcsDateTime(dateStr: string, timeStr: string): string {
  const d = dateStr.replace(/-/g, '')
  const tParts = timeStr.split(':')
  const hh = (tParts[0] || '00').padStart(2, '0')
  const mm = (tParts[1] || '00').padStart(2, '0')
  const ss = (tParts[2] || '00').padStart(2, '0')
  return `${d}T${hh}${mm}${ss}`
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

app.get('/api/bookings/export.ics', requireAuth, (req, res) => {
  const role = req.user!.role
  let rows: any[]
  if (isManagerRole(role)) {
    rows = db
      .prepare(`${BOOKING_SELECT} WHERE b.status != 'cancelled' ORDER BY b.date, b.start_time`)
      .all() as any[]
  } else if (role === 'coach') {
    rows = db
      .prepare(
        `${BOOKING_SELECT}
         WHERE b.status != 'cancelled' AND (b.coach_id = ? OR b.user_id = ?)
         ORDER BY b.date, b.start_time`,
      )
      .all(req.user!.id, req.user!.id) as any[]
  } else {
    rows = db
      .prepare(
        `${BOOKING_SELECT}
         WHERE b.status != 'cancelled'
           AND (b.user_id = ? OR EXISTS (SELECT 1 FROM booking_participants bp WHERE bp.booking_id = b.id AND bp.user_id = ?))
         ORDER BY b.date, b.start_time`,
      )
      .all(req.user!.id, req.user!.id) as any[]
  }

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CIC Tennis Portal//NL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:CIC Tennis Agenda',
  ]

  for (const r of rows) {
    const summaryPrefix = r.lesson_type === 'group' ? 'Groepsles' : 'Tennisles'
    const summary = `${summaryPrefix} met ${r.coach_name || 'Coach'}${r.user_name ? ` (${r.user_name})` : ''}`
    const location = [r.club_name, r.court_name].filter(Boolean).join(' - ')
    const descParts = [`Status: ${r.status}`]
    if (r.notes) descParts.push(`Notitie: ${r.notes}`)
    if (r.coach_notes) descParts.push(`Coach feedback: ${r.coach_notes}`)

    lines.push(
      'BEGIN:VEVENT',
      `UID:${r.id}@cic-tennis`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${formatIcsDateTime(String(r.date), String(r.start_time))}`,
      `DTEND:${formatIcsDateTime(String(r.date), String(r.end_time))}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `LOCATION:${escapeIcsText(location || 'CIC Tennis')}`,
      `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
      'END:VEVENT',
    )
  }

  lines.push('END:VCALENDAR')
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="cic-tennis-agenda.ics"')
  res.send(lines.join('\r\n'))
})

app.get('/api/bookings', requireAuth, (req, res) => {
  const role = req.user!.role
  let rows: any[]
  if (isManagerRole(role)) {
    rows = db.prepare(`${BOOKING_SELECT} ORDER BY b.date, b.start_time`).all() as any[]
  } else if (role === 'coach') {
    rows = db
      .prepare(`${BOOKING_SELECT} WHERE b.coach_id = ? OR b.user_id = ? ORDER BY b.date, b.start_time`)
      .all(req.user!.id, req.user!.id) as any[]
  } else {
    const managedIds = getManagedUserIds(req.user!.id)
    const ph = managedIds.map(() => '?').join(',')
    rows = db
      .prepare(
        `${BOOKING_SELECT}
         WHERE b.user_id IN (${ph})
            OR EXISTS (SELECT 1 FROM booking_participants bp WHERE bp.booking_id = b.id AND bp.user_id IN (${ph}))
            OR (b.lesson_type = 'group' AND b.status != 'cancelled')
         ORDER BY b.date, b.start_time`,
      )
      .all(...managedIds, ...managedIds) as any[]
  }
  res.json(rows.map(formatBookingRow))
})

function addDaysIso(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T12:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

function tryDeductPackageCredit(userId: string): string | null {
  const activePkg = db
    .prepare(
      `SELECT id, lessons_remaining FROM user_packages
       WHERE user_id = ? AND active = 1 AND lessons_remaining > 0
         AND datetime(expires_at) > datetime('now')
       ORDER BY datetime(expires_at) ASC LIMIT 1`,
    )
    .get(userId) as { id: string; lessons_remaining: number } | undefined

  if (activePkg) {
    db.prepare('UPDATE user_packages SET lessons_remaining = lessons_remaining - 1 WHERE id = ?').run(
      activePkg.id,
    )
    return activePkg.id
  }
  return null
}

app.post('/api/bookings', requireAuth, (req, res) => {
  const b = req.body
  const isMgr = isManagerRole(req.user!.role)
  const staff = isStaffRole(req.user!.role)
  const targetUserId = isMgr && b.user_id ? String(b.user_id) : req.user!.id
  const coachId = String(b.coach_id || '')
  const clubId = String(b.club_id || '')
  const courtId = b.court_id ? String(b.court_id) : null
  const drillTemplateId = b.drill_template_id ? String(b.drill_template_id) : null
  const date = String(b.date || '')
  const startTime = String(b.start_time || '')
  const endTime = String(b.end_time || '')
  const duration = Number(b.duration) || 60
  const lessonType = staff && b.lesson_type === 'group' ? 'group' : 'private'
  const maxParticipants =
    lessonType === 'group' ? Math.max(2, Math.min(12, Number(b.max_participants) || 4)) : 1
  const repeatWeeks = staff
    ? Math.max(1, Math.min(12, Number(b.repeat_weeks) || 1))
    : 1
  const participantIds: string[] = Array.isArray(b.participant_ids)
    ? Array.from(new Set(b.participant_ids.map(String)))
    : []

  if (!coachId || !clubId || !date || !startTime || !endTime) {
    return res.status(400).json({ error: 'Missing required booking fields' })
  }
  if (startTime >= endTime) {
    return res.status(400).json({ error: 'End time must be after start time' })
  }

  try {
    const outcome = db.transaction(() => {
      const club = db.prepare('SELECT * FROM clubs WHERE id = ?').get(clubId) as any
      if (!club) {
        const err: any = new Error('Club not found')
        err.status = 404
        throw err
      }

      if (courtId) {
        const court = db.prepare('SELECT * FROM courts WHERE id = ?').get(courtId) as any
        if (!court || court.club_id !== clubId) {
          const err: any = new Error('Selected court does not belong to this club')
          err.status = 400
          throw err
        }
        if (court.status === 'maintenance') {
          const err: any = new Error(`Court ${court.name} is currently under maintenance`)
          err.status = 409
          throw err
        }
      }

      const recurrenceGroupId = repeatWeeks > 1 ? crypto.randomUUID() : null
      const createdIds: string[] = []
      const skippedDates: string[] = []

      for (let w = 0; w < repeatWeeks; w++) {
        const weekDate = addDaysIso(date, w * 7)

        const coachConflict = db
          .prepare(
            `SELECT id FROM bookings
             WHERE coach_id = ? AND date = ? AND status != 'cancelled'
             AND start_time < ? AND end_time > ?`,
          )
          .get(coachId, weekDate, endTime, startTime)

        if (coachConflict) {
          if (w === 0) {
            const err: any = new Error('Coach is already booked during this time slot')
            err.status = 409
            throw err
          }
          skippedDates.push(weekDate)
          continue
        }

        if (courtId) {
          const courtConflict = db
            .prepare(
              `SELECT id FROM bookings
               WHERE court_id = ? AND date = ? AND status != 'cancelled'
               AND start_time < ? AND end_time > ?`,
            )
            .get(courtId, weekDate, endTime, startTime)
          if (courtConflict) {
            if (w === 0) {
              const err: any = new Error('Selected court is already booked during this time slot')
              err.status = 409
              throw err
            }
            skippedDates.push(weekDate)
            continue
          }
        }

        const startHour = parseInt(startTime.split(':')[0] || '10', 10)
        const capacity = startHour >= 18 ? club.courts_evening : club.courts_day
        const overlappingClubBookings = (
          db
            .prepare(
              `SELECT COUNT(*) as c FROM bookings
               WHERE club_id = ? AND date = ? AND status != 'cancelled'
               AND start_time < ? AND end_time > ?`,
            )
            .get(clubId, weekDate, endTime, startTime) as { c: number }
        ).c
        if (capacity > 0 && overlappingClubBookings >= capacity) {
          if (w === 0) {
            const err: any = new Error('No courts available at this club for the selected time slot')
            err.status = 409
            throw err
          }
          skippedDates.push(weekDate)
          continue
        }

        const primaryId = lessonType === 'group' && participantIds.length > 0 ? participantIds[0] : targetUserId
        const userPackageId = tryDeductPackageCredit(primaryId)
        const id = w === 0 && b.id ? String(b.id) : crypto.randomUUID()
        const status = staff && b.status ? String(b.status) : 'pending'

        db.prepare(
          `INSERT INTO bookings (id, user_id, coach_id, club_id, court_id, drill_template_id, user_package_id, date, start_time, end_time, duration, status, lesson_type, max_participants, recurrence_group_id, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          id,
          primaryId,
          coachId,
          clubId,
          courtId,
          drillTemplateId,
          userPackageId,
          weekDate,
          startTime,
          endTime,
          duration,
          status,
          lessonType,
          maxParticipants,
          recurrenceGroupId,
          b.notes || null,
        )

        if (lessonType === 'group') {
          const allP = participantIds.length > 0 ? participantIds : [primaryId]
          const insP = db.prepare(
            'INSERT OR IGNORE INTO booking_participants (booking_id, user_id, user_package_id) VALUES (?, ?, ?)',
          )
          for (const pid of allP) {
            const pkgId = pid === primaryId ? userPackageId : tryDeductPackageCredit(pid)
            insP.run(id, pid, pkgId)
          }
        }

        createdIds.push(id)
      }

      createNotification(
        coachId,
        'Nieuwe lesboeking',
        repeatWeeks > 1
          ? `Reeks van ${createdIds.length} lessen ingepland vanaf ${date} om ${startTime}.`
          : `Er is een les aangevraagd op ${date} om ${startTime}.`,
        'booking',
        '/calendar',
      )
      if (targetUserId !== req.user!.id) {
        createNotification(
          targetUserId,
          'Les ingepland',
          `Er is een les voor je ingepland op ${date} om ${startTime}.`,
          'booking',
          '/calendar',
        )
      }

      return { firstId: createdIds[0], createdCount: createdIds.length, skippedDates }
    })()

    const joined = getJoinedBooking(outcome.firstId)
    pushRealtimeEvent([coachId, targetUserId, ...participantIds], 'booking_updated', {
      booking_id: outcome.firstId,
    })
    res.status(201).json({
      ...joined,
      created_count: outcome.createdCount,
      skipped_dates: outcome.skippedDates,
    })
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to create booking' })
  }
})

app.post('/api/bookings/:id/join', requireAuth, (req, res) => {
  const bookingId = String(req.params.id)
  try {
    db.transaction(() => {
      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId) as any
      if (!booking) {
        const err: any = new Error('Booking not found')
        err.status = 404
        throw err
      }
      if (booking.lesson_type !== 'group' || booking.status === 'cancelled') {
        const err: any = new Error('This lesson is not open for group registration')
        err.status = 400
        throw err
      }
      const existingPart = db
        .prepare('SELECT 1 FROM booking_participants WHERE booking_id = ? AND user_id = ?')
        .get(bookingId, req.user!.id)
      if (existingPart || booking.user_id === req.user!.id) {
        const err: any = new Error('Already joined this group lesson')
        err.status = 409
        throw err
      }
      const currentCount = (
        db
          .prepare('SELECT COUNT(*) as c FROM booking_participants WHERE booking_id = ?')
          .get(bookingId) as { c: number }
      ).c
      if (currentCount >= (booking.max_participants || 4)) {
        const err: any = new Error('Group lesson is full')
        err.status = 409
        throw err
      }
      const pkgId = tryDeductPackageCredit(req.user!.id)
      db.prepare(
        'INSERT INTO booking_participants (booking_id, user_id, user_package_id) VALUES (?, ?, ?)',
      ).run(bookingId, req.user!.id, pkgId)
      createNotification(
        booking.coach_id,
        'Nieuwe groepsdeelnemer',
        `${req.user!.full_name} neemt deel aan je groepsles op ${booking.date}.`,
        'booking',
        '/calendar',
      )
    })()
    pushRealtimeEvent('all', 'booking_updated', { booking_id: bookingId })
    res.json(getJoinedBooking(bookingId))
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to join lesson' })
  }
})

app.post(
  '/api/bookings/weather-cancel',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    const clubId = String(req.body?.club_id || '')
    const date = String(req.body?.date || '')
    const outdoorOnly = req.body?.outdoor_only !== false
    const reason = String(req.body?.reason || 'Regen / weersomstandigheden')
    if (!clubId || !date) {
      return res.status(400).json({ error: 'club_id and date are required' })
    }

    const candidates = db
      .prepare(
        `SELECT b.*, ct.indoor as court_indoor
         FROM bookings b
         LEFT JOIN courts ct ON b.court_id = ct.id
         WHERE b.club_id = ? AND b.date = ? AND b.status IN ('pending', 'confirmed')`,
      )
      .all(clubId, date) as any[]

    const toCancel = outdoorOnly
      ? candidates.filter((b) => !b.court_indoor)
      : candidates

    const affectedUsers = new Set<string>()
    let restoredCredits = 0

    db.transaction(() => {
      for (const b of toCancel) {
        const updatedNotes = b.notes ? `${b.notes} | ${reason}` : reason
        db.prepare(
          "UPDATE bookings SET status = 'cancelled', attendance = 'rain_cancelled', notes = ? WHERE id = ?",
        ).run(updatedNotes, b.id)

        if (b.user_package_id) {
          db.prepare(
            'UPDATE user_packages SET lessons_remaining = MIN(lessons_total, lessons_remaining + 1) WHERE id = ?',
          ).run(b.user_package_id)
          restoredCredits++
        }

        const parts = db
          .prepare('SELECT user_id, user_package_id FROM booking_participants WHERE booking_id = ?')
          .all(b.id) as { user_id: string; user_package_id: string | null }[]

        for (const p of parts) {
          affectedUsers.add(p.user_id)
          if (p.user_package_id && p.user_package_id !== b.user_package_id) {
            db.prepare(
              'UPDATE user_packages SET lessons_remaining = MIN(lessons_total, lessons_remaining + 1) WHERE id = ?',
            ).run(p.user_package_id)
            restoredCredits++
          }
        }

        affectedUsers.add(b.user_id)
        createNotification(
          b.coach_id,
          'Weer-annulering',
          `Les op ${b.date} om ${b.start_time} geannuleerd wegens: ${reason}`,
          'booking',
          '/calendar',
        )
      }

      for (const uid of affectedUsers) {
        createNotification(
          uid,
          'Les geannuleerd (weer)',
          `Je les op ${date} is geannuleerd (${reason}). Eventueel tegoed is automatisch teruggestort.`,
          'booking',
          '/calendar',
        )
      }
    })()

    for (const uid of affectedUsers) {
      const u = db.prepare('SELECT email, full_name FROM users WHERE id = ?').get(uid) as
        | { email: string; full_name: string }
        | undefined
      if (u?.email) {
        sendEmail({
          to: u.email,
          subject: `CIC Tennis — Les geannuleerd op ${date}`,
          html: `<p>Beste ${u.full_name},</p><p>Je les op <strong>${date}</strong> is geannuleerd wegens: ${reason}. Je lestegoed is automatisch bijgewerkt.</p>`,
        }).catch(() => {})
      }
    }

    res.json({
      cancelled_count: toCancel.length,
      restored_credits: restoredCredits,
      affected_users: Array.from(affectedUsers),
    })
    pushRealtimeEvent('all', 'booking_updated', { date, reason })
    recordAudit(
      req.user,
      'weather_cancel',
      'booking',
      clubId,
      `${toCancel.length} les(sen) geannuleerd op ${date} (${reason})`,
    )
  },
)

app.put('/api/bookings/:id', requireAuth, (req, res) => {
  const id = String(req.params.id)
  const existing = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) as any
  if (!existing) return res.status(404).json({ error: 'Booking not found' })

  const isMgr = isManagerRole(req.user!.role)
  const isAssignedCoach = existing.coach_id === req.user!.id && req.user!.role === 'coach'
  const isOwnerPlayer = existing.user_id === req.user!.id

  if (!isMgr && !isAssignedCoach && !isOwnerPlayer) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }

  const nextStatus = req.body.status as string | undefined
  if (nextStatus && ['confirmed', 'completed'].includes(nextStatus) && !isMgr && !isAssignedCoach) {
    return res.status(403).json({ error: 'Only coach or manager can confirm or complete a booking' })
  }

  const safeBody = { ...req.body }
  if (!isMgr && !isAssignedCoach) {
    delete safeBody.coach_notes
    delete safeBody.attendance
  }

  const upd = buildSafeUpdate(safeBody, [
    'coach_id',
    'club_id',
    'court_id',
    'drill_template_id',
    'date',
    'start_time',
    'end_time',
    'duration',
    'status',
    'notes',
    'coach_notes',
    'attendance',
  ])
  if (!upd) return res.status(400).json({ error: 'No valid fields to update' })

  let creditRestored = false
  db.transaction(() => {
    db.prepare(`UPDATE bookings SET ${upd.sets} WHERE id = ?`).run(...upd.values, id)

    if (nextStatus === 'cancelled' && existing.status !== 'cancelled') {
      const lessonMs = new Date(`${existing.date}T${existing.start_time}:00`).getTime()
      const hoursUntil = (lessonMs - Date.now()) / 3600000
      const withinCutoff = !isMgr && !isAssignedCoach && hoursUntil < 24 && hoursUntil > -24

      if (!withinCutoff) {
        if (existing.user_package_id) {
          db.prepare(
            `UPDATE user_packages
             SET lessons_remaining = MIN(lessons_total, lessons_remaining + 1)
             WHERE id = ?`,
          ).run(existing.user_package_id)
          creditRestored = true
        }
        const parts = db
          .prepare('SELECT user_package_id FROM booking_participants WHERE booking_id = ?')
          .all(id) as { user_package_id: string | null }[]
        for (const p of parts) {
          if (p.user_package_id && p.user_package_id !== existing.user_package_id) {
            db.prepare(
              'UPDATE user_packages SET lessons_remaining = MIN(lessons_total, lessons_remaining + 1) WHERE id = ?',
            ).run(p.user_package_id)
            creditRestored = true
          }
        }
      }
    }

    if (nextStatus && nextStatus !== existing.status) {
      if (nextStatus === 'confirmed') {
        createNotification(
          existing.user_id,
          'Boeking bevestigd',
          `Je les op ${existing.date} om ${existing.start_time} is bevestigd.`,
          'booking',
          '/calendar',
        )
      } else if (nextStatus === 'cancelled') {
        createNotification(
          existing.user_id,
          'Boeking geannuleerd',
          `Je les op ${existing.date} om ${existing.start_time} is geannuleerd.`,
          'booking',
          '/calendar',
        )
      }
    }
  })()

  if (nextStatus && nextStatus !== existing.status && (nextStatus === 'confirmed' || nextStatus === 'cancelled')) {
    const player = db.prepare('SELECT email, full_name FROM users WHERE id = ?').get(existing.user_id) as
      | { email: string; full_name: string }
      | undefined
    if (player?.email) {
      sendEmail({
        to: player.email,
        subject:
          nextStatus === 'confirmed'
            ? `CIC Tennis — Les bevestigd (${existing.date})`
            : `CIC Tennis — Les geannuleerd (${existing.date})`,
        html: `<p>Beste ${player.full_name},</p><p>Status van je les op ${existing.date} om ${existing.start_time}: <strong>${nextStatus}</strong>.</p>`,
      }).catch(() => {})
    }
  }

  pushRealtimeEvent([existing.user_id, existing.coach_id], 'booking_updated', { booking_id: id })
  res.json({ ...getJoinedBooking(id), credit_restored: creditRestored })
})

// ─── CONFLICT-AWARE SMART SCHEDULER ──────────────────────────────────────────

const DUTCH_WEEKDAYS = ['Zo', 'Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za']

function computeEndTimeServer(startTime: string, durationMinutes: number): string {
  const [hStr, mStr] = startTime.split(':')
  const total = (parseInt(hStr || '9', 10) * 60) + parseInt(mStr || '0', 10) + durationMinutes
  const hh = Math.floor(total / 60)
  const mm = total % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

function overlapsRange(s1: string, e1: string, s2: string, e2: string): boolean {
  return s1 < e2 && e1 > s2
}

app.post(
  '/api/schedule/generate',
  requireAuth,
  requireRole('manager', 'owner'),
  (req, res) => {
    const period = String(req.body?.period || 'week')
    const clubFilter = String(req.body?.club_id || 'all')
    const coachFilter = String(req.body?.coach_id || 'all')
    const playerFilter = String(req.body?.player_id || 'all')
    const timeSlotMode = String(req.body?.time_slot || 'any')
    const duration = Math.max(30, Math.min(180, Number(req.body?.duration) || 60))
    const maxPerDay = Math.max(1, Math.min(8, Number(req.body?.max_per_day) || 3))
    const focus = String(req.body?.focus || 'balanced')

    const timeBuckets: Record<string, string[]> = {
      any: ['09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00', '19:00'],
      morning: ['08:00', '09:00', '10:00', '11:00'],
      afternoon: ['12:00', '13:00', '14:00', '15:00', '16:00'],
      evening: ['17:00', '18:00', '19:00', '20:00'],
    }
    const candidateTimes = timeBuckets[timeSlotMode] || timeBuckets.any

    const activeTrainees = db
      .prepare("SELECT id, full_name FROM users WHERE role = 'trainee' AND is_active = 1 ORDER BY full_name")
      .all() as { id: string; full_name: string }[]
    const targetTrainees =
      playerFilter !== 'all' ? activeTrainees.filter((t) => t.id === playerFilter) : activeTrainees

    const activeCoaches = db
      .prepare("SELECT id, full_name FROM users WHERE role = 'coach' AND is_active = 1 ORDER BY full_name")
      .all() as { id: string; full_name: string }[]
    const targetCoaches =
      coachFilter !== 'all' ? activeCoaches.filter((c) => c.id === coachFilter) : activeCoaches

    const allClubs = db.prepare('SELECT id, name, courts_day, courts_evening FROM clubs ORDER BY name').all() as {
      id: string
      name: string
      courts_day: number
      courts_evening: number
    }[]
    const targetClubs =
      clubFilter !== 'all' ? allClubs.filter((c) => c.id === clubFilter) : allClubs

    if (targetTrainees.length === 0 || targetCoaches.length === 0 || targetClubs.length === 0) {
      return res.json({
        proposals: [],
        meta: { analyzed_bookings: 0, active_courts: 0, prioritized_credit_players: 0 },
      })
    }

    // Prioritize trainees who currently have remaining package credits
    const creditRows = db
      .prepare(
        `SELECT user_id, SUM(lessons_remaining) as total_rem
         FROM user_packages WHERE active = 1 AND lessons_remaining > 0
         GROUP BY user_id`,
      )
      .all() as { user_id: string; total_rem: number }[]
    const creditMap = new Map(creditRows.map((r) => [r.user_id, r.total_rem]))
    const orderedTrainees = [...targetTrainees].sort(
      (a, b) => (creditMap.get(b.id) || 0) - (creditMap.get(a.id) || 0),
    )

    // Load trainee preference settings (pref_days, pref_coach)
    const prefRows = db
      .prepare("SELECT user_id, key, value FROM settings WHERE key IN ('pref_days', 'pref_coach')")
      .all() as { user_id: string; key: string; value: string }[]
    const traineePrefs = new Map<string, { days?: string[]; coach?: string }>()
    for (const pr of prefRows) {
      const cur = traineePrefs.get(pr.user_id) || {}
      if (pr.key === 'pref_days') {
        try {
          cur.days = JSON.parse(pr.value)
        } catch {
          /* ignore */
        }
      } else if (pr.key === 'pref_coach') {
        cur.coach = pr.value
      }
      traineePrefs.set(pr.user_id, cur)
    }

    // Load coach availability rows
    const availRows = db
      .prepare('SELECT coach_id, day_of_week, start_time, end_time FROM coach_availability')
      .all() as { coach_id: string; day_of_week: string; start_time: string; end_time: string }[]
    const coachAvail = new Map<string, { days: Set<string>; start: string; end: string }>()
    for (const ar of availRows) {
      let cur = coachAvail.get(ar.coach_id)
      if (!cur) {
        cur = { days: new Set(), start: ar.start_time, end: ar.end_time }
        coachAvail.set(ar.coach_id, cur)
      }
      cur.days.add(String(ar.day_of_week))
    }

    // Load active courts (excluding maintenance)
    const activeCourts = db
      .prepare("SELECT id, club_id, name FROM courts WHERE status = 'active' ORDER BY name")
      .all() as { id: string; club_id: string; name: string }[]
    const courtsByClub = new Map<string, { id: string; name: string }[]>()
    for (const ct of activeCourts) {
      const list = courtsByClub.get(ct.club_id) || []
      list.push({ id: ct.id, name: ct.name })
      courtsByClub.set(ct.club_id, list)
    }

    const horizonDays = period === 'month' ? 21 : period === 'twoweeks' ? 14 : 7
    const startIso = addDaysIso(new Date().toISOString().slice(0, 10), 1)
    const endIso = addDaysIso(startIso, horizonDays)

    // Existing non-cancelled bookings across the window
    const occupied = db
      .prepare(
        `SELECT date, start_time, end_time, user_id, coach_id, club_id, court_id
         FROM bookings
         WHERE status != 'cancelled' AND date >= ? AND date <= ?`,
      )
      .all(startIso, endIso) as {
      date: string
      start_time: string
      end_time: string
      user_id: string
      coach_id: string
      club_id: string
      court_id: string | null
    }[]

    const targetTotal =
      focus === 'intensive'
        ? Math.min(24, horizonDays * maxPerDay)
        : focus === 'spread'
          ? Math.max(3, Math.floor((horizonDays * maxPerDay) / 2))
          : Math.min(18, Math.round(horizonDays * maxPerDay * 0.7))

    const proposals: {
      playerId: string
      player: string
      isoDate: string
      date: string
      time: string
      endTime: string
      duration: number
      coachId: string
      coach: string
      clubId: string
      club: string
      courtId: string | null
      courtName: string | null
      reason: string
    }[] = []

    const dayStep = focus === 'spread' ? 2 : 1
    let playerIdx = 0

    for (let d = 0; d < horizonDays && proposals.length < targetTotal; d += dayStep) {
      const isoDate = addDaysIso(startIso, d)
      const dayDateObj = new Date(`${isoDate}T12:00:00Z`)
      const weekdayLabel = DUTCH_WEEKDAYS[dayDateObj.getUTCDay()]
      const formattedDate = dayDateObj.toLocaleDateString('nl-NL', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
      let countForDay = 0

      for (const startTime of candidateTimes) {
        if (countForDay >= maxPerDay || proposals.length >= targetTotal) break
        const endTime = computeEndTimeServer(startTime, duration)

        // Pick next trainee (prefer one without a booking conflict at this slot)
        let chosenTrainee: { id: string; full_name: string } | null = null
        for (let attempt = 0; attempt < orderedTrainees.length; attempt++) {
          const candidate = orderedTrainees[(playerIdx + attempt) % orderedTrainees.length]
          const hasConflict = occupied.some(
            (o) => o.date === isoDate && o.user_id === candidate.id && overlapsRange(startTime, endTime, o.start_time, o.end_time),
          )
          if (!hasConflict) {
            chosenTrainee = candidate
            playerIdx = (playerIdx + attempt + 1) % orderedTrainees.length
            break
          }
        }
        if (!chosenTrainee) continue

        const prefs = traineePrefs.get(chosenTrainee.id)
        const coachesOrdered = prefs?.coach
          ? [...targetCoaches].sort((a, b) =>
              a.full_name === prefs.coach ? -1 : b.full_name === prefs.coach ? 1 : 0,
            )
          : targetCoaches

        let chosenCoach: { id: string; full_name: string } | null = null
        for (const c of coachesOrdered) {
          const avail = coachAvail.get(c.id)
          if (avail && avail.days.size > 0) {
            if (!avail.days.has(weekdayLabel)) continue
            if (startTime < avail.start || endTime > avail.end) continue
          }
          const hasConflict = occupied.some(
            (o) => o.date === isoDate && o.coach_id === c.id && overlapsRange(startTime, endTime, o.start_time, o.end_time),
          )
          if (!hasConflict) {
            chosenCoach = c
            break
          }
        }
        if (!chosenCoach) continue

        let chosenClub: { id: string; name: string } | null = null
        let chosenCourt: { id: string; name: string } | null = null
        for (const cl of targetClubs) {
          const clubCourts = courtsByClub.get(cl.id) || []
          const freeCourt = clubCourts.find(
            (ct) =>
              !occupied.some(
                (o) =>
                  o.date === isoDate &&
                  o.court_id === ct.id &&
                  overlapsRange(startTime, endTime, o.start_time, o.end_time),
              ),
          )
          if (freeCourt) {
            chosenClub = cl
            chosenCourt = freeCourt
            break
          }
          const startHour = parseInt(startTime.split(':')[0] || '10', 10)
          const cap = startHour >= 18 ? cl.courts_evening : cl.courts_day
          const clubBusy = occupied.filter(
            (o) => o.date === isoDate && o.club_id === cl.id && overlapsRange(startTime, endTime, o.start_time, o.end_time),
          ).length
          if (clubCourts.length === 0 && (cap === 0 || clubBusy < cap)) {
            chosenClub = cl
            break
          }
        }
        if (!chosenClub) continue

        occupied.push({
          date: isoDate,
          start_time: startTime,
          end_time: endTime,
          user_id: chosenTrainee.id,
          coach_id: chosenCoach.id,
          club_id: chosenClub.id,
          court_id: chosenCourt?.id || null,
        })

        const reasons: string[] = []
        if (chosenCourt) reasons.push(chosenCourt.name)
        if ((creditMap.get(chosenTrainee.id) || 0) > 0) reasons.push('Actief lestegoed')
        if (prefs?.days?.includes(weekdayLabel)) reasons.push('Voorkeursdag')
        if (prefs?.coach === chosenCoach.full_name) reasons.push('Voorkeurscoach')
        if (reasons.length === 0) reasons.push('Conflictvrij tijdslot')

        proposals.push({
          playerId: chosenTrainee.id,
          player: chosenTrainee.full_name,
          isoDate,
          date: formattedDate,
          time: startTime,
          endTime,
          duration,
          coachId: chosenCoach.id,
          coach: chosenCoach.full_name,
          clubId: chosenClub.id,
          club: chosenClub.name,
          courtId: chosenCourt?.id || null,
          courtName: chosenCourt?.name || null,
          reason: reasons.join(' • '),
        })
        countForDay++
      }
    }

    res.json({
      proposals,
      meta: {
        analyzed_bookings: occupied.length,
        active_courts: activeCourts.length,
        prioritized_credit_players: orderedTrainees.filter((t) => (creditMap.get(t.id) || 0) > 0).length,
      },
    })
  },
)

app.delete('/api/bookings/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  db.prepare('DELETE FROM bookings WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

// ─── EVENTS ──────────────────────────────────────────────────────────────────

app.get('/api/events', requireAuth, (_req, res) => {
  const events = db.prepare('SELECT * FROM events ORDER BY date').all() as any[]
  res.json(
    parseRows(events, 'divisions').map((e: any) => ({
      ...e,
      junior_only: Boolean(e.junior_only),
      vip_only: Boolean(e.vip_only),
    })),
  )
})

app.post('/api/events', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const e = req.body
  const id = e.id || crypto.randomUUID()
  db.prepare(
    `INSERT INTO events (id, title, description, event_type, date, start_time, end_time, location, club_id, capacity, registered_count, ticket_price, member_discount, divisions, entry_requirements, junior_only, vip_only, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    e.title,
    e.description || '',
    e.event_type || 'tournament',
    e.date,
    e.start_time,
    e.end_time,
    e.location || '',
    e.club_id || null,
    Number(e.capacity) || 0,
    Number(e.registered_count) || 0,
    Number(e.ticket_price) || 0,
    Number(e.member_discount) || 0,
    JSON.stringify(e.divisions || []),
    e.entry_requirements || null,
    e.junior_only ? 1 : 0,
    e.vip_only ? 1 : 0,
    e.status || 'open',
    req.user!.id,
  )
  const created = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as any
  res.status(201).json({
    ...parseJsonCols(created, 'divisions'),
    junior_only: Boolean(created.junior_only),
    vip_only: Boolean(created.vip_only),
  })
})

app.put('/api/events/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const upd = buildSafeUpdate(
    req.body,
    [
      'title',
      'description',
      'event_type',
      'date',
      'start_time',
      'end_time',
      'location',
      'club_id',
      'capacity',
      'registered_count',
      'ticket_price',
      'member_discount',
      'divisions',
      'entry_requirements',
      'junior_only',
      'vip_only',
      'status',
    ],
    ['junior_only', 'vip_only'],
    ['divisions'],
  )
  if (!upd) return res.status(400).json({ error: 'No valid fields to update' })
  db.prepare(`UPDATE events SET ${upd.sets} WHERE id = ?`).run(...upd.values, req.params.id)
  const updated = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id) as any
  if (!updated) return res.status(404).json({ error: 'Event not found' })
  res.json({
    ...parseJsonCols(updated, 'divisions'),
    junior_only: Boolean(updated.junior_only),
    vip_only: Boolean(updated.vip_only),
  })
})

app.delete('/api/events/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  db.prepare('DELETE FROM events WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

app.post('/api/events/:id/register', requireAuth, (req, res) => {
  const eventId = String(req.params.id)
  const division = typeof req.body?.division === 'string' ? req.body.division : null

  try {
    const updatedEvent = db.transaction(() => {
      const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as any
      if (!event) {
        const err: any = new Error('Event not found')
        err.status = 404
        throw err
      }
      if (event.status === 'cancelled' || event.status === 'completed') {
        const err: any = new Error('Event registration is closed')
        err.status = 400
        throw err
      }
      if (event.vip_only && req.user!.vip_tier === 'standard') {
        const err: any = new Error('This event is exclusively for VIP members')
        err.status = 403
        throw err
      }

      const existing = db
        .prepare('SELECT id FROM event_registrations WHERE event_id = ? AND user_id = ?')
        .get(eventId, req.user!.id)
      if (existing) {
        const err: any = new Error('Already registered for this event')
        err.status = 409
        throw err
      }
      if (event.capacity > 0 && event.registered_count >= event.capacity) {
        const err: any = new Error('Event is already full')
        err.status = 409
        throw err
      }

      db.prepare(
        'INSERT INTO event_registrations (id, event_id, user_id, division, paid) VALUES (?, ?, ?, ?, 1)',
      ).run(crypto.randomUUID(), eventId, req.user!.id, division)
      db.prepare('INSERT OR IGNORE INTO registered_events (user_id, event_id) VALUES (?, ?)').run(
        req.user!.id,
        eventId,
      )

      const newCount = event.registered_count + 1
      const newStatus = event.capacity > 0 && newCount >= event.capacity ? 'full' : event.status
      db.prepare('UPDATE events SET registered_count = ?, status = ? WHERE id = ?').run(
        newCount,
        newStatus,
        eventId,
      )

      createNotification(
        req.user!.id,
        'Evenement inschrijving bevestigd',
        `Je bent ingeschreven voor ${event.title}.`,
        'event',
        '/events',
      )

      const refreshed = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as any
      return {
        ...parseJsonCols(refreshed, 'divisions'),
        junior_only: Boolean(refreshed.junior_only),
        vip_only: Boolean(refreshed.vip_only),
      }
    })()

    res.json(updatedEvent)
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message || 'Registration failed' })
  }
})

app.delete('/api/events/:id/register', requireAuth, (req, res) => {
  const eventId = String(req.params.id)

  try {
    const txResult = db.transaction(() => {
      const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as any
      if (!event) {
        const err: any = new Error('Event not found')
        err.status = 404
        throw err
      }
      const del = db
        .prepare('DELETE FROM event_registrations WHERE event_id = ? AND user_id = ?')
        .run(eventId, req.user!.id)
      db.prepare('DELETE FROM registered_events WHERE user_id = ? AND event_id = ?').run(
        req.user!.id,
        eventId,
      )

      let promotedUserName: string | undefined
      let emailTarget: { email: string; full_name: string; eventTitle: string } | null = null

      if (del.changes > 0) {
        const nextWaiter = db
          .prepare(
            `SELECT w.id as wait_id, w.user_id, u.full_name, u.email
             FROM event_waitlist w
             INNER JOIN users u ON w.user_id = u.id
             WHERE w.event_id = ?
             ORDER BY w.created_at ASC LIMIT 1`,
          )
          .get(eventId) as { wait_id: string; user_id: string; full_name: string; email: string } | undefined

        if (nextWaiter) {
          db.prepare('DELETE FROM event_waitlist WHERE id = ?').run(nextWaiter.wait_id)
          db.prepare(
            'INSERT INTO event_registrations (id, event_id, user_id, division, paid) VALUES (?, ?, ?, ?, 1)',
          ).run(crypto.randomUUID(), eventId, nextWaiter.user_id, null)
          db.prepare('INSERT OR IGNORE INTO registered_events (user_id, event_id) VALUES (?, ?)').run(
            nextWaiter.user_id,
            eventId,
          )
          createNotification(
            nextWaiter.user_id,
            'Doorgeschoven vanaf wachtlijst!',
            `Er is een plek vrijgekomen voor ${event.title} en je bent automatisch ingeschreven.`,
            'event',
            '/events',
          )
          recordAudit(
            req.user,
            'event_waitlist_promoted',
            'event',
            eventId,
            `${nextWaiter.full_name} doorgeschoven naar ${event.title}`,
          )
          promotedUserName = nextWaiter.full_name
          emailTarget = {
            email: nextWaiter.email,
            full_name: nextWaiter.full_name,
            eventTitle: event.title,
          }
        } else {
          const newCount = Math.max(0, event.registered_count - 1)
          const newStatus = event.status === 'full' ? 'open' : event.status
          db.prepare('UPDATE events SET registered_count = ?, status = ? WHERE id = ?').run(
            newCount,
            newStatus,
            eventId,
          )
        }
      }

      const refreshed = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as any
      return {
        outcome: {
          ...parseJsonCols(refreshed, 'divisions'),
          junior_only: Boolean(refreshed.junior_only),
          vip_only: Boolean(refreshed.vip_only),
          ...(promotedUserName ? { promoted_user_name: promotedUserName } : {}),
        },
        emailTarget,
      }
    })()

    if (txResult.emailTarget?.email) {
      const target = txResult.emailTarget
      sendEmail({
        to: target.email,
        subject: `CIC Tennis — Je bent ingeschreven voor ${target.eventTitle}`,
        html: `<p>Beste ${target.full_name},</p><p>Goed nieuws! Er is een plek vrijgekomen voor <strong>${target.eventTitle}</strong> en je bent automatisch vanaf de wachtlijst ingeschreven.</p>`,
      }).catch(() => {})
    }

    res.json(txResult.outcome)
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message || 'Unregistration failed' })
  }
})

app.get('/api/waitlist-events', requireAuth, (req, res) => {
  const rows = db
    .prepare('SELECT event_id FROM event_waitlist WHERE user_id = ?')
    .all(req.user!.id) as { event_id: string }[]
  res.json(rows.map((r) => r.event_id))
})

app.post('/api/events/:id/waitlist', requireAuth, (req, res) => {
  const eventId = String(req.params.id)
  try {
    const out = db.transaction(() => {
      const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as any
      if (!event) {
        const err: any = new Error('Event not found')
        err.status = 404
        throw err
      }
      if (event.status === 'cancelled' || event.status === 'completed') {
        const err: any = new Error('Event is no longer open')
        err.status = 400
        throw err
      }
      const isReg = db
        .prepare('SELECT 1 FROM event_registrations WHERE event_id = ? AND user_id = ?')
        .get(eventId, req.user!.id)
      if (isReg) {
        const err: any = new Error('Already registered for this event')
        err.status = 409
        throw err
      }
      const isFull =
        event.status === 'full' || (event.capacity > 0 && event.registered_count >= event.capacity)
      if (!isFull) {
        const err: any = new Error('Event is not full yet; register directly instead')
        err.status = 400
        throw err
      }
      const alreadyWait = db
        .prepare('SELECT id FROM event_waitlist WHERE event_id = ? AND user_id = ?')
        .get(eventId, req.user!.id)
      if (alreadyWait) {
        const err: any = new Error('Already on waitlist for this event')
        err.status = 409
        throw err
      }

      db.prepare('INSERT INTO event_waitlist (id, event_id, user_id) VALUES (?, ?, ?)').run(
        crypto.randomUUID(),
        eventId,
        req.user!.id,
      )
      const posRow = db
        .prepare('SELECT COUNT(*) as c FROM event_waitlist WHERE event_id = ?')
        .get(eventId) as { c: number }
      createNotification(
        req.user!.id,
        'Op wachtlijst geplaatst',
        `Je staat op positie #${posRow.c} van de wachtlijst voor ${event.title}.`,
        'event',
        '/events',
      )
      return { waitlisted: true, position: posRow.c }
    })()
    res.status(201).json(out)
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to join waitlist' })
  }
})

app.delete('/api/events/:id/waitlist', requireAuth, (req, res) => {
  const eventId = String(req.params.id)
  db.prepare('DELETE FROM event_waitlist WHERE event_id = ? AND user_id = ?').run(
    eventId,
    req.user!.id,
  )
  res.json({ waitlisted: false })
})

// ─── INVOICES ────────────────────────────────────────────────────────────────

app.get('/api/invoices', requireAuth, (req, res) => {
  const base = `
    SELECT i.*, u.full_name as user_name, u.email as user_email, u.role as user_role, u.vip_tier as user_vip
    FROM invoices i LEFT JOIN users u ON i.user_id = u.id
  `
  const managedIds = getManagedUserIds(req.user!.id)
  const ph = managedIds.map(() => '?').join(',')
  const rows = isManagerRole(req.user!.role)
    ? (db.prepare(`${base} ORDER BY i.created_at DESC`).all() as any[])
    : (db
        .prepare(`${base} WHERE i.user_id IN (${ph}) ORDER BY i.created_at DESC`)
        .all(...managedIds) as any[])

  const result = rows.map((r) => ({
    id: r.id,
    invoice_number: r.invoice_number,
    user_id: r.user_id,
    amount: r.amount,
    vat_amount: r.vat_amount,
    description: r.description,
    status: r.status,
    due_date: r.due_date,
    paid_at: r.paid_at,
    created_at: r.created_at,
    billing_profile_id: r.billing_profile_id,
    lines: r.lines ? JSON.parse(r.lines) : undefined,
    in_sepa_batch: Boolean(r.sepa_batch_id),
    user: r.user_name
      ? {
          id: r.user_id,
          email: r.user_email,
          full_name: r.user_name,
          role: r.user_role,
          vip_tier: r.user_vip,
          created_at: '',
        }
      : undefined,
  }))
  res.json(result)
})

app.post('/api/invoices', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const i = req.body
  const id = i.id || crypto.randomUUID()
  if (i.billing_profile_id !== undefined && !isBillingProfileId(i.billing_profile_id)) {
    return res.status(400).json({ error: 'Invalid billing_profile_id' })
  }
  const profile = getBillingProfile(i.billing_profile_id)
  const hasRate = i.vat_rate !== undefined && i.vat_rate !== null && i.vat_rate !== ''
  const vatRate = hasRate ? Number(i.vat_rate) : profile.vat_rate
  if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) {
    return res.status(400).json({ error: 'Invalid vat_rate' })
  }
  // Optional invoice lines, each with its own VAT rate (e.g. 9% and 21% on one invoice).
  let lines: { description: string; amount: number; vat_rate: number; vat_amount: number }[] | null = null
  if (i.lines !== undefined && i.lines !== null) {
    if (!Array.isArray(i.lines) || i.lines.length < 1 || i.lines.length > 50) {
      return res.status(400).json({ error: 'Een factuur heeft 1 tot 50 regels' })
    }
    lines = []
    for (const l of i.lines) {
      const description = typeof l?.description === 'string' ? l.description.trim() : ''
      const lineAmount = cents(Number(l?.amount))
      const rate = l?.vat_rate === undefined || l?.vat_rate === '' ? profile.vat_rate : Number(l.vat_rate)
      if (!description || description.length > 200 || !Number.isFinite(lineAmount) || lineAmount === 0 || !Number.isFinite(rate) || rate < 0 || rate > 100) {
        return res.status(400).json({ error: 'Ongeldige factuurregel' })
      }
      lines.push({ description, amount: lineAmount, vat_rate: rate, vat_amount: vatFromGross(lineAmount, rate) })
    }
  }
  const amount = lines ? cents(lines.reduce((s, l) => s + l.amount, 0)) : Number(i.amount) || 0
  if (lines && amount <= 0) return res.status(400).json({ error: 'Het totaal moet groter zijn dan 0' })
  const vatAmount = lines
    ? cents(lines.reduce((s, l) => s + l.vat_amount, 0))
    : i.vat_amount !== undefined && i.vat_amount !== null && i.vat_amount !== ''
      ? Number(i.vat_amount)
      : vatFromGross(amount, vatRate)
  const description = (typeof i.description === 'string' && i.description.trim()) || (lines ? lines.map((l) => l.description).join(', ').slice(0, 200) : '')
  const invoiceNumber =
    typeof i.invoice_number === 'string' && i.invoice_number.trim()
      ? i.invoice_number.trim()
      : nextInvoiceNumber(profile.id)

  db.prepare(
    `INSERT INTO invoices (id, invoice_number, user_id, amount, vat_amount, description, status, due_date, paid_at, billing_profile_id, lines)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    invoiceNumber,
    i.user_id,
    amount,
    vatAmount,
    description,
    i.status || 'sent',
    i.due_date || dueDateFor(profile.id),
    i.paid_at || null,
    profile.id,
    lines ? JSON.stringify(lines) : null,
  )
  createNotification(
    i.user_id,
    'Nieuwe factuur',
    `Factuur ${invoiceNumber} (${description}) is aangemaakt.`,
    'invoice',
    '/billing',
  )
  const created = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as any
  res.status(201).json({ ...created, lines: created.lines ? JSON.parse(created.lines) : undefined })
})

app.put('/api/invoices/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const id = String(req.params.id)
  const existing = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as any
  if (!existing) return res.status(404).json({ error: 'Invoice not found' })

  const upd = buildSafeUpdate(req.body, [
    'amount',
    'vat_amount',
    'description',
    'status',
    'due_date',
    'paid_at',
  ])
  if (!upd) return res.status(400).json({ error: 'No valid fields to update' })

  db.transaction(() => {
    db.prepare(`UPDATE invoices SET ${upd.sets} WHERE id = ?`).run(...upd.values, id)
    // Edited totals no longer match the stored lines: fall back to a single-line invoice.
    if ('amount' in req.body || 'vat_amount' in req.body) db.prepare('UPDATE invoices SET lines = NULL WHERE id = ?').run(id)

    if (req.body.status === 'paid' && existing.status !== 'paid') {
      const txExists = db
        .prepare('SELECT id FROM transactions WHERE reference_id = ?')
        .get(existing.id)
      if (!txExists) {
        db.prepare(
          `INSERT INTO transactions (id, user_id, amount, type, description, category, reference_id, created_at)
           VALUES (?, ?, ?, 'income', ?, 'invoice', ?, ?)`,
        ).run(
          crypto.randomUUID(),
          existing.user_id,
          existing.amount,
          `Factuur ${existing.invoice_number} - ${existing.description}`,
          existing.id,
          new Date().toISOString(),
        )
      }
    }
  })()

  const updated = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as any
  res.json({ ...updated, lines: updated.lines ? JSON.parse(updated.lines) : undefined })
})

function reconcilePaidInvoice(
  invoiceId: string,
  provider: string,
  externalId: string,
  actor?: { id?: string; full_name?: string },
) {
  const txResult = db.transaction(() => {
    const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId) as any
    if (!inv || inv.status === 'paid') {
      return {
        outcome: { reconciled: false, invoice: inv || null },
        emailTarget: null as {
          email: string
          full_name: string
          invoiceNumber: string
          amount: number
        } | null,
      }
    }
    const now = new Date().toISOString()
    db.prepare("UPDATE invoices SET status = 'paid', paid_at = ? WHERE id = ?").run(now, inv.id)

    const txExists = db
      .prepare('SELECT id FROM transactions WHERE reference_id = ?')
      .get(inv.id)
    if (!txExists) {
      db.prepare(
        `INSERT INTO transactions (id, user_id, amount, type, description, category, reference_id, created_at)
         VALUES (?, ?, ?, 'income', ?, 'invoice', ?, ?)`,
      ).run(
        crypto.randomUUID(),
        inv.user_id,
        inv.amount,
        `Betaling ${inv.invoice_number} (${provider}: ${externalId})`,
        inv.id,
        now,
      )
    }

    createNotification(
      inv.user_id,
      'Factuur betaald',
      `Betaling voor factuur ${inv.invoice_number} (€${Number(inv.amount).toFixed(2)}) is ontvangen.`,
      'invoice',
      '/billing',
    )
    recordAudit(
      actor,
      'invoice_paid',
      'invoice',
      inv.id,
      `Factuur ${inv.invoice_number} betaald via ${provider} (${externalId})`,
    )

    const userRow = db
      .prepare('SELECT email, full_name FROM users WHERE id = ?')
      .get(inv.user_id) as { email: string; full_name: string } | undefined

    const emailTarget = userRow?.email
      ? {
          email: userRow.email,
          full_name: userRow.full_name,
          invoiceNumber: String(inv.invoice_number),
          amount: Number(inv.amount),
        }
      : null

    return {
      outcome: {
        reconciled: true,
        invoice: db.prepare('SELECT * FROM invoices WHERE id = ?').get(inv.id),
      },
      emailTarget,
    }
  })()

  if (txResult.emailTarget?.email) {
    const receipt = txResult.emailTarget
    sendEmail({
      to: receipt.email,
      subject: `CIC Tennis — Betaalbevestiging ${receipt.invoiceNumber}`,
      html: `<p>Beste ${receipt.full_name},</p><p>We hebben je betaling van <strong>€${receipt.amount.toFixed(2)}</strong> voor factuur <strong>${receipt.invoiceNumber}</strong> ontvangen. Bedankt!</p>`,
    }).catch(() => {})
  }

  return txResult.outcome
}

app.post('/api/invoices/:id/pay', requireAuth, async (req, res) => {
  const id = String(req.params.id)
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as any
  if (!inv) return res.status(404).json({ error: 'Invoice not found' })
  if (inv.user_id !== req.user!.id && !isManagerRole(req.user!.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  if (inv.status === 'paid' || inv.status === 'cancelled') {
    return res.status(400).json({ error: `Invoice is already ${inv.status}` })
  }
  if (inv.sepa_batch_id) {
    return res.status(409).json({ error: 'Invoice is being collected by SEPA direct debit' })
  }
  // Mollie/Stripe/Tikkie pay out to one company's account; others are paid by transfer.
  const payProfile = getBillingProfile(inv.billing_profile_id)
  if (!payProfile.online_payments) {
    return res.status(400).json({
      error: `Online betalen is niet mogelijk voor deze factuur. Maak het bedrag over naar ${payProfile.iban || 'de rekening op de factuur'} o.v.v. ${inv.invoice_number}.`,
    })
  }

  try {
    const intent = await createPaymentIntent({
      amount: Number(inv.amount),
      description: `Factuur ${inv.invoice_number} — ${inv.description}`,
      method: String(req.body?.method || 'ideal'),
      metadata: { invoice_id: inv.id, user_id: inv.user_id },
    })

    if (intent.checkoutUrl) {
      return res.json({
        status: 'redirect',
        checkoutUrl: intent.checkoutUrl,
        provider: intent.provider,
        externalId: intent.externalId,
      })
    }

    const rec = reconcilePaidInvoice(inv.id, intent.provider, intent.externalId, req.user)
    res.json({
      status: 'paid',
      invoice: rec.invoice,
      provider: intent.provider,
      externalId: intent.externalId,
    })
  } catch (err: any) {
    res.status(502).json({ error: err.message || 'Payment initiation failed' })
  }
})

// ─── TRANSACTIONS ────────────────────────────────────────────────────────────

app.get('/api/transactions', requireAuth, (req, res) => {
  const txs = isManagerRole(req.user!.role)
    ? db.prepare('SELECT * FROM transactions ORDER BY created_at DESC').all()
    : db
        .prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC')
        .all(req.user!.id)
  res.json(txs)
})

app.post('/api/transactions', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const t = req.body
  const id = t.id || crypto.randomUUID()
  db.prepare(
    `INSERT INTO transactions (id, user_id, amount, type, description, category, reference_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    t.user_id,
    Number(t.amount) || 0,
    t.type || 'expense',
    t.description || '',
    t.category || '',
    t.reference_id || null,
    t.created_at || new Date().toISOString(),
  )
  res.status(201).json(db.prepare('SELECT * FROM transactions WHERE id = ?').get(id))
})

// ─── SEPA MANDATES ───────────────────────────────────────────────────────────

app.get('/api/mandates', requireAuth, (req, res) => {
  const base = `
    SELECT m.*, u.full_name as user_name, u.email as user_email, u.role as user_role, u.vip_tier as user_vip
    FROM sepa_mandates m LEFT JOIN users u ON m.user_id = u.id
  `
  const rows = isManagerRole(req.user!.role)
    ? (db.prepare(`${base} ORDER BY m.created_at DESC`).all() as any[])
    : (db.prepare(`${base} WHERE m.user_id = ? ORDER BY m.created_at DESC`).all(req.user!.id) as any[])

  const result = rows.map((r) => ({
    id: r.id,
    user_id: r.user_id,
    iban: r.iban,
    account_holder: r.account_holder,
    status: r.status,
    created_at: r.created_at,
    approved_at: r.approved_at,
    reference: mandateReference(r.id),
    billing_profile_id: r.billing_profile_id,
    mandate_type: r.mandate_type,
    one_off_invoice_id: r.one_off_invoice_id || undefined,
    place: r.place || undefined,
    consent_at: r.consent_at || undefined,
    consent_text: r.consent_text || undefined,
    user: r.user_name
      ? {
          id: r.user_id,
          email: r.user_email,
          full_name: r.user_name,
          role: r.user_role,
          vip_tier: r.user_vip,
          created_at: '',
        }
      : undefined,
  }))
  res.json(result)
})

function mandateCreditor(profileId: string) {
  const p = getBillingProfile(profileId)
  return {
    billing_profile_id: p.id,
    label: p.label,
    creditor_name: p.company_name || 'CIC Tennis Academy',
    creditor_address: p.company_address,
    creditor_id: p.sepa_creditor_id,
  }
}

// What the member sees before agreeing, per company (each is its own creditor);
// the same text is stored with the consent.
app.get('/api/mandates/terms', requireAuth, (_req, res) => {
  res.json(
    listBillingProfiles().map((p) => {
      const c = mandateCreditor(p.id)
      return {
        ...c,
        authorisation: mandateAuthorisation(c.creditor_name, 'recurring'),
        authorisation_one_off: mandateAuthorisation(c.creditor_name, 'one_off'),
        ready: isValidCreditorId(c.creditor_id),
      }
    }),
  )
})

// A member gives a recurring SEPA mandate online, for their own account only:
// the consent must come from the debtor, so nobody can sign for someone else.
app.post('/api/mandates', requireAuth, (req, res) => {
  const m = req.body || {}
  if (m.user_id && String(m.user_id) !== req.user!.id) {
    return res.status(400).json({ error: 'A mandate can only be given by the member themselves' })
  }
  const holder = typeof m.account_holder === 'string' ? m.account_holder.trim() : ''
  const place = typeof m.place === 'string' ? m.place.trim() : ''
  if (!m.iban || !holder || !place) return res.status(400).json({ error: 'IBAN, account holder and place are required' })
  if (!isValidIban(m.iban)) return res.status(400).json({ error: 'Invalid IBAN' })
  if (m.consent !== true) return res.status(400).json({ error: 'Consent is required' })
  if (m.billing_profile_id !== undefined && !isBillingProfileId(m.billing_profile_id)) {
    return res.status(400).json({ error: 'Invalid billing_profile_id' })
  }
  const c = mandateCreditor(m.billing_profile_id)
  if (!isValidCreditorId(c.creditor_id)) return res.status(400).json({ error: 'Direct debit is not set up yet' })
  const type = m.mandate_type === undefined ? 'recurring' : m.mandate_type
  if (type !== 'recurring' && type !== 'one_off') return res.status(400).json({ error: 'mandate_type must be recurring or one_off' })
  // A one-off mandate is for one open invoice of this member and company.
  let oneOff: { id: string; invoice_number: string; amount: number } | undefined
  if (type === 'one_off') {
    oneOff = db
      .prepare(
        `SELECT id, invoice_number, amount FROM invoices
         WHERE id = ? AND user_id = ? AND billing_profile_id = ? AND status IN ('sent', 'overdue') AND sepa_batch_id IS NULL`,
      )
      .get(String(m.invoice_id || ''), req.user!.id, c.billing_profile_id) as typeof oneOff
    if (!oneOff) return res.status(400).json({ error: 'A one-off mandate needs one of your open invoices of this company' })
  }

  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  const doc = buildMandateDocument({
    type,
    concerns: oneOff ? `factuur ${oneOff.invoice_number}, EUR ${Number(oneOff.amount).toFixed(2)}` : undefined,
    creditorName: c.creditor_name,
    creditorAddress: c.creditor_address,
    creditorId: c.creditor_id,
    reference: mandateReference(id),
    debtorName: holder,
    debtorIban: m.iban,
    place,
    signedAt: now,
  })
  db.transaction(() => {
    // One recurring mandate per member per company: a new one replaces the old.
    // A one-off mandate (or a new one for the same invoice) leaves the others alone.
    if (type === 'recurring') {
      db.prepare(
        "UPDATE sepa_mandates SET status = 'cancelled' WHERE user_id = ? AND billing_profile_id = ? AND mandate_type = 'recurring' AND status != 'cancelled'",
      ).run(req.user!.id, c.billing_profile_id)
    } else {
      db.prepare("UPDATE sepa_mandates SET status = 'cancelled' WHERE one_off_invoice_id = ? AND status != 'cancelled'").run(oneOff!.id)
    }
    db.prepare(
      `INSERT INTO sepa_mandates (id, user_id, iban, account_holder, status, approved_at, place, consent_text, consent_at, consent_ip, consent_user_id, billing_profile_id, mandate_type, one_off_invoice_id)
       VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.user!.id, normalizeIban(m.iban), holder, now, place, doc, now, req.ip || '', req.user!.id, c.billing_profile_id, type, oneOff?.id ?? null)
    recordAudit(req.user, 'sepa_mandate_signed', 'sepa_mandate', id, mandateReference(id))
  })()

  const u = db.prepare('SELECT email, full_name FROM users WHERE id = ?').get(req.user!.id) as
    | { email: string; full_name: string }
    | undefined
  if (u?.email) {
    sendEmail({
      to: u.email,
      subject: `${c.creditor_name} — Bevestiging SEPA-machtiging ${mandateReference(id)}`,
      html: `<p>Beste ${u.full_name},</p><p>Hierbij de bevestiging van je doorlopende SEPA-machtiging:</p><pre style="font-family:inherit;white-space:pre-wrap">${doc
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')}</pre>`,
      text: doc,
    }).catch(() => {})
  }
  res.status(201).json(db.prepare('SELECT * FROM sepa_mandates WHERE id = ?').get(id))
})

// The member (or a manager) withdraws a mandate; it is never collected again.
app.post('/api/mandates/:id/revoke', requireAuth, (req, res) => {
  const m = db.prepare('SELECT id, user_id FROM sepa_mandates WHERE id = ?').get(String(req.params.id)) as
    | { id: string; user_id: string }
    | undefined
  if (!m) return res.status(404).json({ error: 'Mandate not found' })
  if (m.user_id !== req.user!.id && !isManagerRole(req.user!.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  db.prepare("UPDATE sepa_mandates SET status = 'cancelled' WHERE id = ?").run(m.id)
  recordAudit(req.user, 'sepa_mandate_revoked', 'sepa_mandate', m.id)
  res.json(db.prepare('SELECT * FROM sepa_mandates WHERE id = ?').get(m.id))
})

// ─── SEPA INCASSO BATCHES ────────────────────────────────────────────────────
// pain.008 files for upload in ABN AMRO Internet Bankieren Zakelijk. An invoice
// in a batch is locked (sepa_batch_id) until the batch is confirmed (= paid)
// or deleted; it is never collected twice.

function collectibleInvoices(profileId: string) {
  return db
    .prepare(
      `SELECT i.id, i.invoice_number, i.amount, i.description,
              m.id AS mandate_id, m.iban, m.account_holder, m.consent_at AS mandate_signed_at, m.first_collected_at, m.mandate_type
       FROM invoices i
       JOIN sepa_mandates m ON m.id = COALESCE(
         (SELECT id FROM sepa_mandates
          WHERE one_off_invoice_id = i.id AND mandate_type = 'one_off' AND status = 'active' AND consent_at IS NOT NULL
          ORDER BY consent_at DESC LIMIT 1),
         (SELECT id FROM sepa_mandates
          WHERE user_id = i.user_id AND billing_profile_id = i.billing_profile_id AND mandate_type = 'recurring'
            AND status = 'active' AND consent_at IS NOT NULL
          ORDER BY consent_at DESC LIMIT 1))
       WHERE i.billing_profile_id = ? AND i.status IN ('sent', 'overdue') AND i.sepa_batch_id IS NULL AND i.amount > 0
       ORDER BY i.created_at`,
    )
    .all(profileId) as {
    id: string
    invoice_number: string
    amount: number
    description: string
    mandate_id: string
    iban: string
    account_holder: string
    mandate_signed_at: string
    first_collected_at: string | null
    mandate_type: 'recurring' | 'one_off'
  }[]
}

app.get('/api/sepa/batches', requireAuth, requireRole('manager', 'owner'), (_req, res) => {
  const collectible = Object.fromEntries(
    listBillingProfiles().map((p) => {
      const pending = collectibleInvoices(p.id).filter((r) => isValidIban(r.iban))
      return [p.id, { count: pending.length, total: Math.round(pending.reduce((a, r) => a + Number(r.amount) * 100, 0)) / 100 }]
    }),
  )
  res.json({
    batches: db
      .prepare(
        'SELECT id, billing_profile_id, msg_id, collection_date, tx_count, total, status, created_at, confirmed_at FROM sepa_batches ORDER BY created_at DESC',
      )
      .all(),
    collectible,
  })
})

app.post('/api/sepa/batches', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const date = String(req.body?.collection_date || '')
  const tomorrow = addDaysIso(new Date().toISOString().slice(0, 10), 1)
  // ponytail: D-1 and weekends only; TARGET2 holidays are left to the bank's own check.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < tomorrow || [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay())) {
    return res.status(400).json({ error: 'collection_date must be a weekday from tomorrow on (YYYY-MM-DD)' })
  }
  if (req.body?.billing_profile_id !== undefined && !isBillingProfileId(req.body.billing_profile_id)) {
    return res.status(400).json({ error: 'Invalid billing_profile_id' })
  }
  const profile = getBillingProfile(req.body?.billing_profile_id)
  if (!isValidCreditorId(profile.sepa_creditor_id)) return res.status(400).json({ error: `Set a valid Incassant-ID for ${profile.label} first` })
  if (!isValidIban(profile.iban)) return res.status(400).json({ error: `Set a valid IBAN for ${profile.label} first` })

  const rows = collectibleInvoices(profile.id)
  const usable = rows.filter((r) => isValidIban(r.iban))
  if (usable.length === 0) return res.status(400).json({ error: 'No open invoices with an active mandate' })

  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  const msgId = `CIC-${now.slice(0, 10).replace(/-/g, '')}-${id.slice(0, 8)}`
  const xml = buildPain008({
    msgId,
    createdAt: now,
    collectionDate: date,
    creditorName: profile.company_name || 'CIC Tennis Academy',
    creditorIban: profile.iban,
    creditorId: profile.sepa_creditor_id,
    transactions: usable.map((r) => ({
      endToEndId: r.invoice_number,
      amount: Number(r.amount),
      mandateId: mandateReference(r.mandate_id),
      mandateSignedOn: r.mandate_signed_at.slice(0, 10),
      sequence: r.mandate_type === 'one_off' ? 'OOFF' : r.first_collected_at ? 'RCUR' : 'FRST',
      debtorName: r.account_holder,
      debtorIban: r.iban,
      remittance: `Factuur ${r.invoice_number} ${r.description}`,
    })),
  })
  const total = Math.round(usable.reduce((a, r) => a + Number(r.amount) * 100, 0)) / 100
  db.transaction(() => {
    db.prepare(
      'INSERT INTO sepa_batches (id, billing_profile_id, msg_id, collection_date, tx_count, total, xml) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, profile.id, msgId, date, usable.length, total, xml)
    const lock = db.prepare('UPDATE invoices SET sepa_batch_id = ?, sepa_mandate_id = ? WHERE id = ?')
    for (const r of usable) lock.run(id, r.mandate_id, r.id)
    recordAudit(req.user, 'sepa_batch_created', 'sepa_batch', id, `${usable.length} incasso's, €${total.toFixed(2)} op ${date}`)
  })()
  res.status(201).json({
    ...(db.prepare('SELECT id, billing_profile_id, msg_id, collection_date, tx_count, total, status, created_at FROM sepa_batches WHERE id = ?').get(id) as object),
    skipped_invalid_iban: rows.length - usable.length,
  })
})

app.get('/api/sepa/batches/:id/file', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const b = db.prepare('SELECT msg_id, xml FROM sepa_batches WHERE id = ?').get(String(req.params.id)) as
    | { msg_id: string; xml: string }
    | undefined
  if (!b) return res.status(404).json({ error: 'Batch not found' })
  res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${b.msg_id}.xml"`)
  res.send(b.xml)
})

// After the collection date, once the money is on the account statement.
app.post('/api/sepa/batches/:id/confirm', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const b = db.prepare('SELECT * FROM sepa_batches WHERE id = ?').get(String(req.params.id)) as any
  if (!b) return res.status(404).json({ error: 'Batch not found' })
  if (b.status !== 'created') return res.status(400).json({ error: `Batch is already ${b.status}` })
  const invoices = db.prepare('SELECT id, sepa_mandate_id FROM invoices WHERE sepa_batch_id = ?').all(b.id) as { id: string; sepa_mandate_id: string }[]
  let reconciled = 0
  for (const inv of invoices) {
    if (reconcilePaidInvoice(inv.id, 'sepa', b.msg_id, req.user).reconciled) reconciled++
  }
  db.transaction(() => {
    const first = db.prepare(
      "UPDATE sepa_mandates SET first_collected_at = ? WHERE id = ? AND mandate_type = 'recurring' AND first_collected_at IS NULL",
    )
    const now = new Date().toISOString()
    for (const inv of invoices) first.run(now, inv.sepa_mandate_id)
    db.prepare("UPDATE sepa_batches SET status = 'confirmed', confirmed_at = ? WHERE id = ?").run(now, b.id)
    recordAudit(req.user, 'sepa_batch_confirmed', 'sepa_batch', b.id, `${reconciled} facturen betaald`)
  })()
  res.json({ confirmed: true, reconciled })
})

// Only for a batch that was not (successfully) uploaded: releases its invoices.
app.delete('/api/sepa/batches/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const b = db.prepare('SELECT id, status FROM sepa_batches WHERE id = ?').get(String(req.params.id)) as any
  if (!b) return res.status(404).json({ error: 'Batch not found' })
  if (b.status !== 'created') return res.status(400).json({ error: 'A confirmed batch cannot be deleted' })
  db.transaction(() => {
    db.prepare('UPDATE invoices SET sepa_batch_id = NULL, sepa_mandate_id = NULL WHERE sepa_batch_id = ?').run(b.id)
    db.prepare('DELETE FROM sepa_batches WHERE id = ?').run(b.id)
    recordAudit(req.user, 'sepa_batch_deleted', 'sepa_batch', b.id)
  })()
  res.json({ success: true })
})

// ─── COACH PAYOUTS ───────────────────────────────────────────────────────────

app.get('/api/payouts', requireAuth, (req, res) => {
  const role = req.user!.role
  if (!isStaffRole(role)) {
    return res.json([])
  }
  const base = `
    SELECT p.*, u.full_name as coach_name, u.email as coach_email, u.role as coach_role, u.vip_tier as coach_vip
    FROM coach_payouts p LEFT JOIN users u ON p.coach_id = u.id
  `
  const rows = isManagerRole(role)
    ? (db.prepare(`${base} ORDER BY p.requested_at DESC`).all() as any[])
    : (db.prepare(`${base} WHERE p.coach_id = ? ORDER BY p.requested_at DESC`).all(req.user!.id) as any[])

  const result = rows.map((r) => ({
    id: r.id,
    coach_id: r.coach_id,
    amount: r.amount,
    status: r.status,
    period_start: r.period_start,
    period_end: r.period_end,
    lessons_count: r.lessons_count,
    requested_at: r.requested_at,
    processed_at: r.processed_at,
    coach: r.coach_name
      ? {
          id: r.coach_id,
          email: r.coach_email,
          full_name: r.coach_name,
          role: r.coach_role,
          vip_tier: r.coach_vip,
          created_at: '',
        }
      : undefined,
  }))
  res.json(result)
})

app.post('/api/payouts/calculate', requireAuth, requireRole('coach', 'manager', 'owner'), (req, res) => {
  const coachId =
    isManagerRole(req.user!.role) && req.body?.coach_id
      ? String(req.body.coach_id)
      : req.user!.id
  const periodStart = String(req.body?.period_start || '2000-01-01')
  const periodEnd = String(req.body?.period_end || '2099-12-31')
  const rate = Math.max(0.1, Math.min(1, Number(req.body?.commission_rate) || 0.65))

  const rows = db
    .prepare(
      `SELECT b.duration, b.start_time, cl.hourly_rate, cl.evening_rate
       FROM bookings b
       LEFT JOIN clubs cl ON b.club_id = cl.id
       WHERE b.coach_id = ? AND b.status = 'completed' AND b.date >= ? AND b.date <= ?`,
    )
    .all(coachId, periodStart, periodEnd) as {
    duration: number
    start_time: string
    hourly_rate: number | null
    evening_rate: number | null
  }[]

  let totalHours = 0
  let grossRevenue = 0
  for (const r of rows) {
    const hrs = (Number(r.duration) || 60) / 60
    totalHours += hrs
    const startH = parseInt(String(r.start_time || '10').split(':')[0], 10)
    const hourly = startH >= 18 ? Number(r.evening_rate ?? 35) : Number(r.hourly_rate ?? 25)
    grossRevenue += hrs * hourly
  }

  const suggestedAmount = Math.round(grossRevenue * rate * 100) / 100
  res.json({
    coach_id: coachId,
    period_start: periodStart,
    period_end: periodEnd,
    lessons_count: rows.length,
    total_hours: Math.round(totalHours * 10) / 10,
    gross_revenue: Math.round(grossRevenue * 100) / 100,
    commission_rate: rate,
    suggested_amount: suggestedAmount,
  })
})

app.post('/api/payouts', requireAuth, requireRole('coach', 'manager', 'owner'), (req, res) => {
  const p = req.body
  const coachId = isManagerRole(req.user!.role) && p.coach_id ? String(p.coach_id) : req.user!.id
  const id = p.id || crypto.randomUUID()
  db.prepare(
    `INSERT INTO coach_payouts (id, coach_id, amount, status, period_start, period_end, lessons_count, processed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    coachId,
    Number(p.amount) || 0,
    'pending',
    p.period_start,
    p.period_end,
    Number(p.lessons_count) || 0,
    null,
  )
  res.status(201).json(db.prepare('SELECT * FROM coach_payouts WHERE id = ?').get(id))
})

app.put('/api/payouts/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const upd = buildSafeUpdate(req.body, [
    'amount',
    'status',
    'period_start',
    'period_end',
    'lessons_count',
    'processed_at',
  ])
  if (!upd) return res.status(400).json({ error: 'No valid fields to update' })
  db.prepare(`UPDATE coach_payouts SET ${upd.sets} WHERE id = ?`).run(...upd.values, req.params.id)
  const updated = db.prepare('SELECT * FROM coach_payouts WHERE id = ?').get(req.params.id)
  if (!updated) return res.status(404).json({ error: 'Payout not found' })
  res.json(updated)
})

app.post('/api/payouts/:id/approve', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const payoutId = String(req.params.id)
  const existing = db.prepare('SELECT * FROM coach_payouts WHERE id = ?').get(payoutId) as any
  if (!existing) return res.status(404).json({ error: 'Payout not found' })
  if (existing.status !== 'pending') {
    return res.status(400).json({ error: `Payout is already ${existing.status}` })
  }

  const payoutRef = `po_${crypto.randomUUID().slice(0, 16)}`
  db.transaction(() => {
    db.prepare("UPDATE coach_payouts SET status = 'approved' WHERE id = ?").run(payoutId)
    createNotification(
      existing.coach_id,
      'Uitbetaling goedgekeurd',
      `Je uitbetaling van €${Number(existing.amount).toFixed(2)} (${existing.period_start} - ${existing.period_end}) is goedgekeurd.`,
      'payout',
      '/billing',
    )
    recordAudit(
      req.user,
      'payout_approved',
      'coach_payout',
      payoutId,
      `Coach ${existing.coach_id}: €${Number(existing.amount).toFixed(2)} (${payoutRef})`,
    )
  })()

  res.json({
    payout: db.prepare('SELECT * FROM coach_payouts WHERE id = ?').get(payoutId),
    payout_ref: payoutRef,
  })
})

// ─── COACH AVAILABILITY ──────────────────────────────────────────────────────

app.get('/api/coach-availability', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM coach_availability').all() as any[]
  const result: Record<string, { days: string[]; start: string; end: string }> = {}
  for (const r of rows) {
    if (!result[r.coach_id]) {
      result[r.coach_id] = { days: [], start: r.start_time, end: r.end_time }
    }
    result[r.coach_id].days.push(String(r.day_of_week))
  }
  res.json(result)
})

app.put('/api/coach-availability/:coachId', requireAuth, (req, res) => {
  const coachId = String(req.params.coachId)
  if (!isManagerRole(req.user!.role) && req.user!.id !== coachId) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  const { days, start, end } = req.body
  db.transaction(() => {
    db.prepare('DELETE FROM coach_availability WHERE coach_id = ?').run(coachId)
    const ins = db.prepare(
      'INSERT INTO coach_availability (id, coach_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?, ?)',
    )
    for (const day of days || []) {
      ins.run(crypto.randomUUID(), coachId, String(day), start || '09:00', end || '17:00')
    }
  })()
  res.json({ success: true })
})

// ─── USER PAYMENT METHODS ────────────────────────────────────────────────────

app.get('/api/payment-methods', requireAuth, (req, res) => {
  const rows = isManagerRole(req.user!.role)
    ? (db.prepare('SELECT * FROM user_payment_methods').all() as any[])
    : (db.prepare('SELECT * FROM user_payment_methods WHERE user_id = ?').all(req.user!.id) as any[])
  const result: Record<string, string[]> = {}
  for (const r of rows) {
    if (!result[r.user_id]) result[r.user_id] = []
    result[r.user_id].push(r.method)
  }
  res.json(result)
})

app.put('/api/payment-methods/:userId', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const userId = String(req.params.userId)
  const { methods } = req.body
  db.transaction(() => {
    db.prepare('DELETE FROM user_payment_methods WHERE user_id = ?').run(userId)
    const ins = db.prepare('INSERT INTO user_payment_methods (user_id, method) VALUES (?, ?)')
    for (const m of methods || []) ins.run(userId, m)
  })()
  res.json({ success: true })
})

// ─── CHAT ────────────────────────────────────────────────────────────────────

app.get('/api/chat/directory', requireAuth, (req, res) => {
  const role = req.user!.role
  const rows = isStaffRole(role)
    ? (db
        .prepare(
          'SELECT id, full_name, role, vip_tier, avatar_url FROM users WHERE is_active = 1 AND id != ? ORDER BY full_name',
        )
        .all(req.user!.id) as any[])
    : (db
        .prepare(
          "SELECT id, full_name, role, vip_tier, avatar_url FROM users WHERE is_active = 1 AND id != ? AND role IN ('coach', 'manager', 'owner') ORDER BY full_name",
        )
        .all(req.user!.id) as any[])
  res.json(rows)
})

app.get('/api/chat/conversations/:userId', requireAuth, (req, res) => {
  const userId = String(req.params.userId)
  if (userId !== req.user!.id && !isManagerRole(req.user!.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  const convs = db
    .prepare(
      `
    SELECT cc.* FROM chat_conversations cc
    INNER JOIN chat_participants cp ON cc.id = cp.conversation_id
    WHERE cp.user_id = ? ORDER BY cc.created_at DESC
  `,
    )
    .all(userId) as any[]

  const result = convs
    .map((conv) => {
      const participants = db
        .prepare(
          `
        SELECT u.id, u.full_name, u.role, u.vip_tier, u.avatar_url
        FROM chat_participants cp INNER JOIN users u ON cp.user_id = u.id
        WHERE cp.conversation_id = ?
      `,
        )
        .all(conv.id) as any[]
      const lastMessage = db
        .prepare(
          `SELECT cm.*, u.full_name as sender_name
           FROM chat_messages cm LEFT JOIN users u ON cm.sender_id = u.id
           WHERE cm.conversation_id = ? ORDER BY cm.created_at DESC LIMIT 1`,
        )
        .get(conv.id) as any
      const unreadCount =
        (
          db
            .prepare(
              'SELECT COUNT(*) as c FROM chat_messages WHERE conversation_id = ? AND sender_id != ? AND read = 0',
            )
            .get(conv.id, userId) as any
        )?.c || 0
      return {
        ...conv,
        participants,
        lastMessage: lastMessage ? { ...lastMessage, read: Boolean(lastMessage.read) } : null,
        unreadCount,
      }
    })
    .sort((a, b) => {
      const ta = new Date(a.lastMessage?.created_at || a.created_at).getTime()
      const tb = new Date(b.lastMessage?.created_at || b.created_at).getTime()
      return tb - ta
    })
  res.json(result)
})

app.get('/api/chat/messages/:conversationId', requireAuth, (req, res) => {
  const isParticipant = db
    .prepare('SELECT 1 FROM chat_participants WHERE conversation_id = ? AND user_id = ?')
    .get(req.params.conversationId, req.user!.id)
  if (!isParticipant && !isManagerRole(req.user!.role)) {
    return res.status(403).json({ error: 'Not a participant' })
  }
  const messages = db
    .prepare(
      `SELECT cm.*, u.full_name as sender_name
       FROM chat_messages cm LEFT JOIN users u ON cm.sender_id = u.id
       WHERE cm.conversation_id = ? ORDER BY cm.created_at ASC`,
    )
    .all(req.params.conversationId) as any[]
  res.json(messages.map((m) => ({ ...m, read: Boolean(m.read) })))
})

app.post('/api/chat/messages', requireAuth, (req, res) => {
  const m = req.body
  const content = typeof m?.content === 'string' ? m.content.trim() : ''
  if (!m?.conversation_id || !content) {
    return res.status(400).json({ error: 'conversation_id and content are required' })
  }
  const isParticipant = db
    .prepare('SELECT 1 FROM chat_participants WHERE conversation_id = ? AND user_id = ?')
    .get(m.conversation_id, req.user!.id)
  if (!isParticipant) {
    return res.status(403).json({ error: 'Not a participant' })
  }
  const id = m.id || crypto.randomUUID()
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO chat_messages (id, conversation_id, sender_id, content, type, read, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`,
  ).run(id, m.conversation_id, req.user!.id, content, m.type || 'text', now)

  const created = db
    .prepare(
      `SELECT cm.*, u.full_name as sender_name
       FROM chat_messages cm LEFT JOIN users u ON cm.sender_id = u.id
       WHERE cm.id = ?`,
    )
    .get(id) as any

  const convUsers = db
    .prepare('SELECT user_id FROM chat_participants WHERE conversation_id = ?')
    .all(m.conversation_id) as { user_id: string }[]
  pushRealtimeEvent(
    convUsers.map((u) => u.user_id),
    'chat_message',
    { conversation_id: m.conversation_id, sender_id: req.user!.id },
  )

  res.status(201).json({ ...created, read: Boolean(created.read) })
})

app.put('/api/chat/messages/read/:conversationId/:userId', requireAuth, (req, res) => {
  if (req.params.userId !== req.user!.id) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  db.prepare('UPDATE chat_messages SET read = 1 WHERE conversation_id = ? AND sender_id != ?').run(
    req.params.conversationId,
    req.user!.id,
  )
  res.json({ success: true })
})

app.post('/api/chat/conversations', requireAuth, (req, res) => {
  const c = req.body
  const type = c.type === 'group' ? 'group' : 'direct'
  if (type === 'group' && !isStaffRole(req.user!.role)) {
    return res.status(403).json({ error: 'Only staff can create group chats' })
  }

  const participants = Array.isArray(c.participants)
    ? Array.from(new Set([...c.participants.map(String), req.user!.id]))
    : [req.user!.id]

  if (type === 'direct' && participants.length === 2) {
    const [u1, u2] = participants
    const existing = db
      .prepare(
        `SELECT cc.id FROM chat_conversations cc
         WHERE cc.type = 'direct'
           AND EXISTS (SELECT 1 FROM chat_participants p1 WHERE p1.conversation_id = cc.id AND p1.user_id = ?)
           AND EXISTS (SELECT 1 FROM chat_participants p2 WHERE p2.conversation_id = cc.id AND p2.user_id = ?)
           AND (SELECT COUNT(*) FROM chat_participants p3 WHERE p3.conversation_id = cc.id) = 2
         LIMIT 1`,
      )
      .get(u1, u2) as { id: string } | undefined
    if (existing) {
      return res.json({ id: existing.id, reused: true })
    }
  }

  const id = c.id || crypto.randomUUID()
  db.transaction(() => {
    db.prepare('INSERT INTO chat_conversations (id, type, name) VALUES (?, ?, ?)').run(
      id,
      type,
      c.name || null,
    )
    const ins = db.prepare('INSERT OR IGNORE INTO chat_participants (conversation_id, user_id) VALUES (?, ?)')
    for (const uid of participants) ins.run(id, uid)
  })()
  res.status(201).json({ id })
})

app.put(
  '/api/chat/conversations/:id',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    const id = String(req.params.id)
    const conv = db.prepare('SELECT * FROM chat_conversations WHERE id = ?').get(id) as any
    if (!conv) return res.status(404).json({ error: 'Conversation not found' })

    const { name, participants } = req.body
    db.transaction(() => {
      if (typeof name === 'string') {
        db.prepare('UPDATE chat_conversations SET name = ? WHERE id = ?').run(name.trim(), id)
      }
      if (Array.isArray(participants)) {
        const nextParticipants = Array.from(new Set([...participants.map(String), req.user!.id]))
        db.prepare('DELETE FROM chat_participants WHERE conversation_id = ?').run(id)
        const ins = db.prepare('INSERT OR IGNORE INTO chat_participants (conversation_id, user_id) VALUES (?, ?)')
        for (const uid of nextParticipants) ins.run(id, uid)
      }
    })()
    res.json({ success: true })
  },
)

app.delete(
  '/api/chat/conversations/:id',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    const id = String(req.params.id)
    db.prepare("DELETE FROM chat_conversations WHERE id = ? AND type = 'group'").run(id)
    res.json({ success: true })
  },
)

// ─── QR CHECK-IN ─────────────────────────────────────────────────────────────

app.get('/api/checkins', requireAuth, requireRole('coach', 'manager', 'owner'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT ck.*, u.full_name as user_name, s.full_name as scanned_by_name,
              b.date as booking_date, b.start_time as booking_time
       FROM checkins ck
       LEFT JOIN users u ON ck.user_id = u.id
       LEFT JOIN users s ON ck.scanned_by = s.id
       LEFT JOIN bookings b ON ck.booking_id = b.id
       ORDER BY ck.created_at DESC LIMIT 50`,
    )
    .all()
  res.json(rows)
})

app.post('/api/checkins', requireAuth, requireRole('coach', 'manager', 'owner'), (req, res) => {
  const qrValue = typeof req.body?.qr_value === 'string' ? req.body.qr_value.trim() : ''
  if (!qrValue) return res.status(400).json({ error: 'qr_value is required' })

  let parsedUserId: string | null = null
  if (qrValue.startsWith('cic-tennis://checkin/')) {
    const parts = qrValue.split('/')
    if (parts[3]) parsedUserId = parts[3]
  }

  const targetUser = parsedUserId
    ? (db.prepare('SELECT id, full_name FROM users WHERE id = ?').get(parsedUserId) as
        | { id: string; full_name: string }
        | undefined)
    : undefined

  const todayStr = new Date().toISOString().slice(0, 10)
  const result = db.transaction(() => {
    let bookingId: string | null = null
    let bookingCompleted = false

    if (targetUser) {
      const booking = db
        .prepare(
          `SELECT * FROM bookings
           WHERE user_id = ? AND status IN ('confirmed', 'pending')
           ORDER BY ABS(julianday(date) - julianday(?)) ASC, start_time ASC LIMIT 1`,
        )
        .get(targetUser.id, todayStr) as any

      if (booking) {
        bookingId = booking.id
        if (booking.date === todayStr && booking.status === 'confirmed') {
          db.prepare("UPDATE bookings SET status = 'completed' WHERE id = ?").run(booking.id)
          bookingCompleted = true
        }
      }

      createNotification(
        targetUser.id,
        'Check-in bevestigd',
        bookingCompleted
          ? 'Je check-in is geregistreerd en je les van vandaag is afgetekend.'
          : 'Je check-in bij de club is geregistreerd.',
        'booking',
        '/chat',
      )
    }

    const id = crypto.randomUUID()
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO checkins (id, user_id, scanned_by, booking_id, qr_value, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, targetUser?.id || null, req.user!.id, bookingId, qrValue, now)

    const row = db
      .prepare(
        `SELECT ck.*, u.full_name as user_name, s.full_name as scanned_by_name,
                b.date as booking_date, b.start_time as booking_time
         FROM checkins ck
         LEFT JOIN users u ON ck.user_id = u.id
         LEFT JOIN users s ON ck.scanned_by = s.id
         LEFT JOIN bookings b ON ck.booking_id = b.id
         WHERE ck.id = ?`,
      )
      .get(id) as any

    return { ...row, booking_completed: bookingCompleted }
  })()

  res.status(201).json(result)
})

app.delete('/api/checkins', requireAuth, requireRole('manager', 'owner'), (_req, res) => {
  db.prepare('DELETE FROM checkins').run()
  res.json({ success: true })
})

// ─── REPORTS & CLUB FINANCIALS ───────────────────────────────────────────────

app.get('/api/reports/summary', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const { from, to } = reportPeriod(String(req.query.range || 'all'))

  const txRows = db.prepare('SELECT * FROM transactions WHERE created_at >= ? AND created_at < ?').all(from, to) as any[]
  const invoiceRows = db.prepare('SELECT * FROM invoices WHERE created_at >= ? AND created_at < ?').all(from, to) as any[]
  const bookingRows = db
    .prepare(
      `SELECT b.*, cl.hourly_rate, cl.evening_rate
       FROM bookings b LEFT JOIN clubs cl ON b.club_id = cl.id
       WHERE b.status != 'cancelled' AND b.date >= ? AND b.date < ?`,
    )
    .all(from.slice(0, 10), to.slice(0, 10)) as any[]
  const payoutRows = db
    .prepare(
      `SELECT cp.*, u.full_name as coach_name
       FROM coach_payouts cp LEFT JOIN users u ON cp.coach_id = u.id
       WHERE cp.requested_at >= ? AND cp.requested_at < ?`,
    )
    .all(from, to) as any[]

  const categoryLabels: Record<string, string> = {
    package: 'Lespakketten',
    event: 'Evenementen',
    invoice: 'Facturen',
    court: 'Baanhuur extern',
  }

  const incomeMap = new Map<string, { category: string; amount: number; count: number }>()
  for (const tx of txRows) {
    if (tx.category === 'refund' || tx.category === 'payout') continue
    if (tx.type === 'income' || ['package', 'event', 'invoice'].includes(tx.category)) {
      const cat = categoryLabels[tx.category] || tx.category || 'Overig'
      const cur = incomeMap.get(cat) || { category: cat, amount: 0, count: 0 }
      cur.amount += Math.abs(Number(tx.amount) || 0)
      cur.count += 1
      incomeMap.set(cat, cur)
    }
  }
  const incomeData = Array.from(incomeMap.values()).map((d) => ({
    ...d,
    amount: Math.round(d.amount * 100) / 100,
  }))

  const refundTotal = txRows
    .filter((tx) => tx.category === 'refund')
    .reduce((a, tx) => a + Math.abs(Number(tx.amount) || 0), 0)

  const coachPayoutExpense = payoutRows
    .filter((p) => p.status === 'approved' || p.status === 'paid')
    .reduce((a, p) => a + Math.abs(Number(p.amount) || 0), 0)

  const courtRentalExpense = bookingRows.reduce((a, b) => {
    const startH = parseInt(String(b.start_time || '10').split(':')[0], 10)
    const rate = startH >= 18 ? Number(b.evening_rate || 35) : Number(b.hourly_rate || 25)
    return a + rate * ((Number(b.duration) || 60) / 60) * 0.45
  }, 0)

  const expenseData = [
    { category: 'Coach uitbetalingen', amount: Math.round(coachPayoutExpense * 100) / 100 },
    { category: 'Baanhuur', amount: Math.round(courtRentalExpense * 100) / 100 },
    ...(refundTotal > 0
      ? [{ category: 'Restituties', amount: Math.round(refundTotal * 100) / 100 }]
      : []),
  ].filter((d) => d.amount > 0)

  const totalIncome = Math.round(incomeData.reduce((a, d) => a + d.amount, 0) * 100) / 100
  const totalExpenses = Math.round(expenseData.reduce((a, d) => a + d.amount, 0) * 100) / 100
  const netIncome = Math.round((totalIncome - totalExpenses) * 100) / 100

  // VAT per company and rate, from issued invoices (drafts and cancelled ones don't count).
  const vatGroups = new Map<string, { gross: number; vat: number }>()
  for (const inv of invoiceRows) {
    if (inv.status === 'cancelled' || inv.status === 'draft') continue
    for (const l of invoiceVatLines(inv)) {
      const key = `${inv.billing_profile_id || 'lessons'}|${l.vat_rate}`
      const g = vatGroups.get(key) || { gross: 0, vat: 0 }
      g.gross += Number(l.amount) || 0
      g.vat += Number(l.vat_amount) || 0
      vatGroups.set(key, g)
    }
  }
  const invoiceVatSum = [...vatGroups.values()].reduce((a, g) => a + g.vat, 0)
  const vatOnIncome =
    invoiceVatSum > 0
      ? Math.round(invoiceVatSum * 100) / 100
      : Math.round(totalIncome * 0.21 * 100) / 100
  // Estimate: all expenses (coach payouts, court rental) belong to the lessons company.
  const inputTax = Math.round(totalExpenses * 0.21 * 100) / 100
  const vatPayable = Math.round((vatOnIncome - inputTax) * 100) / 100
  const vatBreakdown = listBillingProfiles().map((p) => {
    const rates = [...vatGroups.entries()]
      .filter(([k]) => k.split('|')[0] === p.id)
      .map(([k, g]) => ({
        rate: Number(k.split('|')[1]),
        net: Math.round((g.gross - g.vat) * 100) / 100,
        vat: Math.round(g.vat * 100) / 100,
      }))
      .sort((a, b) => b.rate - a.rate)
    const vat = Math.round(rates.reduce((a, r) => a + r.vat, 0) * 100) / 100
    const input = p.id === 'lessons' ? inputTax : 0
    return {
      billing_profile_id: p.id,
      label: p.label,
      company_name: p.company_name,
      vat_number: p.vat_number,
      rates,
      vat_on_income: vat,
      input_tax: input,
      vat_payable: Math.round((vat - input) * 100) / 100,
    }
  })

  // Monthly chart series
  const monthMap = new Map<string, { month: string; income: number; expenses: number }>()
  for (const tx of txRows) {
    const month = String(tx.created_at || '').slice(0, 7)
    if (!month || month.length < 7) continue
    const cur = monthMap.get(month) || { month, income: 0, expenses: 0 }
    if (tx.category === 'refund' || tx.category === 'payout') {
      cur.expenses += Math.abs(Number(tx.amount) || 0)
    } else if (tx.type === 'income' || ['package', 'event', 'invoice'].includes(tx.category)) {
      cur.income += Math.abs(Number(tx.amount) || 0)
    }
    monthMap.set(month, cur)
  }
  for (const p of payoutRows) {
    if (p.status !== 'approved' && p.status !== 'paid') continue
    const month = String(p.requested_at || '').slice(0, 7)
    if (!month || month.length < 7) continue
    const cur = monthMap.get(month) || { month, income: 0, expenses: 0 }
    cur.expenses += Math.abs(Number(p.amount) || 0)
    monthMap.set(month, cur)
  }
  const monthlySeries = Array.from(monthMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-6)
    .map((m) => ({
      month: m.month,
      income: Math.round(m.income * 100) / 100,
      expenses: Math.round(m.expenses * 100) / 100,
    }))

  const usersAll = db.prepare('SELECT is_active, vip_tier FROM users').all() as any[]
  const allInvoices = db.prepare('SELECT status FROM invoices').all() as any[]

  const coachPayouts = payoutRows.map((p) => ({
    id: p.id,
    name: p.coach_name || 'Coach',
    lessons: p.lessons_count,
    rate: p.lessons_count > 0 ? Math.round((p.amount / p.lessons_count) * 100) / 100 : 0,
    total: p.amount,
    status: p.status,
    period: `${p.period_start} - ${p.period_end}`,
  }))

  res.json({
    total_income: totalIncome,
    total_expenses: totalExpenses,
    net_income: netIncome,
    vat_total: vatOnIncome,
    vat_on_income: vatOnIncome,
    input_tax: inputTax,
    vat_payable: vatPayable,
    vat_breakdown: vatBreakdown,
    active_users: usersAll.filter((u) => u.is_active === 1).length,
    vip_members: usersAll.filter((u) => u.vip_tier && u.vip_tier !== 'standard').length,
    invoices_paid: allInvoices.filter((i) => i.status === 'paid').length,
    invoices_pending: allInvoices.filter((i) => i.status === 'sent' || i.status === 'draft').length,
    invoices_overdue: allInvoices.filter((i) => i.status === 'overdue').length,
    income_data: incomeData,
    expense_data: expenseData,
    coach_payouts: coachPayouts,
    monthly_series: monthlySeries,
  })
})

app.get('/api/reports/clubs', requireAuth, requireRole('manager', 'owner'), (_req, res) => {
  const clubs = db.prepare('SELECT * FROM clubs').all() as any[]
  const bookings = db.prepare("SELECT * FROM bookings WHERE status != 'cancelled'").all() as any[]
  const userPkgs = db
    .prepare(
      `SELECT up.*, p.price, p.club_id FROM user_packages up
       LEFT JOIN packages p ON up.package_id = p.id`,
    )
    .all() as any[]
  const events = db.prepare('SELECT * FROM events').all() as any[]
  const assignments = db.prepare('SELECT * FROM user_club_assignments').all() as any[]

  const result: Record<string, any> = {}
  for (const club of clubs) {
    const clubBookings = bookings.filter((b) => b.club_id === club.id)
    let bookingRevenue = 0
    let completedHours = 0
    for (const b of clubBookings) {
      const hours = (Number(b.duration) || 60) / 60
      completedHours += hours
      const startH = parseInt(String(b.start_time || '10').split(':')[0], 10)
      const rate = startH >= 18 ? Number(club.evening_rate) : Number(club.hourly_rate)
      bookingRevenue += rate * hours
    }

    const packageRevenue = userPkgs
      .filter((up) => up.club_id === club.id)
      .reduce((a, up) => a + (Number(up.price) || 0), 0)

    const eventRevenue = events
      .filter((ev) => ev.club_id === club.id)
      .reduce((a, ev) => a + (Number(ev.registered_count) || 0) * (Number(ev.ticket_price) || 0), 0)

    const totalIncome = Math.round((bookingRevenue + packageRevenue + eventRevenue) * 100) / 100
    const courtRental = Math.round(completedHours * (Number(club.hourly_rate) * 0.45) * 100) / 100
    const totalExpenses = Math.round((courtRental + bookingRevenue * 0.35) * 100) / 100
    const vat = Math.round(totalIncome * 0.21 * 100) / 100
    const netProfit = Math.round((totalIncome - totalExpenses) * 100) / 100

    result[club.id] = {
      club_id: club.id,
      total_income: totalIncome,
      total_expenses: totalExpenses,
      court_rental: courtRental,
      vat,
      net_profit: netProfit,
      profitable: netProfit >= 0,
      bookings_count: clubBookings.length,
      players_count: assignments.filter((a) => a.club_id === club.id).length,
    }
  }
  res.json(result)
})

app.get('/api/reports/utilization', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const { from, to } = reportPeriod(String(req.query.range || 'all'))
  const bookings = db.prepare('SELECT * FROM bookings WHERE date >= ? AND date < ?').all(from.slice(0, 10), to.slice(0, 10)) as any[]

  const coaches = db
    .prepare("SELECT id, full_name FROM users WHERE role = 'coach' AND is_active = 1 ORDER BY full_name")
    .all() as { id: string; full_name: string }[]

  const courts = db
    .prepare(
      `SELECT ct.*, cl.name as club_name
       FROM courts ct
       LEFT JOIN clubs cl ON ct.club_id = cl.id
       ORDER BY cl.name, ct.name`,
    )
    .all() as any[]

  const courtIndoorMap = new Map<string, boolean>(courts.map((c) => [c.id, Boolean(c.indoor)]))

  let completedBookings = 0
  let cancelledBookings = 0
  let groupBookings = 0
  let totalHours = 0
  let indoorBookings = 0
  let outdoorBookings = 0
  let presentCount = 0
  let noShowCount = 0
  let rainCancelledCount = 0

  for (const b of bookings) {
    if (b.status === 'cancelled') cancelledBookings++
    else {
      if (b.status === 'completed') completedBookings++
      totalHours += (Number(b.duration) || 60) / 60
      if (b.lesson_type === 'group') groupBookings++
      if (b.court_id && courtIndoorMap.get(b.court_id)) indoorBookings++
      else outdoorBookings++
    }
    if (b.attendance === 'present' || b.attendance === 'late') presentCount++
    else if (b.attendance === 'no_show') noShowCount++
    else if (b.attendance === 'rain_cancelled') rainCancelledCount++
  }

  const attendanceDenom = presentCount + noShowCount
  const attendanceRate =
    attendanceDenom > 0
      ? Math.round((presentCount / attendanceDenom) * 100)
      : bookings.length > 0
        ? Math.round(((bookings.length - cancelledBookings) / bookings.length) * 100)
        : 0

  const coachStats = coaches
    .map((c) => {
      const cb = bookings.filter((b) => b.coach_id === c.id)
      const activeCb = cb.filter((b) => b.status !== 'cancelled')
      const comp = cb.filter((b) => b.status === 'completed').length
      const canc = cb.filter((b) => b.status === 'cancelled').length
      const hrs = Math.round(activeCb.reduce((a, b) => a + (Number(b.duration) || 60) / 60, 0) * 10) / 10
      const compRate = cb.length > 0 ? Math.round((comp / cb.length) * 100) : 0
      return {
        coach_id: c.id,
        coach_name: c.full_name,
        bookings_count: activeCb.length,
        completed_count: comp,
        cancelled_count: canc,
        hours_taught: hrs,
        completion_rate: compRate,
      }
    })
    .sort((a, b) => b.hours_taught - a.hours_taught)

  const courtStats = courts
    .map((ct) => {
      const ctb = bookings.filter((b) => b.court_id === ct.id && b.status !== 'cancelled')
      const hrs = Math.round(ctb.reduce((a, b) => a + (Number(b.duration) || 60) / 60, 0) * 10) / 10
      return {
        court_id: ct.id,
        court_name: ct.name,
        club_name: ct.club_name || 'Club',
        surface: ct.surface,
        indoor: Boolean(ct.indoor),
        status: ct.status,
        bookings_count: ctb.length,
        hours_booked: hrs,
      }
    })
    .sort((a, b) => b.hours_booked - a.hours_booked)

  res.json({
    totals: {
      total_bookings: bookings.length,
      completed_bookings: completedBookings,
      cancelled_bookings: cancelledBookings,
      group_bookings: groupBookings,
      total_hours: Math.round(totalHours * 10) / 10,
      indoor_bookings: indoorBookings,
      outdoor_bookings: outdoorBookings,
      attendance_rate: attendanceRate,
      no_show_count: noShowCount,
      rain_cancelled_count: rainCancelledCount,
    },
    coaches: coachStats,
    courts: courtStats,
  })
})

app.get('/api/events/:id/matches', requireAuth, (req, res) => {
  const matches = db
    .prepare('SELECT * FROM tournament_matches WHERE event_id = ? ORDER BY round ASC, match_number ASC')
    .all(req.params.id)
  res.json(matches)
})

app.post(
  '/api/events/:id/bracket/generate',
  requireAuth,
  requireRole('manager', 'owner'),
  (req, res) => {
    const eventId = String(req.params.id)
    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as any
    if (!event) return res.status(404).json({ error: 'Event not found' })

    let players = db
      .prepare(
        `SELECT u.id, u.full_name FROM event_registrations er
         INNER JOIN users u ON er.user_id = u.id
         WHERE er.event_id = ? ORDER BY er.registered_at ASC`,
      )
      .all(eventId) as { id: string; full_name: string }[]

    if (players.length < 2) {
      const trainees = db
        .prepare("SELECT id, full_name FROM users WHERE role = 'trainee' AND is_active = 1 ORDER BY full_name LIMIT 8")
        .all() as { id: string; full_name: string }[]
      const existingIds = new Set(players.map((p) => p.id))
      for (const tr of trainees) {
        if (!existingIds.has(tr.id)) players.push(tr)
        if (players.length >= 4) break
      }
    }

    const bracketSize = players.length > 4 ? 8 : 4
    const participants = players.slice(0, bracketSize)
    const totalRounds = Math.log2(bracketSize)

    const result = db.transaction(() => {
      db.prepare('DELETE FROM tournament_matches WHERE event_id = ?').run(eventId)

      const ins = db.prepare(
        `INSERT INTO tournament_matches (id, event_id, round, match_number, player1_id, player2_id, player1_name, player2_name, winner_id, winner_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )

      const matchIdsByRoundMatch: Record<string, string> = {}
      for (let r = 1; r <= totalRounds; r++) {
        const matchesInRound = bracketSize / Math.pow(2, r)
        for (let m = 1; m <= matchesInRound; m++) {
          const mid = crypto.randomUUID()
          matchIdsByRoundMatch[`${r}-${m}`] = mid
          if (r === 1) {
            const p1 = participants[(m - 1) * 2] || null
            const p2 = participants[(m - 1) * 2 + 1] || null
            const p1Name = p1 ? p1.full_name : 'BYE'
            const p2Name = p2 ? p2.full_name : 'BYE'
            const autoWinP1 = p1 && !p2
            ins.run(
              mid,
              eventId,
              1,
              m,
              p1?.id || null,
              p2?.id || null,
              p1Name,
              p2Name,
              autoWinP1 ? p1.id : null,
              autoWinP1 ? p1.full_name : null,
            )
          } else {
            ins.run(mid, eventId, r, m, null, null, null, null, null, null)
          }
        }
      }

      // Advance Round 1 BYE winners into Round 2
      if (totalRounds >= 2) {
        const r1Matches = db
          .prepare('SELECT * FROM tournament_matches WHERE event_id = ? AND round = 1 ORDER BY match_number')
          .all(eventId) as any[]
        for (const r1m of r1Matches) {
          if (r1m.winner_id) {
            const nextMatchNum = Math.ceil(r1m.match_number / 2)
            const nextId = matchIdsByRoundMatch[`2-${nextMatchNum}`]
            if (nextId) {
              const colPrefix = r1m.match_number % 2 === 1 ? 'player1' : 'player2'
              db.prepare(
                `UPDATE tournament_matches SET ${colPrefix}_id = ?, ${colPrefix}_name = ? WHERE id = ?`,
              ).run(r1m.winner_id, r1m.winner_name, nextId)
            }
          }
        }
      }

      db.prepare("UPDATE events SET status = 'in_progress' WHERE id = ?").run(eventId)
      const matches = db
        .prepare('SELECT * FROM tournament_matches WHERE event_id = ? ORDER BY round ASC, match_number ASC')
        .all(eventId)
      const updatedEvent = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as any
      return {
        matches,
        event: {
          ...parseJsonCols(updatedEvent, 'divisions'),
          junior_only: Boolean(updatedEvent.junior_only),
          vip_only: Boolean(updatedEvent.vip_only),
        },
      }
    })()

    res.json(result)
  },
)

app.put(
  '/api/events/:id/matches/:matchId',
  requireAuth,
  requireRole('manager', 'owner'),
  (req, res) => {
    const eventId = String(req.params.id)
    const matchId = String(req.params.matchId)
    const s1 = Number(req.body?.player1_score)
    const s2 = Number(req.body?.player2_score)
    if (!Number.isInteger(s1) || !Number.isInteger(s2) || s1 < 0 || s2 < 0 || s1 === s2) {
      return res.status(400).json({ error: 'Valid, non-tied integer scores required' })
    }

    const match = db
      .prepare('SELECT * FROM tournament_matches WHERE id = ? AND event_id = ?')
      .get(matchId, eventId) as any
    if (!match) return res.status(404).json({ error: 'Match not found' })
    if (!match.player1_name || !match.player2_name || match.player2_name === 'BYE') {
      return res.status(400).json({ error: 'Both players must be assigned before scoring' })
    }

    const p1Won = s1 > s2
    const winnerId = p1Won ? match.player1_id : match.player2_id
    const winnerName = p1Won ? match.player1_name : match.player2_name
    const alreadyScored = match.winner_id !== null

    const result = db.transaction(() => {
      db.prepare(
        `UPDATE tournament_matches
         SET player1_score = ?, player2_score = ?, winner_id = ?, winner_name = ?
         WHERE id = ?`,
      ).run(s1, s2, winnerId, winnerName, matchId)

      const nextRound = match.round + 1
      const nextMatchNum = Math.ceil(match.match_number / 2)
      const nextMatch = db
        .prepare(
          'SELECT * FROM tournament_matches WHERE event_id = ? AND round = ? AND match_number = ?',
        )
        .get(eventId, nextRound, nextMatchNum) as any

      if (nextMatch) {
        const colPrefix = match.match_number % 2 === 1 ? 'player1' : 'player2'
        db.prepare(
          `UPDATE tournament_matches SET ${colPrefix}_id = ?, ${colPrefix}_name = ? WHERE id = ?`,
        ).run(winnerId, winnerName, nextMatch.id)
      } else {
        db.prepare("UPDATE events SET status = 'completed' WHERE id = ?").run(eventId)
      }

      const ratingUpdates: {
        user_id: string
        full_name: string
        old_cic: number
        new_cic: number
        delta: number
      }[] = []

      if (!alreadyScored && match.player1_id && match.player2_id) {
        const eventRow = db.prepare('SELECT title FROM events WHERE id = ?').get(eventId) as
          | { title: string }
          | undefined
        const eventTitle = eventRow?.title || 'Toernooi'
        const u1 = db
          .prepare('SELECT id, full_name, knltb_rating, cic_rating FROM users WHERE id = ?')
          .get(match.player1_id) as any
        const u2 = db
          .prepare('SELECT id, full_name, knltb_rating, cic_rating FROM users WHERE id = ?')
          .get(match.player2_id) as any

        if (u1 && u2) {
          const winner = p1Won ? u1 : u2
          const loser = p1Won ? u2 : u1
          const winnerCic = Number(winner.cic_rating ?? 5.0)
          const loserCic = Number(loser.cic_rating ?? 5.0)
          const expectedWinner = 1 / (1 + Math.pow(10, (loserCic - winnerCic) / 2))
          const delta = Math.round(Math.max(0.05, 0.4 * (1 - expectedWinner)) * 100) / 100
          const newWinnerCic = Math.round(Math.min(10, Math.max(1, winnerCic + delta)) * 100) / 100
          const newLoserCic = Math.round(Math.min(10, Math.max(1, loserCic - delta)) * 100) / 100
          const now = new Date().toISOString()

          const updUser = db.prepare('UPDATE users SET cic_rating = ? WHERE id = ?')
          updUser.run(newWinnerCic, winner.id)
          updUser.run(newLoserCic, loser.id)

          const insHistory = db.prepare(
            `INSERT INTO rating_history (id, user_id, knltb_rating, cic_rating, notes, recorded_by, recorded_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          insHistory.run(
            crypto.randomUUID(),
            winner.id,
            winner.knltb_rating ?? null,
            newWinnerCic,
            `Toernooi (${eventTitle}): gewonnen (${s1}-${s2}) vs ${loser.full_name} (+${delta.toFixed(2)} CIC)`,
            req.user!.id,
            now,
          )
          insHistory.run(
            crypto.randomUUID(),
            loser.id,
            loser.knltb_rating ?? null,
            newLoserCic,
            `Toernooi (${eventTitle}): verloren (${s1}-${s2}) vs ${winner.full_name} (-${delta.toFixed(2)} CIC)`,
            req.user!.id,
            now,
          )

          createNotification(
            winner.id,
            'CIC Rating bijgewerkt',
            `Je CIC rating steeg naar ${newWinnerCic.toFixed(2)} (+${delta.toFixed(2)}) na winst in ${eventTitle}.`,
            'info',
            '/',
          )
          createNotification(
            loser.id,
            'CIC Rating bijgewerkt',
            `Je CIC rating is bijgewerkt naar ${newLoserCic.toFixed(2)} (-${delta.toFixed(2)}) na ${eventTitle}.`,
            'info',
            '/',
          )

          ratingUpdates.push(
            {
              user_id: winner.id,
              full_name: winner.full_name,
              old_cic: winnerCic,
              new_cic: newWinnerCic,
              delta,
            },
            {
              user_id: loser.id,
              full_name: loser.full_name,
              old_cic: loserCic,
              new_cic: newLoserCic,
              delta: -delta,
            },
          )
        }
      }

      const matches = db
        .prepare('SELECT * FROM tournament_matches WHERE event_id = ? ORDER BY round ASC, match_number ASC')
        .all(eventId)
      const updatedEvent = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as any
      return {
        match: db.prepare('SELECT * FROM tournament_matches WHERE id = ?').get(matchId),
        matches,
        event: {
          ...parseJsonCols(updatedEvent, 'divisions'),
          junior_only: Boolean(updatedEvent.junior_only),
          vip_only: Boolean(updatedEvent.vip_only),
        },
        rating_updates: ratingUpdates,
      }
    })()

    res.json(result)
    if (result.rating_updates && result.rating_updates.length > 0) {
      pushRealtimeEvent(
        result.rating_updates.map((u) => u.user_id),
        'rating_updated',
        { event_id: eventId },
      )
      recordAudit(
        req.user,
        'tournament_rating_update',
        'event',
        eventId,
        result.rating_updates
          .map((u) => `${u.full_name}: ${u.old_cic} → ${u.new_cic}`)
          .join(' | '),
      )
    }
  },
)

// ─── SETTINGS ────────────────────────────────────────────────────────────────

app.get('/api/settings/:userId', requireAuth, (req, res) => {
  const userId = String(req.params.userId)
  if (userId !== req.user!.id && !isManagerRole(req.user!.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  const rows = db.prepare('SELECT key, value FROM settings WHERE user_id = ?').all(userId) as any[]
  const result: Record<string, string> = {}
  for (const r of rows) result[r.key] = r.value
  res.json(result)
})

app.put('/api/settings/:userId', requireAuth, (req, res) => {
  const userId = String(req.params.userId)
  if (userId !== req.user!.id && !isManagerRole(req.user!.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  const settings = req.body
  const upsert = db.prepare(
    `INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
  )
  db.transaction(() => {
    for (const [key, value] of Object.entries(settings)) {
      upsert.run(userId, key, typeof value === 'string' ? value : JSON.stringify(value))
    }
  })()
  res.json({ success: true })
})

// ─── NOTIFICATIONS ───────────────────────────────────────────────────────────

app.get('/api/notifications', requireAuth, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.user!.id) as any[]
  res.json(rows.map((n) => ({ ...n, read: Boolean(n.read) })))
})

app.put('/api/notifications/read-all', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user!.id)
  res.json({ success: true })
})

app.put('/api/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(
    req.params.id,
    req.user!.id,
  )
  res.json({ success: true })
})

// ─── PURCHASED PACKAGES / REGISTERED EVENTS (Sets) ──────────────────────────

app.get('/api/purchased-packages/:userId', requireAuth, (req, res) => {
  const userId = String(req.params.userId)
  if (userId !== req.user!.id && !isManagerRole(req.user!.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  const rows = db
    .prepare('SELECT package_id FROM purchased_packages WHERE user_id = ?')
    .all(userId) as any[]
  res.json(rows.map((r) => r.package_id))
})

app.get('/api/registered-events/:userId', requireAuth, (req, res) => {
  const userId = String(req.params.userId)
  if (userId !== req.user!.id && !isManagerRole(req.user!.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  const rows = db
    .prepare('SELECT event_id FROM event_registrations WHERE user_id = ?')
    .all(userId) as any[]
  if (rows.length > 0) {
    return res.json(rows.map((r) => r.event_id))
  }
  const legacy = db
    .prepare('SELECT event_id FROM registered_events WHERE user_id = ?')
    .all(userId) as any[]
  res.json(legacy.map((r) => r.event_id))
})

// ─── GENERIC STORE (allowlisted keys only) ───────────────────────────────────

const ALLOWED_STORE_KEYS = new Set(['chat_groups', 'beta_feedback', 'checkins'])

app.get('/api/store/:key', requireAuth, (req, res) => {
  const key = String(req.params.key)
  if (!ALLOWED_STORE_KEYS.has(key)) {
    return res.status(403).json({ error: 'Store key not allowed' })
  }
  const rows = db
    .prepare('SELECT value FROM settings WHERE user_id = ? AND key = ?')
    .all('_global', key) as any[]
  if (rows.length > 0) {
    try {
      res.json(JSON.parse(rows[0].value))
    } catch {
      res.json(rows[0].value)
    }
  } else {
    res.json(null)
  }
})

app.put('/api/store/:key', requireAuth, (req, res) => {
  const key = String(req.params.key)
  if (!ALLOWED_STORE_KEYS.has(key)) {
    return res.status(403).json({ error: 'Store key not allowed' })
  }
  const value = JSON.stringify(req.body.value ?? req.body)
  db.prepare(
    `INSERT INTO settings (user_id, key, value) VALUES ('_global', ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
  ).run(key, value)
  res.json({ success: true })
})

// ─── PLAYER RATING HISTORY & PAYMENTS CONFIG ─────────────────────────────────

app.get('/api/players/:id/ratings', requireAuth, (req, res) => {
  const playerId = String(req.params.id)
  if (!isStaffRole(req.user!.role) && !getManagedUserIds(req.user!.id).includes(playerId)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  const rows = db
    .prepare('SELECT * FROM rating_history WHERE user_id = ? ORDER BY recorded_at ASC')
    .all(playerId)
  res.json(rows)
})

app.post(
  '/api/players/:id/ratings',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    const playerId = String(req.params.id)
    const target = db.prepare('SELECT id, knltb_rating, cic_rating FROM users WHERE id = ?').get(playerId) as any
    if (!target) return res.status(404).json({ error: 'Player not found' })

    const knltb =
      req.body?.knltb_rating !== undefined && req.body?.knltb_rating !== ''
        ? Number(req.body.knltb_rating)
        : target.knltb_rating
    const cic =
      req.body?.cic_rating !== undefined && req.body?.cic_rating !== ''
        ? Number(req.body.cic_rating)
        : target.cic_rating
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : null

    const id = crypto.randomUUID()
    const now = new Date().toISOString()

    db.transaction(() => {
      db.prepare(
        `INSERT INTO rating_history (id, user_id, knltb_rating, cic_rating, notes, recorded_by, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, playerId, knltb ?? null, cic ?? null, notes, req.user!.id, now)

      db.prepare('UPDATE users SET knltb_rating = ?, cic_rating = ? WHERE id = ?').run(
        knltb ?? null,
        cic ?? null,
        playerId,
      )

      createNotification(
        playerId,
        'Rating bijgewerkt',
        `Je ratings zijn bijgewerkt (KNLTB: ${knltb ?? '-'} / CIC: ${cic ?? '-'}).`,
        'info',
        '/',
      )
    })()

    recordAudit(
      req.user,
      'rating_updated',
      'user',
      playerId,
      `KNLTB: ${knltb ?? '-'}, CIC: ${cic ?? '-'}${notes ? ` (${notes})` : ''}`,
    )
    pushRealtimeEvent([playerId], 'rating_updated', { user_id: playerId })

    res.status(201).json(db.prepare('SELECT * FROM rating_history WHERE id = ?').get(id))
  },
)

// ─── PLAYER DEVELOPMENT GOALS ────────────────────────────────────────────────

const ALLOWED_GOAL_CATEGORIES = new Set(['technique', 'tactics', 'fitness', 'mental', 'matchplay'])

app.get('/api/players/:id/goals', requireAuth, (req, res) => {
  const playerId = String(req.params.id)
  if (!isStaffRole(req.user!.role) && !getManagedUserIds(req.user!.id).includes(playerId)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  const rows = db
    .prepare(
      `SELECT * FROM player_goals WHERE user_id = ?
       ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, datetime(updated_at) DESC`,
    )
    .all(playerId)
  res.json(rows)
})

app.post(
  '/api/players/:id/goals',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    const playerId = String(req.params.id)
    const target = db.prepare('SELECT id FROM users WHERE id = ?').get(playerId)
    if (!target) return res.status(404).json({ error: 'Player not found' })

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : ''
    if (!title) return res.status(400).json({ error: 'Goal title is required' })

    const rawCat = String(req.body?.category || 'technique')
    const category = ALLOWED_GOAL_CATEGORIES.has(rawCat) ? rawCat : 'technique'
    const progress = Math.max(0, Math.min(100, Math.round(Number(req.body?.progress) || 0)))
    const status = progress >= 100 ? 'completed' : 'active'
    const targetDate = typeof req.body?.target_date === 'string' && req.body.target_date ? req.body.target_date : null
    const notes = typeof req.body?.notes === 'string' && req.body.notes.trim() ? req.body.notes.trim() : null
    const id = crypto.randomUUID()
    const now = new Date().toISOString()

    db.transaction(() => {
      db.prepare(
        `INSERT INTO player_goals (id, user_id, coach_id, title, category, target_date, progress, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, playerId, req.user!.id, title, category, targetDate, progress, status, notes, now, now)

      createNotification(
        playerId,
        'Nieuw trainingsdoel',
        `Je coach heeft een nieuw trainingsdoel toegevoegd: "${title}".`,
        'info',
        '/',
      )
      recordAudit(req.user, 'goal_created', 'player_goal', id, `${playerId}: ${title}`)
    })()

    pushRealtimeEvent([playerId], 'goal_updated', { user_id: playerId, goal_id: id })
    res.status(201).json(db.prepare('SELECT * FROM player_goals WHERE id = ?').get(id))
  },
)

app.put('/api/players/:id/goals/:goalId', requireAuth, (req, res) => {
  const playerId = String(req.params.id)
  const goalId = String(req.params.goalId)
  const staff = isStaffRole(req.user!.role)
  if (!staff && req.user!.id !== playerId) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }

  const existing = db
    .prepare('SELECT * FROM player_goals WHERE id = ? AND user_id = ?')
    .get(goalId, playerId) as any
  if (!existing) return res.status(404).json({ error: 'Goal not found' })

  const nextTitle = staff && typeof req.body?.title === 'string' && req.body.title.trim()
    ? req.body.title.trim()
    : existing.title
  const rawCat = staff && req.body?.category ? String(req.body.category) : existing.category
  const nextCategory = ALLOWED_GOAL_CATEGORIES.has(rawCat) ? rawCat : existing.category
  const nextTargetDate = staff && req.body?.target_date !== undefined
    ? (req.body.target_date || null)
    : existing.target_date
  const nextNotes = staff && req.body?.notes !== undefined
    ? (typeof req.body.notes === 'string' ? req.body.notes.trim() || null : null)
    : existing.notes

  let nextProgress =
    req.body?.progress !== undefined
      ? Math.max(0, Math.min(100, Math.round(Number(req.body.progress) || 0)))
      : Number(existing.progress)
  let nextStatus =
    req.body?.status === 'completed' || req.body?.status === 'active'
      ? String(req.body.status)
      : existing.status

  if (nextStatus === 'completed') nextProgress = 100
  if (nextProgress >= 100) nextStatus = 'completed'

  const now = new Date().toISOString()

  db.transaction(() => {
    db.prepare(
      `UPDATE player_goals
       SET title = ?, category = ?, target_date = ?, progress = ?, status = ?, notes = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).run(nextTitle, nextCategory, nextTargetDate, nextProgress, nextStatus, nextNotes, now, goalId, playerId)

    if (existing.status !== 'completed' && nextStatus === 'completed') {
      createNotification(
        playerId,
        'Trainingsdoel behaald!',
        `Gefeliciteerd! Je doel "${nextTitle}" staat op 100%.`,
        'info',
        '/',
      )
    }
  })()

  pushRealtimeEvent([playerId], 'goal_updated', { user_id: playerId, goal_id: goalId })
  res.json(db.prepare('SELECT * FROM player_goals WHERE id = ?').get(goalId))
})

app.delete(
  '/api/players/:id/goals/:goalId',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    const playerId = String(req.params.id)
    const goalId = String(req.params.goalId)
    db.prepare('DELETE FROM player_goals WHERE id = ? AND user_id = ?').run(goalId, playerId)
    pushRealtimeEvent([playerId], 'goal_updated', { user_id: playerId, goal_id: goalId })
    res.json({ success: true })
  },
)

// ─── CLUB LADDER & SPARRING CHALLENGES ───────────────────────────────────────

function applyEloCicUpdate(
  winnerId: string,
  loserId: string,
  scoreLabel: string,
  contextLabel: string,
  actorId: string,
) {
  const winner = db
    .prepare('SELECT id, full_name, knltb_rating, cic_rating FROM users WHERE id = ?')
    .get(winnerId) as any
  const loser = db
    .prepare('SELECT id, full_name, knltb_rating, cic_rating FROM users WHERE id = ?')
    .get(loserId) as any

  if (!winner || !loser) {
    return {
      delta: 0,
      winnerNewCic: winner?.cic_rating ?? 5,
      loserNewCic: loser?.cic_rating ?? 5,
      updates: [] as {
        user_id: string
        full_name: string
        old_cic: number
        new_cic: number
        delta: number
      }[],
    }
  }

  const winnerCic = Number(winner.cic_rating ?? 5.0)
  const loserCic = Number(loser.cic_rating ?? 5.0)
  const expectedWinner = 1 / (1 + Math.pow(10, (loserCic - winnerCic) / 2))
  const delta = Math.round(Math.max(0.05, 0.4 * (1 - expectedWinner)) * 100) / 100
  const winnerNewCic = Math.round(Math.min(10, Math.max(1, winnerCic + delta)) * 100) / 100
  const loserNewCic = Math.round(Math.min(10, Math.max(1, loserCic - delta)) * 100) / 100
  const now = new Date().toISOString()

  const updUser = db.prepare('UPDATE users SET cic_rating = ? WHERE id = ?')
  updUser.run(winnerNewCic, winner.id)
  updUser.run(loserNewCic, loser.id)

  const insHist = db.prepare(
    `INSERT INTO rating_history (id, user_id, knltb_rating, cic_rating, notes, recorded_by, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
  insHist.run(
    crypto.randomUUID(),
    winner.id,
    winner.knltb_rating ?? null,
    winnerNewCic,
    `${contextLabel}: gewonnen (${scoreLabel}) vs ${loser.full_name} (+${delta.toFixed(2)} CIC)`,
    actorId,
    now,
  )
  insHist.run(
    crypto.randomUUID(),
    loser.id,
    loser.knltb_rating ?? null,
    loserNewCic,
    `${contextLabel}: verloren (${scoreLabel}) vs ${winner.full_name} (-${delta.toFixed(2)} CIC)`,
    actorId,
    now,
  )

  createNotification(
    winner.id,
    'CIC Rating bijgewerkt',
    `Je CIC rating steeg naar ${winnerNewCic.toFixed(2)} (+${delta.toFixed(2)}) na winst vs ${loser.full_name}.`,
    'info',
    '/',
  )
  createNotification(
    loser.id,
    'CIC Rating bijgewerkt',
    `Je CIC rating is bijgewerkt naar ${loserNewCic.toFixed(2)} (-${delta.toFixed(2)}) na wedstrijd vs ${winner.full_name}.`,
    'info',
    '/',
  )

  return {
    delta,
    winnerNewCic,
    loserNewCic,
    updates: [
      {
        user_id: winner.id,
        full_name: winner.full_name,
        old_cic: winnerCic,
        new_cic: winnerNewCic,
        delta,
      },
      {
        user_id: loser.id,
        full_name: loser.full_name,
        old_cic: loserCic,
        new_cic: loserNewCic,
        delta: -delta,
      },
    ],
  }
}

function getJoinedLadderMatch(matchId: string) {
  return db
    .prepare(
      `SELECT lm.*,
              c.full_name as challenger_name, c.vip_tier as challenger_vip,
              o.full_name as opponent_name, o.vip_tier as opponent_vip,
              cl.name as club_name
       FROM ladder_matches lm
       LEFT JOIN users c ON lm.challenger_id = c.id
       LEFT JOIN users o ON lm.opponent_id = o.id
       LEFT JOIN clubs cl ON lm.club_id = cl.id
       WHERE lm.id = ?`,
    )
    .get(matchId) as any
}

app.get('/api/ladder', requireAuth, (_req, res) => {
  const trainees = db
    .prepare(
      `SELECT id, full_name, vip_tier, knltb_rating, cic_rating
       FROM users WHERE role = 'trainee' AND is_active = 1`,
    )
    .all() as {
    id: string
    full_name: string
    vip_tier: string
    knltb_rating: number | null
    cic_rating: number | null
  }[]

  const confirmedLadder = db
    .prepare("SELECT challenger_id, opponent_id, winner_id FROM ladder_matches WHERE status = 'confirmed'")
    .all() as { challenger_id: string; opponent_id: string; winner_id: string | null }[]

  const tournamentScored = db
    .prepare(
      `SELECT player1_id, player2_id, winner_id FROM tournament_matches
       WHERE winner_id IS NOT NULL AND player1_id IS NOT NULL AND player2_id IS NOT NULL`,
    )
    .all() as { player1_id: string; player2_id: string; winner_id: string }[]

  const recordMap = new Map<string, { wins: number; losses: number }>()
  const ensureRec = (uid: string) => {
    let r = recordMap.get(uid)
    if (!r) {
      r = { wins: 0, losses: 0 }
      recordMap.set(uid, r)
    }
    return r
  }

  for (const m of confirmedLadder) {
    if (!m.winner_id) continue
    const loserId = m.winner_id === m.challenger_id ? m.opponent_id : m.challenger_id
    ensureRec(m.winner_id).wins++
    ensureRec(loserId).losses++
  }
  for (const tm of tournamentScored) {
    const loserId = tm.winner_id === tm.player1_id ? tm.player2_id : tm.player1_id
    ensureRec(tm.winner_id).wins++
    ensureRec(loserId).losses++
  }

  const players = trainees
    .map((u) => {
      const rec = recordMap.get(u.id) || { wins: 0, losses: 0 }
      const total = rec.wins + rec.losses
      return {
        id: u.id,
        full_name: u.full_name,
        vip_tier: u.vip_tier,
        knltb_rating: u.knltb_rating,
        cic_rating: u.cic_rating ?? 5.0,
        wins: rec.wins,
        losses: rec.losses,
        matches_played: total,
        win_rate: total > 0 ? Math.round((rec.wins / total) * 100) : 0,
      }
    })
    .sort((a, b) => {
      const cicDiff = (b.cic_rating ?? 5) - (a.cic_rating ?? 5)
      if (Math.abs(cicDiff) > 0.001) return cicDiff
      return (a.knltb_rating ?? 9) - (b.knltb_rating ?? 9)
    })
    .map((p, idx) => ({ ...p, rank: idx + 1 }))

  const matches = db
    .prepare(
      `SELECT lm.*,
              c.full_name as challenger_name, c.vip_tier as challenger_vip,
              o.full_name as opponent_name, o.vip_tier as opponent_vip,
              cl.name as club_name
       FROM ladder_matches lm
       LEFT JOIN users c ON lm.challenger_id = c.id
       LEFT JOIN users o ON lm.opponent_id = o.id
       LEFT JOIN clubs cl ON lm.club_id = cl.id
       ORDER BY CASE lm.status WHEN 'awaiting_confirmation' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, datetime(lm.created_at) DESC`,
    )
    .all()

  res.json({ players, matches })
})

app.post('/api/ladder/challenges', requireAuth, (req, res) => {
  const challengerId =
    isStaffRole(req.user!.role) && req.body?.challenger_id
      ? String(req.body.challenger_id)
      : req.user!.id
  const opponentId = String(req.body?.opponent_id || '')
  const clubId = req.body?.club_id ? String(req.body.club_id) : null
  const proposedDate = req.body?.proposed_date ? String(req.body.proposed_date) : null
  const notes = typeof req.body?.notes === 'string' && req.body.notes.trim() ? req.body.notes.trim() : null

  if (!opponentId || challengerId === opponentId) {
    return res.status(400).json({ error: 'Select a valid opponent different from challenger' })
  }
  const opp = db.prepare('SELECT id, full_name FROM users WHERE id = ?').get(opponentId) as
    | { id: string; full_name: string }
    | undefined
  const chal = db.prepare('SELECT id, full_name FROM users WHERE id = ?').get(challengerId) as
    | { id: string; full_name: string }
    | undefined
  if (!opp || !chal) return res.status(404).json({ error: 'Player not found' })

  const id = crypto.randomUUID()
  db.transaction(() => {
    db.prepare(
      `INSERT INTO ladder_matches (id, challenger_id, opponent_id, club_id, proposed_date, status, notes)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(id, challengerId, opponentId, clubId, proposedDate, notes)

    createNotification(
      opponentId,
      'Nieuwe ladder-uitdaging!',
      `${chal.full_name} heeft je uitgedaagd voor een ladderwedstrijd${proposedDate ? ` op ${proposedDate}` : ''}.`,
      'event',
      '/ladder',
    )
  })()

  pushRealtimeEvent('all', 'ladder_updated', { match_id: id })
  res.status(201).json(getJoinedLadderMatch(id))
})

app.post('/api/ladder/matches/:id/score', requireAuth, (req, res) => {
  const matchId = String(req.params.id)
  const s1 = Number(req.body?.challenger_score)
  const s2 = Number(req.body?.opponent_score)
  if (!Number.isInteger(s1) || !Number.isInteger(s2) || s1 < 0 || s2 < 0 || s1 === s2) {
    return res.status(400).json({ error: 'Valid, non-tied integer scores required' })
  }

  const match = db.prepare('SELECT * FROM ladder_matches WHERE id = ?').get(matchId) as any
  if (!match) return res.status(404).json({ error: 'Match not found' })

  const staff = isStaffRole(req.user!.role)
  const isParticipant = req.user!.id === match.challenger_id || req.user!.id === match.opponent_id
  if (!staff && !isParticipant) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  if (match.status === 'confirmed' || match.status === 'declined') {
    return res.status(400).json({ error: `Match is already ${match.status}` })
  }

  const winnerId = s1 > s2 ? match.challenger_id : match.opponent_id
  const loserId = s1 > s2 ? match.opponent_id : match.challenger_id

  const txOut = db.transaction(() => {
    if (staff) {
      const now = new Date().toISOString()
      const elo = applyEloCicUpdate(
        winnerId,
        loserId,
        `${s1}-${s2}`,
        'Club Ladder',
        req.user!.id,
      )
      db.prepare(
        `UPDATE ladder_matches
         SET challenger_score = ?, opponent_score = ?, winner_id = ?, elo_delta = ?,
             status = 'confirmed', score_submitted_by = ?, completed_at = ?
         WHERE id = ?`,
      ).run(s1, s2, winnerId, elo.delta, req.user!.id, now, matchId)
      recordAudit(
        req.user,
        'ladder_match_confirmed',
        'ladder_match',
        matchId,
        `${s1}-${s2} (±${elo.delta.toFixed(2)} CIC)`,
      )
      return { rating_updates: elo.updates, notifyUsers: [match.challenger_id, match.opponent_id] }
    }

    const otherId =
      req.user!.id === match.challenger_id ? match.opponent_id : match.challenger_id
    db.prepare(
      `UPDATE ladder_matches
       SET challenger_score = ?, opponent_score = ?, winner_id = ?,
           status = 'awaiting_confirmation', score_submitted_by = ?
       WHERE id = ?`,
    ).run(s1, s2, winnerId, req.user!.id, matchId)
    createNotification(
      otherId,
      'Bevestig ladder-uitslag',
      `${req.user!.full_name} heeft de uitslag (${s1}-${s2}) ingevoerd. Bevestig om CIC ratings bij te werken.`,
      'event',
      '/ladder',
    )
    return { rating_updates: [], notifyUsers: [] as string[] }
  })()

  pushRealtimeEvent('all', 'ladder_updated', { match_id: matchId })
  if (txOut.rating_updates.length > 0) {
    pushRealtimeEvent(txOut.notifyUsers, 'rating_updated', { match_id: matchId })
  }

  res.json({
    match: getJoinedLadderMatch(matchId),
    rating_updates: txOut.rating_updates,
  })
})

app.post('/api/ladder/matches/:id/confirm', requireAuth, (req, res) => {
  const matchId = String(req.params.id)
  const match = db.prepare('SELECT * FROM ladder_matches WHERE id = ?').get(matchId) as any
  if (!match) return res.status(404).json({ error: 'Match not found' })
  if (match.status !== 'awaiting_confirmation' || !match.winner_id) {
    return res.status(400).json({ error: 'Match is not awaiting score confirmation' })
  }

  const staff = isStaffRole(req.user!.role)
  const isOpposingParticipant =
    (req.user!.id === match.challenger_id || req.user!.id === match.opponent_id) &&
    req.user!.id !== match.score_submitted_by
  if (!staff && !isOpposingParticipant) {
    return res.status(403).json({ error: 'Only the opposing player or staff can confirm this score' })
  }

  const loserId =
    match.winner_id === match.challenger_id ? match.opponent_id : match.challenger_id
  const scoreLabel = `${match.challenger_score}-${match.opponent_score}`

  const elo = db.transaction(() => {
    const out = applyEloCicUpdate(
      match.winner_id,
      loserId,
      scoreLabel,
      'Club Ladder',
      req.user!.id,
    )
    const now = new Date().toISOString()
    db.prepare(
      `UPDATE ladder_matches SET status = 'confirmed', elo_delta = ?, completed_at = ? WHERE id = ?`,
    ).run(out.delta, now, matchId)
    recordAudit(
      req.user,
      'ladder_match_confirmed',
      'ladder_match',
      matchId,
      `${scoreLabel} (±${out.delta.toFixed(2)} CIC)`,
    )
    return out
  })()

  pushRealtimeEvent('all', 'ladder_updated', { match_id: matchId })
  pushRealtimeEvent([match.challenger_id, match.opponent_id], 'rating_updated', {
    match_id: matchId,
  })

  res.json({
    match: getJoinedLadderMatch(matchId),
    rating_updates: elo.updates,
  })
})

app.post('/api/ladder/matches/:id/decline', requireAuth, (req, res) => {
  const matchId = String(req.params.id)
  const match = db.prepare('SELECT * FROM ladder_matches WHERE id = ?').get(matchId) as any
  if (!match) return res.status(404).json({ error: 'Match not found' })

  const staff = isStaffRole(req.user!.role)
  const isParticipant = req.user!.id === match.challenger_id || req.user!.id === match.opponent_id
  if (!staff && !isParticipant) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  if (match.status === 'confirmed' || match.status === 'declined') {
    return res.status(400).json({ error: `Cannot modify match in status ${match.status}` })
  }

  const otherId = req.user!.id === match.challenger_id ? match.opponent_id : match.challenger_id
  db.transaction(() => {
    if (match.status === 'awaiting_confirmation') {
      db.prepare(
        `UPDATE ladder_matches
         SET status = 'pending', challenger_score = NULL, opponent_score = NULL, winner_id = NULL, score_submitted_by = NULL
         WHERE id = ?`,
      ).run(matchId)
      if (match.score_submitted_by) {
        createNotification(
          match.score_submitted_by,
          'Uitslag betwist',
          `${req.user!.full_name} heeft de ingevoerde ladder-uitslag betwist. Voer samen de juiste stand opnieuw in.`,
          'warning',
          '/ladder',
        )
      }
    } else {
      db.prepare("UPDATE ladder_matches SET status = 'declined' WHERE id = ?").run(matchId)
      createNotification(
        otherId,
        'Uitdaging geannuleerd',
        `${req.user!.full_name} heeft de ladder-uitdaging geannuleerd of geweigerd.`,
        'info',
        '/ladder',
      )
    }
  })()

  pushRealtimeEvent('all', 'ladder_updated', { match_id: matchId })
  res.json(getJoinedLadderMatch(matchId))
})

// ─── DRILL TEMPLATE LIBRARY ──────────────────────────────────────────────────

app.get('/api/drills', requireAuth, (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM drill_templates ORDER BY category ASC, title ASC')
    .all()
  res.json(rows)
})

app.post('/api/drills', requireAuth, requireRole('coach', 'manager', 'owner'), (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : ''
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : ''
  if (!title || !description) {
    return res.status(400).json({ error: 'Title and description are required' })
  }
  const category = ['technique', 'tactics', 'fitness', 'mental', 'matchplay'].includes(
    String(req.body?.category || ''),
  )
    ? String(req.body.category)
    : 'technique'
  const durationMinutes = Math.max(5, Math.min(180, Number(req.body?.duration_minutes) || 20))
  const level = typeof req.body?.level === 'string' && req.body.level ? req.body.level : 'all'
  const id = crypto.randomUUID()

  db.prepare(
    `INSERT INTO drill_templates (id, title, category, duration_minutes, level, description, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, title, category, durationMinutes, level, description, req.user!.id)

  res.status(201).json(db.prepare('SELECT * FROM drill_templates WHERE id = ?').get(id))
})

app.delete(
  '/api/drills/:id',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    db.prepare('DELETE FROM drill_templates WHERE id = ?').run(req.params.id)
    res.json({ success: true })
  },
)

// ─── FAMILY PARENT-CHILD LINKS ───────────────────────────────────────────────

app.get('/api/family', requireAuth, (req, res) => {
  if (isManagerRole(req.user!.role)) {
    const links = db
      .prepare(
        `SELECT fl.parent_id, fl.child_id, fl.relationship, fl.created_at,
                p.full_name as parent_name, p.email as parent_email,
                c.full_name as child_name, c.email as child_email,
                c.knltb_rating as child_knltb, c.cic_rating as child_cic, c.vip_tier as child_vip
         FROM family_links fl
         INNER JOIN users p ON fl.parent_id = p.id
         INNER JOIN users c ON fl.child_id = c.id
         ORDER BY p.full_name, c.full_name`,
      )
      .all()
    return res.json({ links, children: [] })
  }

  const children = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.knltb_rating, u.cic_rating, u.vip_tier, fl.relationship
       FROM family_links fl
       INNER JOIN users u ON fl.child_id = u.id
       WHERE fl.parent_id = ?
       ORDER BY u.full_name`,
    )
    .all(req.user!.id)
  res.json({ links: [], children })
})

app.post('/api/family', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const parentId = String(req.body?.parent_id || '')
  const childId = String(req.body?.child_id || '')
  const relationship =
    typeof req.body?.relationship === 'string' && req.body.relationship.trim()
      ? req.body.relationship.trim()
      : 'parent'
  if (!parentId || !childId || parentId === childId) {
    return res.status(400).json({ error: 'Valid distinct parent_id and child_id required' })
  }
  const p = db.prepare('SELECT id FROM users WHERE id = ?').get(parentId)
  const c = db.prepare('SELECT id FROM users WHERE id = ?').get(childId)
  if (!p || !c) return res.status(404).json({ error: 'Parent or child user not found' })

  db.prepare(
    `INSERT OR IGNORE INTO family_links (parent_id, child_id, relationship) VALUES (?, ?, ?)`,
  ).run(parentId, childId, relationship)
  recordAudit(req.user, 'family_linked', 'family_link', `${parentId}:${childId}`)
  res.status(201).json({ parent_id: parentId, child_id: childId, relationship })
})

app.delete(
  '/api/family/:parentId/:childId',
  requireAuth,
  requireRole('manager', 'owner'),
  (req, res) => {
    db.prepare('DELETE FROM family_links WHERE parent_id = ? AND child_id = ?').run(
      req.params.parentId,
      req.params.childId,
    )
    res.json({ success: true })
  },
)

// ─── PHASE 12: ANNOUNCEMENTS ─────────────────────────────────────────────────

app.get('/api/announcements', requireAuth, (req, res) => {
  const showAll = isManagerRole(req.user!.role) && req.query?.all === '1'
  const whereClause = showAll
    ? 'WHERE a.active = 1'
    : "WHERE a.active = 1 AND (a.expires_at IS NULL OR a.expires_at >= datetime('now'))"
  const rows = db
    .prepare(
      `SELECT a.*, c.name as club_name, u.full_name as author_name
       FROM announcements a
       LEFT JOIN clubs c ON a.club_id = c.id
       LEFT JOIN users u ON a.created_by = u.id
       ${whereClause}
       ORDER BY a.pinned DESC, a.created_at DESC`,
    )
    .all()
    .map((r: any) => ({ ...r, pinned: Boolean(r.pinned), active: Boolean(r.active) }))
  res.json(rows)
})

app.post('/api/announcements', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : ''
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : ''
  if (!title || !body) {
    return res.status(400).json({ error: 'title and body are required' })
  }
  const priority = ['info', 'warning', 'urgent'].includes(req.body?.priority)
    ? String(req.body.priority)
    : 'info'
  const clubId = typeof req.body?.club_id === 'string' && req.body.club_id.trim()
    ? req.body.club_id.trim()
    : null
  const pinned = req.body?.pinned === false ? 0 : 1
  const expiresAt = typeof req.body?.expires_at === 'string' && req.body.expires_at.trim()
    ? req.body.expires_at.trim()
    : null

  const id = crypto.randomUUID()
  db.prepare(
    `INSERT INTO announcements (id, title, body, priority, club_id, pinned, active, created_by, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  ).run(id, title, body, priority, clubId, pinned, req.user!.id, expiresAt)

  if (req.body?.broadcast) {
    const recipients = clubId
      ? (db
          .prepare(
            'SELECT id FROM users WHERE is_active = 1 AND id IN (SELECT user_id FROM user_clubs WHERE club_id = ?)',
          )
          .all(clubId) as { id: string }[])
      : (db.prepare('SELECT id FROM users WHERE is_active = 1').all() as { id: string }[])
    for (const r of recipients) {
      createNotification(r.id, title, body, 'info', '/')
    }
  }

  recordAudit(req.user, 'announcement_created', 'announcement', id, title)
  const created = db
    .prepare(
      `SELECT a.*, c.name as club_name, u.full_name as author_name
       FROM announcements a
       LEFT JOIN clubs c ON a.club_id = c.id
       LEFT JOIN users u ON a.created_by = u.id
       WHERE a.id = ?`,
    )
    .get(id) as any
  res.status(201).json({ ...created, pinned: Boolean(created.pinned), active: Boolean(created.active) })
})

app.delete('/api/announcements/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  db.prepare('DELETE FROM announcements WHERE id = ?').run(req.params.id)
  recordAudit(req.user, 'announcement_deleted', 'announcement', String(req.params.id))
  res.json({ success: true })
})

// ─── PHASE 12: PLAYER TECHNICAL ASSESSMENTS ──────────────────────────────────

app.get('/api/players/:id/assessments', requireAuth, (req, res) => {
  const targetId = String(req.params.id)
  if (!isStaffRole(req.user!.role) && !getManagedUserIds(req.user!.id).includes(targetId)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  const rows = db
    .prepare(
      `SELECT pa.*, c.full_name as coach_name
       FROM player_assessments pa
       LEFT JOIN users c ON pa.coach_id = c.id
       WHERE pa.user_id = ?
       ORDER BY pa.recorded_at ASC`,
    )
    .all(targetId)
  res.json(rows)
})

app.post(
  '/api/players/:id/assessments',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    const targetId = String(req.params.id)
    const user = db.prepare('SELECT id FROM users WHERE id = ?').get(targetId)
    if (!user) return res.status(404).json({ error: 'Player not found' })

    const clamp = (v: unknown) => {
      const n = Number(v)
      if (!Number.isFinite(n)) return 5
      return Math.round(Math.max(1, Math.min(10, n)) * 10) / 10
    }
    const serve = clamp(req.body?.serve)
    const forehand = clamp(req.body?.forehand)
    const backhand = clamp(req.body?.backhand)
    const volley = clamp(req.body?.volley)
    const movement = clamp(req.body?.movement)
    const mental = clamp(req.body?.mental)
    const summary = typeof req.body?.summary === 'string' ? req.body.summary.trim() : null

    const id = crypto.randomUUID()
    db.prepare(
      `INSERT INTO player_assessments (id, user_id, coach_id, serve, forehand, backhand, volley, movement, mental, summary)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, targetId, req.user!.id, serve, forehand, backhand, volley, movement, mental, summary)

    const avg = Math.round(((serve + forehand + backhand + volley + movement + mental) / 6) * 10) / 10
    createNotification(
      targetId,
      'Nieuwe vaardigheidsbeoordeling',
      `Je coach heeft een nieuwe 6-punts evaluatie vastgelegd (gem. ${avg}/10).`,
      'info',
      `/`,
    )
    recordAudit(req.user, 'player_assessment_added', 'player_assessment', id, targetId)
    const created = db
      .prepare(
        `SELECT pa.*, c.full_name as coach_name
         FROM player_assessments pa
         LEFT JOIN users c ON pa.coach_id = c.id
         WHERE pa.id = ?`,
      )
      .get(id)
    res.status(201).json(created)
  },
)

// ─── PHASE 12: RACKET STRINGING TRACKER ──────────────────────────────────────

function getJoinedStringingOrder(id: string) {
  return db
    .prepare(
      `SELECT so.*, u.full_name as user_name, c.name as club_name
       FROM stringing_orders so
       LEFT JOIN users u ON so.user_id = u.id
       LEFT JOIN clubs c ON so.club_id = c.id
       WHERE so.id = ?`,
    )
    .get(id)
}

app.get('/api/stringing', requireAuth, (req, res) => {
  const baseQuery = `
    SELECT so.*, u.full_name as user_name, c.name as club_name
    FROM stringing_orders so
    LEFT JOIN users u ON so.user_id = u.id
    LEFT JOIN clubs c ON so.club_id = c.id
  `
  if (isStaffRole(req.user!.role)) {
    return res.json(db.prepare(`${baseQuery} ORDER BY so.created_at DESC`).all())
  }
  const managed = getManagedUserIds(req.user!.id)
  const ph = managed.map(() => '?').join(',')
  res.json(db.prepare(`${baseQuery} WHERE so.user_id IN (${ph}) ORDER BY so.created_at DESC`).all(...managed))
})

app.post('/api/stringing', requireAuth, (req, res) => {
  const racketModel = typeof req.body?.racket_model === 'string' ? req.body.racket_model.trim() : ''
  const stringType = typeof req.body?.string_type === 'string' ? req.body.string_type.trim() : ''
  if (!racketModel || !stringType) {
    return res.status(400).json({ error: 'racket_model and string_type are required' })
  }

  let targetUserId = req.user!.id
  if (typeof req.body?.user_id === 'string' && req.body.user_id.trim()) {
    const requestedId = req.body.user_id.trim()
    if (!isStaffRole(req.user!.role) && !getManagedUserIds(req.user!.id).includes(requestedId)) {
      return res.status(403).json({ error: 'Insufficient permissions' })
    }
    targetUserId = requestedId
  }

  const tension = Math.max(15, Math.min(35, Number(req.body?.tension_kg) || 24))
  const price = Math.max(0, Number(req.body?.price ?? 25) || 25)
  const clubId = typeof req.body?.club_id === 'string' && req.body.club_id.trim()
    ? req.body.club_id.trim()
    : null
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : null

  const id = crypto.randomUUID()
  db.prepare(
    `INSERT INTO stringing_orders (id, user_id, club_id, racket_model, string_type, tension_kg, price, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?)`,
  ).run(id, targetUserId, clubId, racketModel, stringType, tension, price, notes)

  recordAudit(req.user, 'stringing_created', 'stringing_order', id, racketModel)
  res.status(201).json(getJoinedStringingOrder(id))
})

app.put('/api/stringing/:id', requireAuth, requireRole('coach', 'manager', 'owner'), (req, res) => {
  const id = String(req.params.id)
  const existing = db.prepare('SELECT * FROM stringing_orders WHERE id = ?').get(id) as any
  if (!existing) return res.status(404).json({ error: 'Stringing order not found' })

  const nextStatus = ['queued', 'in_progress', 'ready', 'picked_up'].includes(req.body?.status)
    ? String(req.body.status)
    : existing.status
  const nextPrice = req.body?.price !== undefined ? Math.max(0, Number(req.body.price) || 0) : existing.price
  const nextNotes = req.body?.notes !== undefined ? String(req.body.notes || '') : existing.notes

  db.prepare(
    `UPDATE stringing_orders SET status = ?, price = ?, notes = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(nextStatus, nextPrice, nextNotes, id)

  if (existing.status !== 'ready' && nextStatus === 'ready') {
    createNotification(
      existing.user_id,
      'Racket klaar!',
      `${existing.racket_model} (${existing.string_type} @ ${existing.tension_kg}kg) staat klaar om op te halen.`,
      'info',
      '/stringing',
    )
  }

  if (existing.status !== 'picked_up' && nextStatus === 'picked_up' && req.body?.record_payment) {
    db.prepare(
      `INSERT INTO transactions (id, user_id, amount, type, description, category, reference_id)
       VALUES (?, ?, ?, 'income', ?, 'stringing', ?)`,
    ).run(
      crypto.randomUUID(),
      existing.user_id,
      nextPrice,
      `Bespanning ${existing.racket_model} (${existing.string_type})`,
      id,
    )
  }

  recordAudit(req.user, 'stringing_updated', 'stringing_order', id, nextStatus)
  res.json(getJoinedStringingOrder(id))
})

app.delete('/api/stringing/:id', requireAuth, (req, res) => {
  const id = String(req.params.id)
  const existing = db.prepare('SELECT * FROM stringing_orders WHERE id = ?').get(id) as any
  if (!existing) return res.status(404).json({ error: 'Stringing order not found' })

  const isStaff = isStaffRole(req.user!.role)
  const isManagedOwner = getManagedUserIds(req.user!.id).includes(existing.user_id)
  if (!isStaff && (!isManagedOwner || existing.status !== 'queued')) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }

  db.prepare('DELETE FROM stringing_orders WHERE id = ?').run(id)
  res.json({ success: true })
})

// ─── PHASE 12: PROMO CODES ───────────────────────────────────────────────────

app.get('/api/promo-codes', requireAuth, requireRole('manager', 'owner'), (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM promo_codes ORDER BY created_at DESC')
    .all()
    .map((r: any) => ({ ...r, active: Boolean(r.active) }))
  res.json(rows)
})

app.post('/api/promo-codes/validate', requireAuth, (req, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code : ''
  const packageId = typeof req.body?.package_id === 'string' ? req.body.package_id : ''
  let basePrice = Number(req.body?.amount) || 0
  if (packageId) {
    const pkg = db.prepare('SELECT price FROM packages WHERE id = ?').get(packageId) as any
    if (pkg) basePrice = Number(pkg.price) || 0
  }
  const evalRes = evaluatePromoCode(code, basePrice)
  if ('error' in evalRes) {
    return res.status(400).json({ error: evalRes.error })
  }
  res.json({
    valid: true,
    code: evalRes.promo.code,
    discount_type: evalRes.promo.discount_type,
    discount_value: evalRes.promo.discount_value,
    original_price: evalRes.originalPrice,
    discount_amount: evalRes.discountAmount,
    final_price: evalRes.finalPrice,
  })
})

app.post('/api/promo-codes', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : ''
  const discountType = req.body?.discount_type === 'fixed' ? 'fixed' : 'percent'
  const discountValue = Number(req.body?.discount_value)
  if (!code || !Number.isFinite(discountValue) || discountValue <= 0) {
    return res.status(400).json({ error: 'Valid code and positive discount_value are required' })
  }
  const maxUses =
    req.body?.max_uses !== undefined && req.body?.max_uses !== null && req.body?.max_uses !== ''
      ? Math.max(1, parseInt(String(req.body.max_uses), 10) || 1)
      : null
  const expiresAt =
    typeof req.body?.expires_at === 'string' && req.body.expires_at.trim()
      ? req.body.expires_at.trim()
      : null

  const existing = db.prepare('SELECT id FROM promo_codes WHERE UPPER(code) = ?').get(code)
  if (existing) {
    return res.status(409).json({ error: 'Promo code already exists' })
  }

  const id = crypto.randomUUID()
  db.prepare(
    `INSERT INTO promo_codes (id, code, discount_type, discount_value, max_uses, uses_count, expires_at, active)
     VALUES (?, ?, ?, ?, ?, 0, ?, 1)`,
  ).run(id, code, discountType, discountValue, maxUses, expiresAt)

  recordAudit(req.user, 'promo_created', 'promo_code', id, code)
  const created = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(id) as any
  res.status(201).json({ ...created, active: Boolean(created.active) })
})

app.delete('/api/promo-codes/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  db.prepare('DELETE FROM promo_codes WHERE id = ?').run(req.params.id)
  recordAudit(req.user, 'promo_deleted', 'promo_code', String(req.params.id))
  res.json({ success: true })
})

// ─── PHASE 13: COURT RENTALS, VIDEOS & ACHIEVEMENTS ──────────────────────────

function addMinutesToTime(startTime: string, minutes: number): string {
  const [h, m] = String(startTime || '10:00')
    .split(':')
    .map((n) => parseInt(n, 10) || 0)
  const total = h * 60 + m + minutes
  const endH = Math.floor(total / 60) % 24
  const endM = total % 60
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`
}

function getJoinedCourtRental(id: string) {
  return db
    .prepare(
      `SELECT cr.*, u.full_name as user_name, c.name as club_name,
              ct.name as court_name, ct.surface as court_surface, ct.indoor as court_indoor
       FROM court_rentals cr
       LEFT JOIN users u ON cr.user_id = u.id
       LEFT JOIN clubs c ON cr.club_id = c.id
       LEFT JOIN courts ct ON cr.court_id = ct.id
       WHERE cr.id = ?`,
    )
    .get(id)
}

app.get('/api/court-rentals', requireAuth, (req, res) => {
  const baseQuery = `
    SELECT cr.*, u.full_name as user_name, c.name as club_name,
           ct.name as court_name, ct.surface as court_surface, ct.indoor as court_indoor
    FROM court_rentals cr
    LEFT JOIN users u ON cr.user_id = u.id
    LEFT JOIN clubs c ON cr.club_id = c.id
    LEFT JOIN courts ct ON cr.court_id = ct.id
  `
  const formatRow = (r: any) => ({ ...r, court_indoor: Boolean(r.court_indoor) })
  if (isStaffRole(req.user!.role)) {
    return res.json(db.prepare(`${baseQuery} ORDER BY cr.date DESC, cr.start_time DESC`).all().map(formatRow))
  }
  const managed = getManagedUserIds(req.user!.id)
  const ph = managed.map(() => '?').join(',')
  res.json(
    db
      .prepare(`${baseQuery} WHERE cr.user_id IN (${ph}) ORDER BY cr.date DESC, cr.start_time DESC`)
      .all(...managed)
      .map(formatRow),
  )
})

app.post('/api/court-rentals', requireAuth, (req, res) => {
  const clubId = typeof req.body?.club_id === 'string' ? req.body.club_id.trim() : ''
  const courtId = typeof req.body?.court_id === 'string' ? req.body.court_id.trim() : ''
  const date = typeof req.body?.date === 'string' ? req.body.date.trim() : ''
  const startTime = typeof req.body?.start_time === 'string' ? req.body.start_time.trim() : ''
  const duration = [60, 90, 120].includes(Number(req.body?.duration)) ? Number(req.body.duration) : 60
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : null

  if (!clubId || !courtId || !date || !startTime) {
    return res.status(400).json({ error: 'club_id, court_id, date and start_time are required' })
  }

  let targetUserId = req.user!.id
  if (typeof req.body?.user_id === 'string' && req.body.user_id.trim()) {
    const reqUid = req.body.user_id.trim()
    if (!isStaffRole(req.user!.role) && !getManagedUserIds(req.user!.id).includes(reqUid)) {
      return res.status(403).json({ error: 'Insufficient permissions' })
    }
    targetUserId = reqUid
  }

  const club = db.prepare('SELECT * FROM clubs WHERE id = ?').get(clubId) as any
  if (!club) return res.status(404).json({ error: 'Club not found' })

  const court = db.prepare('SELECT * FROM courts WHERE id = ? AND club_id = ?').get(courtId, clubId) as any
  if (!court) return res.status(404).json({ error: 'Court not found at selected club' })
  if (court.status !== 'active') {
    return res.status(400).json({ error: 'Deze baan is momenteel in onderhoud' })
  }

  const endTime = addMinutesToTime(startTime, duration)

  const rentalConflict = db
    .prepare(
      `SELECT id FROM court_rentals
       WHERE court_id = ? AND date = ? AND status = 'confirmed'
         AND start_time < ? AND end_time > ?`,
    )
    .get(courtId, date, endTime, startTime)
  if (rentalConflict) {
    return res.status(409).json({ error: 'Deze baan is al verhuurd in dit tijdslot' })
  }

  const bookingConflict = db
    .prepare(
      `SELECT id FROM bookings
       WHERE court_id = ? AND date = ? AND status != 'cancelled'
         AND start_time < ? AND end_time > ?`,
    )
    .get(courtId, date, endTime, startTime)
  if (bookingConflict) {
    return res.status(409).json({ error: 'Er is al een tennisles ingepland op deze baan in dit tijdslot' })
  }

  const startHour = parseInt(startTime.split(':')[0], 10) || 10
  const hourly = startHour >= 18 ? Number(club.evening_rate ?? 35) : Number(club.hourly_rate ?? 25)
  const price = Math.round(hourly * (duration / 60) * 100) / 100

  const created = db.transaction(() => {
    const now = new Date()
    const vatAmount = vatOnNet(price, getBillingProfile('lessons').vat_rate)
    const totalAmount = Math.round((price + vatAmount) * 100) / 100
    const invoiceNumber = nextInvoiceNumber('lessons')
    const invoiceId = crypto.randomUUID()
    const rentalId = crypto.randomUUID()

    db.prepare(
      `INSERT INTO invoices (id, invoice_number, user_id, amount, vat_amount, description, status, due_date, paid_at)
       VALUES (?, ?, ?, ?, ?, ?, 'paid', ?, ?)`,
    ).run(
      invoiceId,
      invoiceNumber,
      targetUserId,
      totalAmount,
      vatAmount,
      `Baanhuur ${club.name} — ${court.name} (${date} ${startTime})`,
      now.toISOString(),
      now.toISOString(),
    )

    db.prepare(
      `INSERT INTO transactions (id, user_id, amount, type, description, category, reference_id, created_at)
       VALUES (?, ?, ?, 'income', ?, 'court_rental', ?, ?)`,
    ).run(
      crypto.randomUUID(),
      targetUserId,
      totalAmount,
      `Baanhuur ${club.name} (${court.name})`,
      invoiceId,
      now.toISOString(),
    )

    db.prepare(
      `INSERT INTO court_rentals (id, user_id, club_id, court_id, date, start_time, end_time, duration, price, status, invoice_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?)`,
    ).run(rentalId, targetUserId, clubId, courtId, date, startTime, endTime, duration, price, invoiceId, notes)

    createNotification(
      targetUserId,
      'Baan gereserveerd',
      `${court.name} bij ${club.name} is bevestigd op ${date} om ${startTime}.`,
      'booking',
      '/calendar',
    )

    const row = getJoinedCourtRental(rentalId) as any
    return {
      rental: { ...row, court_indoor: Boolean(row.court_indoor) },
      invoice: db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId),
    }
  })()

  recordAudit(req.user, 'court_rental_created', 'court_rental', created.rental.id, `${date} ${startTime}`)
  res.status(201).json(created)
})

app.delete('/api/court-rentals/:id', requireAuth, (req, res) => {
  const id = String(req.params.id)
  const existing = db.prepare('SELECT * FROM court_rentals WHERE id = ?').get(id) as any
  if (!existing) return res.status(404).json({ error: 'Court rental not found' })

  if (!isStaffRole(req.user!.role) && !getManagedUserIds(req.user!.id).includes(existing.user_id)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }

  db.prepare("UPDATE court_rentals SET status = 'cancelled' WHERE id = ?").run(id)
  recordAudit(req.user, 'court_rental_cancelled', 'court_rental', id)
  res.json({ success: true })
})

app.get('/api/players/:id/videos', requireAuth, (req, res) => {
  const targetId = String(req.params.id)
  if (!isStaffRole(req.user!.role) && !getManagedUserIds(req.user!.id).includes(targetId)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  const rows = db
    .prepare(
      `SELECT pv.*, c.full_name as coach_name
       FROM player_videos pv
       LEFT JOIN users c ON pv.coach_id = c.id
       WHERE pv.user_id = ?
       ORDER BY pv.recorded_at DESC`,
    )
    .all(targetId)
  res.json(rows)
})

app.post(
  '/api/players/:id/videos',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    const targetId = String(req.params.id)
    const user = db.prepare('SELECT id FROM users WHERE id = ?').get(targetId)
    if (!user) return res.status(404).json({ error: 'Player not found' })

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : ''
    const videoUrl = typeof req.body?.video_url === 'string' ? req.body.video_url.trim() : ''
    if (!title || !/^https?:\/\//i.test(videoUrl)) {
      return res.status(400).json({ error: 'Valid title and http(s) video_url are required' })
    }
    const category = typeof req.body?.category === 'string' && req.body.category.trim()
      ? req.body.category.trim()
      : 'technique'
    const timestampNotes = typeof req.body?.timestamp_notes === 'string'
      ? req.body.timestamp_notes.trim()
      : null

    const id = crypto.randomUUID()
    db.prepare(
      `INSERT INTO player_videos (id, user_id, coach_id, title, video_url, category, timestamp_notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, targetId, req.user!.id, title, videoUrl, category, timestampNotes)

    createNotification(
      targetId,
      'Nieuwe video-analyse',
      `Je coach heeft een nieuwe video gedeeld: ${title}.`,
      'info',
      '/',
    )
    recordAudit(req.user, 'player_video_added', 'player_video', id, title)
    const created = db
      .prepare(
        `SELECT pv.*, c.full_name as coach_name
         FROM player_videos pv
         LEFT JOIN users c ON pv.coach_id = c.id
         WHERE pv.id = ?`,
      )
      .get(id)
    res.status(201).json(created)
  },
)

app.delete(
  '/api/players/:id/videos/:videoId',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    db.prepare('DELETE FROM player_videos WHERE id = ? AND user_id = ?').run(
      req.params.videoId,
      req.params.id,
    )
    res.json({ success: true })
  },
)

app.get('/api/players/:id/achievements', requireAuth, (req, res) => {
  const targetId = String(req.params.id)
  if (!isStaffRole(req.user!.role) && !getManagedUserIds(req.user!.id).includes(targetId)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }

  const completedLessons = (
    db
      .prepare("SELECT COUNT(*) as c FROM bookings WHERE user_id = ? AND status = 'completed'")
      .get(targetId) as { c: number }
  ).c
  const ladderWins = (
    db
      .prepare("SELECT COUNT(*) as c FROM ladder_matches WHERE winner_id = ? AND status = 'confirmed'")
      .get(targetId) as { c: number }
  ).c
  const goalsCompleted = (
    db
      .prepare("SELECT COUNT(*) as c FROM player_goals WHERE user_id = ? AND status = 'completed'")
      .get(targetId) as { c: number }
  ).c
  const assessmentsCount = (
    db
      .prepare('SELECT COUNT(*) as c FROM player_assessments WHERE user_id = ?')
      .get(targetId) as { c: number }
  ).c
  const videosCount = (
    db
      .prepare('SELECT COUNT(*) as c FROM player_videos WHERE user_id = ?')
      .get(targetId) as { c: number }
  ).c
  const courtRentalsCount = (
    db
      .prepare("SELECT COUNT(*) as c FROM court_rentals WHERE user_id = ? AND status = 'confirmed'")
      .get(targetId) as { c: number }
  ).c
  const activeWeeks = (
    db
      .prepare(
        `SELECT COUNT(DISTINCT wk) as c FROM (
           SELECT strftime('%Y-%W', date) as wk FROM bookings WHERE user_id = ? AND status = 'completed'
           UNION
           SELECT strftime('%Y-%W', COALESCE(completed_at, proposed_date, created_at)) as wk
             FROM ladder_matches
             WHERE (challenger_id = ? OR opponent_id = ?) AND status = 'confirmed'
         ) WHERE wk IS NOT NULL`,
      )
      .get(targetId, targetId, targetId) as { c: number }
  ).c

  const xp =
    completedLessons * 50 +
    ladderWins * 75 +
    goalsCompleted * 100 +
    assessmentsCount * 40 +
    courtRentalsCount * 25
  const level = Math.floor(xp / 250) + 1
  const nextLevelXp = level * 250

  const badges = [
    { id: 'first_lesson', unlocked: completedLessons >= 1, progress: Math.min(1, completedLessons), target: 1 },
    { id: 'dedicated_player', unlocked: completedLessons >= 5, progress: Math.min(5, completedLessons), target: 5 },
    { id: 'ladder_winner', unlocked: ladderWins >= 1, progress: Math.min(1, ladderWins), target: 1 },
    { id: 'goal_crusher', unlocked: goalsCompleted >= 1, progress: Math.min(1, goalsCompleted), target: 1 },
    { id: 'skill_tracked', unlocked: assessmentsCount >= 1, progress: Math.min(1, assessmentsCount), target: 1 },
    { id: 'court_regular', unlocked: courtRentalsCount >= 1, progress: Math.min(1, courtRentalsCount), target: 1 },
  ]

  res.json({
    user_id: targetId,
    xp,
    level,
    next_level_xp: nextLevelXp,
    active_weeks: activeWeeks,
    completed_lessons: completedLessons,
    ladder_wins: ladderWins,
    goals_completed: goalsCompleted,
    assessments_count: assessmentsCount,
    videos_count: videosCount,
    court_rentals_count: courtRentalsCount,
    badges,
  })
})

// ─── PHASE 14: KNLTB COMPETITION TEAMS ───────────────────────────────────────

function getEnrichedTeams() {
  const teams = db
    .prepare(
      `SELECT t.*, c.name as club_name, cap.full_name as captain_name
       FROM teams t
       LEFT JOIN clubs c ON t.club_id = c.id
       LEFT JOIN users cap ON t.captain_id = cap.id
       ORDER BY t.created_at DESC`,
    )
    .all() as any[]

  const memberRows = db
    .prepare(
      `SELECT tm.team_id, tm.user_id, tm.role, u.full_name, u.knltb_rating, u.cic_rating
       FROM team_members tm
       INNER JOIN users u ON tm.user_id = u.id
       ORDER BY tm.role ASC, u.full_name ASC`,
    )
    .all() as any[]

  const fixtureRows = db
    .prepare('SELECT * FROM team_fixtures ORDER BY match_date ASC, match_time ASC')
    .all() as any[]

  const availRows = db
    .prepare(
      `SELECT fa.*, u.full_name as user_name
       FROM fixture_availability fa
       INNER JOIN users u ON fa.user_id = u.id
       ORDER BY u.full_name ASC`,
    )
    .all() as any[]

  const availByFixture = new Map<string, any[]>()
  for (const a of availRows) {
    const list = availByFixture.get(a.fixture_id) || []
    list.push(a)
    availByFixture.set(a.fixture_id, list)
  }

  const membersByTeam = new Map<string, any[]>()
  for (const m of memberRows) {
    const list = membersByTeam.get(m.team_id) || []
    list.push(m)
    membersByTeam.set(m.team_id, list)
  }

  const fixturesByTeam = new Map<string, any[]>()
  for (const f of fixtureRows) {
    const list = fixturesByTeam.get(f.team_id) || []
    list.push({
      ...f,
      is_home: Boolean(f.is_home),
      availability: availByFixture.get(f.id) || [],
    })
    fixturesByTeam.set(f.team_id, list)
  }

  return teams.map((t) => ({
    ...t,
    members: membersByTeam.get(t.id) || [],
    fixtures: fixturesByTeam.get(t.id) || [],
  }))
}

app.get('/api/teams', requireAuth, (_req, res) => {
  res.json(getEnrichedTeams())
})

app.post('/api/teams', requireAuth, requireRole('coach', 'manager', 'owner'), (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
  const division = typeof req.body?.division === 'string' ? req.body.division.trim() : ''
  if (!name || !division) {
    return res.status(400).json({ error: 'name and division are required' })
  }
  const clubId = typeof req.body?.club_id === 'string' && req.body.club_id.trim()
    ? req.body.club_id.trim()
    : null
  const captainId = typeof req.body?.captain_id === 'string' && req.body.captain_id.trim()
    ? req.body.captain_id.trim()
    : null
  const season = typeof req.body?.season === 'string' && req.body.season.trim()
    ? req.body.season.trim()
    : 'Voorjaar 2026'
  const memberIds = Array.isArray(req.body?.member_ids) ? req.body.member_ids.map(String) : []

  const id = crypto.randomUUID()
  db.transaction(() => {
    db.prepare(
      `INSERT INTO teams (id, name, division, club_id, captain_id, season)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, name, division, clubId, captainId, season)

    const insMember = db.prepare(
      'INSERT OR IGNORE INTO team_members (team_id, user_id, role) VALUES (?, ?, ?)',
    )
    if (captainId) {
      insMember.run(id, captainId, 'captain')
    }
    for (const uid of memberIds) {
      if (uid && uid !== captainId) {
        insMember.run(id, uid, 'player')
      }
    }
  })()

  recordAudit(req.user, 'team_created', 'team', id, name)
  const created = getEnrichedTeams().find((t) => t.id === id)
  res.status(201).json(created)
})

app.post('/api/teams/:id/members', requireAuth, requireRole('coach', 'manager', 'owner'), (req, res) => {
  const teamId = String(req.params.id)
  const userId = String(req.body?.user_id || '').trim()
  if (!userId) return res.status(400).json({ error: 'user_id is required' })
  const role = req.body?.role === 'captain' ? 'captain' : 'player'

  db.prepare(
    `INSERT INTO team_members (team_id, user_id, role) VALUES (?, ?, ?)
     ON CONFLICT(team_id, user_id) DO UPDATE SET role = excluded.role`,
  ).run(teamId, userId, role)
  res.status(201).json({ team_id: teamId, user_id: userId, role })
})

app.delete(
  '/api/teams/:id/members/:userId',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    db.prepare('DELETE FROM team_members WHERE team_id = ? AND user_id = ?').run(
      req.params.id,
      req.params.userId,
    )
    res.json({ success: true })
  },
)

app.post(
  '/api/teams/:id/fixtures',
  requireAuth,
  requireRole('coach', 'manager', 'owner'),
  (req, res) => {
    const teamId = String(req.params.id)
    const team = db.prepare('SELECT * FROM teams WHERE id = ?').get(teamId) as any
    if (!team) return res.status(404).json({ error: 'Team not found' })

    const matchDate = typeof req.body?.match_date === 'string' ? req.body.match_date.trim() : ''
    const matchTime = typeof req.body?.match_time === 'string' && req.body.match_time.trim()
      ? req.body.match_time.trim()
      : '10:00'
    const opponentTeam = typeof req.body?.opponent_team === 'string' ? req.body.opponent_team.trim() : ''
    if (!matchDate || !opponentTeam) {
      return res.status(400).json({ error: 'match_date and opponent_team are required' })
    }
    const isHome = req.body?.is_home === false ? 0 : 1
    const location = typeof req.body?.location === 'string' ? req.body.location.trim() : null

    const id = crypto.randomUUID()
    db.prepare(
      `INSERT INTO team_fixtures (id, team_id, match_date, match_time, opponent_team, is_home, location, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled')`,
    ).run(id, teamId, matchDate, matchTime, opponentTeam, isHome, location)

    const members = db
      .prepare('SELECT user_id FROM team_members WHERE team_id = ?')
      .all(teamId) as { user_id: string }[]
    for (const m of members) {
      createNotification(
        m.user_id,
        `Competitiedag: ${team.name}`,
        `Nieuwe wedstrijd op ${matchDate} (${matchTime}) tegen ${opponentTeam}. Geef je beschikbaarheid door!`,
        'event',
        '/teams',
      )
    }

    const created = db.prepare('SELECT * FROM team_fixtures WHERE id = ?').get(id) as any
    res.status(201).json({ ...created, is_home: Boolean(created.is_home), availability: [] })
  },
)

app.put('/api/fixtures/:fixtureId/availability', requireAuth, (req, res) => {
  const fixtureId = String(req.params.fixtureId)
  const fixture = db.prepare('SELECT id FROM team_fixtures WHERE id = ?').get(fixtureId)
  if (!fixture) return res.status(404).json({ error: 'Fixture not found' })

  const status = String(req.body?.status || '')
  if (!['available', 'reserve', 'unavailable'].includes(status)) {
    return res.status(400).json({ error: 'status must be available, reserve, or unavailable' })
  }

  let targetUserId = req.user!.id
  if (typeof req.body?.user_id === 'string' && req.body.user_id.trim()) {
    const reqUid = req.body.user_id.trim()
    if (!isStaffRole(req.user!.role) && !getManagedUserIds(req.user!.id).includes(reqUid)) {
      return res.status(403).json({ error: 'Insufficient permissions' })
    }
    targetUserId = reqUid
  }
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : null

  db.prepare(
    `INSERT INTO fixture_availability (fixture_id, user_id, status, note, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(fixture_id, user_id) DO UPDATE SET
       status = excluded.status,
       note = excluded.note,
       updated_at = datetime('now')`,
  ).run(fixtureId, targetUserId, status, note)

  const row = db
    .prepare(
      `SELECT fa.*, u.full_name as user_name
       FROM fixture_availability fa
       INNER JOIN users u ON fa.user_id = u.id
       WHERE fa.fixture_id = ? AND fa.user_id = ?`,
    )
    .get(fixtureId, targetUserId)
  res.json(row)
})

app.put('/api/fixtures/:fixtureId/score', requireAuth, (req, res) => {
  const fixtureId = String(req.params.fixtureId)
  const fixture = db
    .prepare(
      `SELECT f.*, t.captain_id
       FROM team_fixtures f
       INNER JOIN teams t ON f.team_id = t.id
       WHERE f.id = ?`,
    )
    .get(fixtureId) as any
  if (!fixture) return res.status(404).json({ error: 'Fixture not found' })

  if (!isStaffRole(req.user!.role) && req.user!.id !== fixture.captain_id) {
    return res.status(403).json({ error: 'Only staff or team captain can record fixture score' })
  }

  const homeScore = Math.max(0, parseInt(String(req.body?.home_score ?? 0), 10) || 0)
  const awayScore = Math.max(0, parseInt(String(req.body?.away_score ?? 0), 10) || 0)

  db.prepare(
    `UPDATE team_fixtures SET home_score = ?, away_score = ?, status = 'completed' WHERE id = ?`,
  ).run(homeScore, awayScore, fixtureId)

  const updated = db.prepare('SELECT * FROM team_fixtures WHERE id = ?').get(fixtureId) as any
  res.json({ ...updated, is_home: Boolean(updated.is_home) })
})

app.delete('/api/teams/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  db.prepare('DELETE FROM teams WHERE id = ?').run(req.params.id)
  recordAudit(req.user, 'team_deleted', 'team', String(req.params.id))
  res.json({ success: true })
})

app.get('/api/payments/config', requireAuth, (_req, res) => {
  res.json(getPaymentProviderConfig())
})

app.post('/api/coaches/:id/connect', requireAuth, (req, res) => {
  const coachId = String(req.params.id)
  if (!isManagerRole(req.user!.role) && req.user!.id !== coachId) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(coachId) as any
  if (!existing) return res.status(404).json({ error: 'Coach not found' })

  const connectId = existing.stripe_connect_id || `acct_${crypto.randomUUID().slice(0, 16)}`
  db.prepare('UPDATE users SET stripe_connect_id = ? WHERE id = ?').run(connectId, coachId)
  recordAudit(req.user, 'coach_connect_linked', 'user', coachId, connectId)

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(coachId) as any
  res.json({ user: sanitizeUser(updated), stripe_connect_id: connectId })
})

app.post('/api/payments/wero', requireAuth, (req, res) => {
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : ''
  if (!phone) return res.status(400).json({ error: 'Phone number is required' })

  const profileId = `wero_${crypto.randomUUID().slice(0, 12)}`
  db.prepare(
    `INSERT INTO settings (user_id, key, value) VALUES (?, 'wero_profile', ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
  ).run(req.user!.id, profileId)
  recordAudit(req.user, 'wero_activated', 'user', req.user!.id, profileId)

  res.status(201).json({ profile_id: profileId, phone })
})

app.post('/api/payments/refund', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const userId = String(req.body?.user_id || '')
  const amount = Math.round((Number(req.body?.amount) || 0) * 100) / 100
  const description = typeof req.body?.description === 'string' && req.body.description.trim()
    ? req.body.description.trim()
    : 'Terugbetaling'
  const invoiceId = req.body?.invoice_id ? String(req.body.invoice_id) : null
  const userPackageId = req.body?.user_package_id ? String(req.body.user_package_id) : null

  if (!userId || amount <= 0) {
    return res.status(400).json({ error: 'Valid user_id and positive refund amount required' })
  }

  const refundId = `re_${crypto.randomUUID().slice(0, 16)}`
  const txId = crypto.randomUUID()
  const now = new Date().toISOString()

  db.transaction(() => {
    db.prepare(
      `INSERT INTO transactions (id, user_id, amount, type, description, category, reference_id, created_at)
       VALUES (?, ?, ?, 'expense', ?, 'refund', ?, ?)`,
    ).run(txId, userId, amount, description, invoiceId || userPackageId || refundId, now)

    if (invoiceId) {
      db.prepare("UPDATE invoices SET status = 'cancelled' WHERE id = ?").run(invoiceId)
    }
    if (userPackageId) {
      db.prepare('UPDATE user_packages SET active = 0, lessons_remaining = 0 WHERE id = ?').run(
        userPackageId,
      )
    }

    createNotification(
      userId,
      'Terugbetaling verwerkt',
      `Een terugbetaling van €${amount.toFixed(2)} (${description}) is verwerkt.`,
      'invoice',
      '/billing',
    )
    recordAudit(req.user, 'refund_processed', 'transaction', txId, `${refundId}: €${amount.toFixed(2)}`)
  })()

  res.status(201).json({
    refund_id: refundId,
    amount,
    transaction: db.prepare('SELECT * FROM transactions WHERE id = ?').get(txId),
  })
})

app.post('/api/payments/webhook', async (req, res) => {
  try {
    let invoiceId: string | undefined
    let provider = 'simulation'
    let externalId = `wh_${crypto.randomUUID().slice(0, 12)}`
    let shouldReconcile = false

    const mollieKey = getActiveMollieKey()
    const stripeKey = getActiveStripeKey()
    const tikkieKey = getActiveTikkieKey()
    if (tikkieKey && req.body?.notificationType) {
      // Tikkie webhooks are unsigned: never trust the body, re-fetch the request.
      provider = 'tikkie'
      if (req.body.notificationType === 'PAYMENT' && typeof req.body.paymentRequestToken === 'string') {
        externalId = req.body.paymentRequestToken
        const pr = await getTikkiePaymentRequest(externalId)
        const inv = pr.referenceId
          ? (db.prepare("SELECT id, amount FROM invoices WHERE replace(id, '-', '') = ?").get(pr.referenceId) as
              | { id: string; amount: number }
              | undefined)
          : undefined
        if (inv && (pr.totalAmountPaidInCents || 0) >= Math.round(Number(inv.amount) * 100)) {
          invoiceId = inv.id
          shouldReconcile = true
        }
      }
    } else if (mollieKey && typeof req.body?.id === 'string') {
      provider = 'mollie'
      externalId = req.body.id
      const r = await fetch(`https://api.mollie.com/v2/payments/${encodeURIComponent(externalId)}`, {
        headers: { Authorization: `Bearer ${mollieKey}` },
      })
      if (r.ok) {
        const payment = (await r.json()) as any
        if (payment.status === 'paid' && payment.metadata?.invoice_id) {
          invoiceId = String(payment.metadata.invoice_id)
          shouldReconcile = true
        }
      }
    } else if (stripeKey && req.body?.type === 'payment_intent.succeeded') {
      provider = 'stripe'
      const obj = req.body?.data?.object
      externalId = String(obj?.id || externalId)
      if (obj?.metadata?.invoice_id) {
        invoiceId = String(obj.metadata.invoice_id)
        shouldReconcile = true
      }
    } else if (!mollieKey && !stripeKey && !tikkieKey) {
      if (req.body?.invoice_id && req.body?.status === 'paid') {
        invoiceId = String(req.body.invoice_id)
        externalId = String(req.body.external_id || externalId)
        shouldReconcile = true
      }
    }

    if (shouldReconcile && invoiceId) {
      const rec = reconcilePaidInvoice(invoiceId, provider, externalId)
      return res.json({ received: true, reconciled: rec.reconciled, invoice_id: invoiceId })
    }

    res.json({ received: true, reconciled: false })
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Webhook processing error' })
  }
})

// ─── ACADEMY BILLING & GATEWAY SETTINGS ──────────────────────────────────────

function maskSecret(val: string): string {
  if (!val) return ''
  if (val.length > 10) {
    return `${val.slice(0, 5)}••••${val.slice(-4)}`
  }
  return '••••••••'
}

function buildAdminBillingSettingsPayload() {
  const s = getAllAcademySettings()
  const mollieKey = getActiveMollieKey()
  const stripeKey = getActiveStripeKey()
  const resendKey = getActiveResendKey()
  const tikkieKey = getActiveTikkieKey()
  const providerPref = PAYMENT_PROVIDER_PREFS.includes(s.payment_provider) ? s.payment_provider : 'auto'

  return {
    payment_provider: providerPref,
    email_from: s.email_from || process.env.EMAIL_FROM || 'CIC Tennis Portal <noreply@cic-tennis.nl>',
    mollie_configured: Boolean(mollieKey),
    mollie_masked: maskSecret(mollieKey),
    stripe_configured: Boolean(stripeKey),
    stripe_masked: maskSecret(stripeKey),
    resend_configured: Boolean(resendKey),
    resend_masked: maskSecret(resendKey),
    tikkie_configured: Boolean(tikkieKey),
    tikkie_masked: maskSecret(tikkieKey),
    tikkie_app_token_configured: Boolean(s.tikkie_app_token || process.env.TIKKIE_APP_TOKEN),
    tikkie_sandbox: isTikkieSandbox(),
    tikkie_webhook_subscribed: Boolean(s.tikkie_subscription_id),
    active_payment_config: getPaymentProviderConfig(),
  }
}

const PAYMENT_PROVIDER_PREFS = ['auto', 'mollie', 'stripe', 'tikkie', 'direct']

// Tikkie only notifies a URL registered via its API (no dashboard field).
async function ensureTikkieWebhook(): Promise<string | undefined> {
  const appUrl = process.env.APP_URL || ''
  if (!getActiveTikkieKey() || getAcademySetting('tikkie_subscription_id') || !/^https:\/\//i.test(appUrl)) return
  try {
    const id = await subscribeTikkieWebhook(`${appUrl.replace(/\/$/, '')}/api/payments/webhook`)
    setAcademySetting('tikkie_subscription_id', id || 'ok')
  } catch (err: any) {
    return err.message
  }
}

// Company details per billing profile, for invoices and mandate forms.
app.get('/api/billing-profiles', requireAuth, (_req, res) => {
  res.json(listBillingProfiles().map(publicBillingProfile))
})

app.get('/api/admin/billing-profiles', requireAuth, requireRole('manager', 'owner'), (_req, res) => {
  res.json(listBillingProfiles())
})

app.put('/api/admin/billing-profiles/:id', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const id = String(req.params.id)
  if (!isBillingProfileId(id)) return res.status(404).json({ error: 'Billing profile not found' })
  const b = req.body || {}
  const text = ['company_name', 'company_address', 'kvk_number', 'vat_number', 'invoice_footer'] as const
  const upd: Record<string, string | number> = {}
  for (const k of text) if (typeof b[k] === 'string') upd[k] = b[k].trim()
  if (typeof b.iban === 'string') {
    if (b.iban.trim() && !isValidIban(b.iban)) return res.status(400).json({ error: 'Invalid IBAN' })
    upd.iban = normalizeIban(b.iban)
  }
  if (typeof b.sepa_creditor_id === 'string') {
    if (b.sepa_creditor_id.trim() && !isValidCreditorId(b.sepa_creditor_id)) return res.status(400).json({ error: 'Invalid Incassant-ID' })
    upd.sepa_creditor_id = normalizeIban(b.sepa_creditor_id)
  }
  if (b.vat_rate !== undefined) {
    const r = Number(b.vat_rate)
    if (!Number.isFinite(r) || r < 0 || r > 100) return res.status(400).json({ error: 'vat_rate must be 0-100' })
    upd.vat_rate = r
  }
  if (b.payment_term_days !== undefined) {
    const d = Number(b.payment_term_days)
    if (!Number.isInteger(d) || d < 0 || d > 365) return res.status(400).json({ error: 'payment_term_days must be 0-365' })
    upd.payment_term_days = d
  }
  if (typeof b.invoice_prefix === 'string') {
    if (!/^[A-Za-z0-9-]{1,10}$/.test(b.invoice_prefix)) return res.status(400).json({ error: 'invoice_prefix: 1-10 letters, digits or -' })
    upd.invoice_prefix = b.invoice_prefix
  }
  if (typeof b.online_payments === 'boolean') {
    // Only one company can receive online payments: the gateways pay out to one account.
    if (b.online_payments) db.prepare('UPDATE billing_profiles SET online_payments = 0 WHERE id != ?').run(id)
    upd.online_payments = b.online_payments ? 1 : 0
  }
  const keys = Object.keys(upd)
  if (keys.length) {
    db.prepare(`UPDATE billing_profiles SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(
      ...keys.map((k) => upd[k]),
      id,
    )
    recordAudit(req.user, 'billing_profile_updated', 'billing_profile', id, keys.join(', '))
  }
  res.json(getBillingProfile(id))
})

app.get('/api/admin/billing-settings', requireAuth, requireRole('manager', 'owner'), (_req, res) => {
  res.json(buildAdminBillingSettingsPayload())
})

app.put('/api/admin/billing-settings', requireAuth, requireRole('manager', 'owner'), async (req, res) => {
  const body = req.body || {}
  const textKeys = ['email_from'] as const
  for (const key of textKeys) {
    if (typeof body[key] === 'string') {
      setAcademySetting(key, body[key])
    }
  }
  if (typeof body.payment_provider === 'string' && PAYMENT_PROVIDER_PREFS.includes(body.payment_provider)) {
    setAcademySetting('payment_provider', body.payment_provider)
  }

  // Any change to the Tikkie app (key, token, environment) invalidates the
  // stored app token / webhook subscription, which belong to the old app.
  const sandboxBefore = isTikkieSandbox()
  const tikkieBefore = [getActiveTikkieKey(), getAcademySetting('tikkie_app_token'), sandboxBefore].join('|')
  if (typeof body.tikkie_sandbox === 'boolean') {
    setAcademySetting('tikkie_sandbox', body.tikkie_sandbox ? '1' : '0')
  }

  const secretFields: { bodyKey: string; settingKey: string; clearKey: string }[] = [
    { bodyKey: 'mollie_api_key', settingKey: 'mollie_api_key', clearKey: 'clear_mollie_key' },
    { bodyKey: 'stripe_secret_key', settingKey: 'stripe_secret_key', clearKey: 'clear_stripe_key' },
    { bodyKey: 'resend_api_key', settingKey: 'resend_api_key', clearKey: 'clear_resend_key' },
    { bodyKey: 'tikkie_api_key', settingKey: 'tikkie_api_key', clearKey: 'clear_tikkie_key' },
    { bodyKey: 'tikkie_app_token', settingKey: 'tikkie_app_token', clearKey: 'clear_tikkie_key' },
  ]
  for (const sf of secretFields) {
    if (body[sf.clearKey] === true) {
      setAcademySetting(sf.settingKey, '')
    } else if (typeof body[sf.bodyKey] === 'string') {
      const val = body[sf.bodyKey].trim()
      if (val && !val.includes('••••')) {
        setAcademySetting(sf.settingKey, val)
      }
    }
  }

  const tikkieAfter = [getActiveTikkieKey(), getAcademySetting('tikkie_app_token'), isTikkieSandbox()].join('|')
  if (tikkieAfter !== tikkieBefore) {
    setAcademySetting('tikkie_subscription_id', '')
    // A sandbox token is generated per API key, and a token never carries over
    // between sandbox and production: drop it unless one was just supplied.
    const tokenSupplied = typeof body.tikkie_app_token === 'string' && body.tikkie_app_token.trim()
    if (!tokenSupplied && (isTikkieSandbox() || sandboxBefore !== isTikkieSandbox())) {
      setAcademySetting('tikkie_app_token', '')
    }
  }
  const tikkieWebhookError = await ensureTikkieWebhook()

  recordAudit(req.user, 'billing_settings_updated', 'academy_settings', null, 'Updated company & gateway configuration')
  res.json({ ...buildAdminBillingSettingsPayload(), ...(tikkieWebhookError ? { tikkie_webhook_error: tikkieWebhookError } : {}) })
})

// ─── AUTOMATED REMINDERS & ADMIN OPS ─────────────────────────────────────────

function runAutomatedReminders(actor?: { id?: string; full_name?: string }) {
  const todayIso = new Date().toISOString().slice(0, 10)
  const tomorrowIso = addDaysIso(todayIso, 1)

  const upcomingBookings = db
    .prepare(
      `SELECT b.*, u.email as user_email, u.full_name as user_name, c.full_name as coach_name, cl.name as club_name
       FROM bookings b
       LEFT JOIN users u ON b.user_id = u.id
       LEFT JOIN users c ON b.coach_id = c.id
       LEFT JOIN clubs cl ON b.club_id = cl.id
       WHERE b.date = ? AND b.status IN ('confirmed', 'pending') AND COALESCE(b.reminder_sent, 0) = 0`,
    )
    .all(tomorrowIso) as any[]

  const lowPackages = db
    .prepare(
      `SELECT up.*, u.email as user_email, u.full_name as user_name, p.name as package_name
       FROM user_packages up
       INNER JOIN users u ON up.user_id = u.id
       LEFT JOIN packages p ON up.package_id = p.id
       WHERE up.active = 1 AND COALESCE(up.low_credit_notified, 0) = 0
         AND (up.lessons_remaining <= 1 OR datetime(up.expires_at) <= datetime('now', '+7 days'))`,
    )
    .all() as any[]

  const dueInvoices = db
    .prepare(
      `SELECT * FROM invoices WHERE status = 'sent' AND date(due_date) < date('now')`,
    )
    .all() as any[]

  const renewableSubscriptions = db
    .prepare(
      `SELECT up.*, p.name as package_name, p.lessons as package_lessons, p.price as package_price,
              p.validity_days as package_validity_days, u.email as user_email, u.full_name as user_name
       FROM user_packages up
       INNER JOIN packages p ON up.package_id = p.id
       INNER JOIN users u ON up.user_id = u.id
       WHERE up.active = 1 AND p.package_type = 'recurring'
         AND COALESCE(up.auto_renewed, 0) = 0
         AND datetime(up.expires_at) <= datetime('now', '+1 day')`,
    )
    .all() as any[]

  const emailQueue: { to: string; subject: string; html: string }[] = []

  db.transaction(() => {
    for (const b of upcomingBookings) {
      db.prepare('UPDATE bookings SET reminder_sent = 1 WHERE id = ?').run(b.id)
      createNotification(
        b.user_id,
        'Lesherinnering',
        `Morgen (${b.date}) staat je les om ${String(b.start_time).slice(0, 5)} met ${b.coach_name || 'je coach'} gepland.`,
        'booking',
        '/calendar',
      )
      if (b.user_email) {
        emailQueue.push({
          to: b.user_email,
          subject: `CIC Tennis — Lesherinnering morgen (${b.date})`,
          html: `<p>Beste ${b.user_name || 'speler'},</p><p>Herinnering: morgen <strong>${b.date}</strong> om <strong>${String(b.start_time).slice(0, 5)}</strong> heb je les bij ${b.club_name || 'de club'} met ${b.coach_name || 'je coach'}.</p>`,
        })
      }
    }

    for (const up of lowPackages) {
      db.prepare('UPDATE user_packages SET low_credit_notified = 1 WHERE id = ?').run(up.id)
      createNotification(
        up.user_id,
        'Pakket aandachtspunt',
        `Je pakket "${up.package_name || 'Lespakket'}" heeft nog ${up.lessons_remaining} les(sen) over.`,
        'package',
        '/courses',
      )
      if (up.user_email) {
        emailQueue.push({
          to: up.user_email,
          subject: `CIC Tennis — Je lespakket loopt bijna af`,
          html: `<p>Beste ${up.user_name},</p><p>Je lespakket <strong>${up.package_name || 'Lespakket'}</strong> heeft nog <strong>${up.lessons_remaining}</strong> les(sen) beschikbaar.</p>`,
        })
      }
    }

    for (const inv of dueInvoices) {
      db.prepare("UPDATE invoices SET status = 'overdue' WHERE id = ?").run(inv.id)
      createNotification(
        inv.user_id,
        'Factuur vervallen',
        `Factuur ${inv.invoice_number} (€${Number(inv.amount).toFixed(2)}) is verlopen en wacht op betaling.`,
        'invoice',
        '/billing',
      )
    }

    for (const sub of renewableSubscriptions) {
      db.prepare('UPDATE user_packages SET auto_renewed = 1, active = 0 WHERE id = ?').run(sub.id)
      const newUpId = crypto.randomUUID()
      const nextExp = new Date(
        Date.now() + (Number(sub.package_validity_days) || 30) * 86400000,
      ).toISOString()
      const nowIso = new Date().toISOString()
      db.prepare(
        `INSERT INTO user_packages (id, user_id, package_id, lessons_remaining, lessons_total, expires_at, purchased_at, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      ).run(
        newUpId,
        sub.user_id,
        sub.package_id,
        Number(sub.package_lessons) || sub.lessons_total,
        Number(sub.package_lessons) || sub.lessons_total,
        nextExp,
        nowIso,
      )

      const invNumber = nextInvoiceNumber('lessons')
      const amount = Number(sub.package_price) || 0
      const vatAmount = vatFromGross(amount, getBillingProfile('lessons').vat_rate)
      const dueDate = dueDateFor('lessons')
      db.prepare(
        `INSERT INTO invoices (id, invoice_number, user_id, amount, vat_amount, description, status, due_date)
         VALUES (?, ?, ?, ?, ?, ?, 'sent', ?)`,
      ).run(
        crypto.randomUUID(),
        invNumber,
        sub.user_id,
        amount,
        vatAmount,
        `Abonnementsverlenging: ${sub.package_name}`,
        dueDate,
      )

      createNotification(
        sub.user_id,
        'Abonnement verlengd',
        `Je terugkerend pakket "${sub.package_name}" is automatisch verlengd (factuur ${invNumber}).`,
        'invoice',
        '/billing',
      )
      recordAudit(
        actor,
        'subscription_renewed',
        'user_package',
        newUpId,
        `${sub.user_name}: ${sub.package_name} (${invNumber})`,
      )
      if (sub.user_email) {
        emailQueue.push({
          to: sub.user_email,
          subject: `CIC Tennis — Abonnement verlengd (${sub.package_name})`,
          html: `<p>Beste ${sub.user_name},</p><p>Je terugkerend pakket <strong>${sub.package_name}</strong> is verlengd voor een nieuwe periode. Factuur: <strong>${invNumber}</strong>.</p>`,
        })
      }
    }
  })()

  for (const em of emailQueue) {
    sendEmail(em).catch(() => {})
  }

  const summary = {
    lesson_reminders_sent: upcomingBookings.length,
    package_alerts_sent: lowPackages.length,
    overdue_invoices_marked: dueInvoices.length,
    subscriptions_renewed: renewableSubscriptions.length,
  }
  if (
    actor ||
    summary.lesson_reminders_sent + summary.package_alerts_sent + summary.overdue_invoices_marked > 0
  ) {
    recordAudit(
      actor,
      'run_reminders',
      'system',
      null,
      `Lesherinneringen: ${summary.lesson_reminders_sent}, pakketmeldingen: ${summary.package_alerts_sent}, vervallen facturen: ${summary.overdue_invoices_marked}`,
    )
  }
  return summary
}

app.post('/api/admin/run-reminders', requireAuth, requireRole('manager', 'owner'), (req, res) => {
  const summary = runAutomatedReminders(req.user)
  res.json(summary)
})

app.get('/api/admin/system', requireAuth, requireRole('manager', 'owner'), (_req, res) => {
  let sizeBytes = 0
  try {
    sizeBytes = fs.statSync(DB_PATH).size
  } catch {
    /* ignore */
  }
  const journalRow = db.pragma('journal_mode', { simple: true }) as string

  const countTable = (name: string) =>
    (db.prepare(`SELECT COUNT(*) as c FROM ${name}`).get() as { c: number }).c

  const recentEmails = db
    .prepare('SELECT * FROM email_logs ORDER BY created_at DESC LIMIT 30')
    .all()
  const recentAudits = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50')
    .all()

  res.json({
    db: {
      size_bytes: sizeBytes,
      journal_mode: String(journalRow || 'wal'),
      tables: {
        users: countTable('users'),
        bookings: countTable('bookings'),
        invoices: countTable('invoices'),
        events: countTable('events'),
        courts: countTable('courts'),
        rating_history: countTable('rating_history'),
        player_goals: countTable('player_goals'),
        ladder_matches: countTable('ladder_matches'),
        trial_requests: countTable('trial_requests'),
        drill_templates: countTable('drill_templates'),
        family_links: countTable('family_links'),
        announcements: countTable('announcements'),
        player_assessments: countTable('player_assessments'),
        stringing_orders: countTable('stringing_orders'),
        promo_codes: countTable('promo_codes'),
        court_rentals: countTable('court_rentals'),
        player_videos: countTable('player_videos'),
        teams: countTable('teams'),
        team_fixtures: countTable('team_fixtures'),
        email_logs: countTable('email_logs'),
        audit_logs: countTable('audit_logs'),
      },
    },
    email: {
      provider: isEmailConfigured() ? 'resend' : 'sandbox',
      live: isEmailConfigured(),
    },
    payments: getPaymentProviderConfig(),
    readiness: {
      auth_secret_set: Boolean(process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim().length >= 16),
      demo_seeding_disabled: process.env.SEED_DEMO === '0',
      email_live: isEmailConfigured(),
      payments_live: getPaymentProviderConfig().live,
      https_app_url: /^https:\/\//i.test(process.env.APP_URL || ''),
    },
    backups: listBackupSnapshots(),
    recent_emails: recentEmails,
    recent_audits: recentAudits,
  })
})

function getBackupsDir() {
  return path.join(path.dirname(DB_PATH), 'backups')
}

function listBackupSnapshots() {
  const dir = getBackupsDir()
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('snapshot-') && f.endsWith('.db'))
    .map((f) => {
      const st = fs.statSync(path.join(dir, f))
      return {
        filename: f,
        size_bytes: st.size,
        created_at: st.mtime.toISOString(),
      }
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 15)
}

async function runScheduledBackup(actor?: any) {
  const dir = getBackupsDir()
  fs.mkdirSync(dir, { recursive: true })
  const filename = `snapshot-${new Date().toISOString().replace(/[:.]/g, '-')}.db`
  const destPath = path.join(dir, filename)
  await db.backup(destPath)
  const st = fs.statSync(destPath)

  const retention = Math.max(1, parseInt(process.env.BACKUP_RETENTION_COUNT || '14', 10) || 14)
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('snapshot-') && f.endsWith('.db'))
    .sort()
  while (files.length > retention) {
    const oldest = files.shift()
    if (oldest) {
      try {
        fs.rmSync(path.join(dir, oldest), { force: true })
      } catch {
        /* ignore */
      }
    }
  }

  if (actor) {
    recordAudit(actor, 'db_snapshot_created', 'database', null, filename)
  }
  return { filename, size_bytes: st.size, total_backups: files.length }
}

app.post('/api/admin/backups/run', requireAuth, requireRole('manager', 'owner'), async (req, res) => {
  try {
    const result = await runScheduledBackup(req.user)
    res.status(201).json(result)
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Scheduled backup failed' })
  }
})

app.get(
  '/api/admin/backups/:filename',
  requireAuth,
  requireRole('manager', 'owner'),
  (req, res) => {
    const filename = String(req.params.filename || '')
    if (!/^snapshot-[A-Za-z0-9_-]+\.db$/.test(filename)) {
      return res.status(400).json({ error: 'Invalid snapshot filename' })
    }
    const dir = path.resolve(getBackupsDir())
    const filePath = path.resolve(dir, filename)
    if (!filePath.startsWith(dir + path.sep) || !fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Snapshot not found' })
    }
    res.download(filePath, filename)
  },
)

app.get('/api/admin/backup', requireAuth, requireRole('manager', 'owner'), async (req, res) => {
  const backupDir = path.join(path.dirname(DB_PATH), 'backups')
  fs.mkdirSync(backupDir, { recursive: true })
  const filename = `cic-tennis-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`
  const backupPath = path.join(backupDir, filename)

  try {
    await db.backup(backupPath)
    recordAudit(req.user, 'db_backup', 'database', null, filename)
    res.download(backupPath, filename, () => {
      try {
        fs.rmSync(backupPath, { force: true })
      } catch {
        /* ignore */
      }
    })
  } catch (err: any) {
    try {
      fs.rmSync(backupPath, { force: true })
    } catch {
      /* ignore */
    }
    res.status(500).json({ error: err.message || 'Database backup failed' })
  }
})

// ─── Start ───────────────────────────────────────────────────────────────────

// Embeddable website widgets (served from public/widgets, also in dev)
app.use(
  '/widgets',
  express.static(path.join(__dirname, '..', 'public', 'widgets'), { maxAge: '5m' }),
)

// Ensure unmatched /api/* endpoints fail fast with 404 JSON instead of hanging
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' })
})

const distPath = path.join(__dirname, '..', 'dist')
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath))
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ error: 'API endpoint not found' })
    }
    res.sendFile(path.join(distPath, 'index.html'))
  })
}

const PORT = parseInt(process.env.PORT || '3001')
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🎾 Tennis API server running on http://0.0.0.0:${PORT}`)
  if (process.env.DISABLE_SCHEDULER !== '1') {
    setInterval(() => {
      try {
        runAutomatedReminders()
      } catch {
        /* ignore background reminder errors */
      }
    }, 60 * 60 * 1000).unref()

    setInterval(() => {
      runScheduledBackup().catch(() => {})
    }, 24 * 60 * 60 * 1000).unref()
  }
})
