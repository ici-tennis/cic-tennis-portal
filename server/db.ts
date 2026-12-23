import Database from 'better-sqlite3'
import crypto from 'crypto'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { hashPassword } from './auth.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, '..', 'data', 'tennis.db')

// Ensure data directory exists
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })

const db = new Database(DB_PATH)

// Enable WAL mode for better concurrent performance
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

export default db

// ─── Schema ──────────────────────────────────────────────────────────────────

export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL DEFAULT 'demo123',
      phone TEXT,
      date_of_birth TEXT,
      role TEXT NOT NULL DEFAULT 'trainee',
      vip_tier TEXT NOT NULL DEFAULT 'standard',
      knltb_rating REAL,
      cic_rating REAL,
      avatar_url TEXT,
      stripe_connect_id TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login TEXT
    );

    CREATE TABLE IF NOT EXISTS clubs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      courts_day INTEGER NOT NULL DEFAULT 0,
      courts_evening INTEGER NOT NULL DEFAULT 0,
      facilities TEXT NOT NULL DEFAULT '[]',
      hourly_rate REAL NOT NULL DEFAULT 0,
      evening_rate REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_club_assignments (
      user_id TEXT NOT NULL,
      club_id TEXT NOT NULL,
      PRIMARY KEY (user_id, club_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS packages (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL DEFAULT 0,
      lessons INTEGER NOT NULL DEFAULT 0,
      validity_days INTEGER NOT NULL DEFAULT 0,
      lesson_duration INTEGER NOT NULL DEFAULT 60,
      available_days TEXT NOT NULL DEFAULT '[]',
      available_times TEXT NOT NULL DEFAULT '[]',
      package_type TEXT NOT NULL DEFAULT 'one_time',
      club_id TEXT,
      vip_tier_required TEXT,
      vip_tier_upgrade TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS user_packages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      package_id TEXT NOT NULL,
      lessons_remaining INTEGER NOT NULL DEFAULT 0,
      lessons_total INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      purchased_at TEXT NOT NULL DEFAULT (datetime('now')),
      active INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (package_id) REFERENCES packages(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      coach_id TEXT NOT NULL,
      club_id TEXT NOT NULL,
      user_package_id TEXT,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      duration INTEGER NOT NULL DEFAULT 60,
      status TEXT NOT NULL DEFAULT 'pending',
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (coach_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      event_type TEXT NOT NULL DEFAULT 'tournament',
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      club_id TEXT,
      capacity INTEGER NOT NULL DEFAULT 0,
      registered_count INTEGER NOT NULL DEFAULT 0,
      ticket_price REAL NOT NULL DEFAULT 0,
      member_discount REAL NOT NULL DEFAULT 0,
      divisions TEXT NOT NULL DEFAULT '[]',
      entry_requirements TEXT,
      junior_only INTEGER NOT NULL DEFAULT 0,
      vip_only INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS event_registrations (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      division TEXT,
      paid INTEGER NOT NULL DEFAULT 0,
      registered_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL,
      user_id TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      vat_amount REAL NOT NULL DEFAULT 0,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      due_date TEXT NOT NULL,
      paid_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      type TEXT NOT NULL DEFAULT 'expense',
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '',
      reference_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sepa_mandates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      iban TEXT NOT NULL,
      account_holder TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      approved_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS coach_payouts (
      id TEXT PRIMARY KEY,
      coach_id TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      lessons_count INTEGER NOT NULL DEFAULT 0,
      requested_at TEXT NOT NULL DEFAULT (datetime('now')),
      processed_at TEXT,
      FOREIGN KEY (coach_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS coach_availability (
      id TEXT PRIMARY KEY,
      coach_id TEXT NOT NULL,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      club_id TEXT,
      FOREIGN KEY (coach_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS user_payment_methods (
      user_id TEXT NOT NULL,
      method TEXT NOT NULL,
      PRIMARY KEY (user_id, method),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_conversations (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL DEFAULT 'direct',
      name TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chat_participants (
      conversation_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      PRIMARY KEY (conversation_id, user_id),
      FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      content TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'text',
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      user_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (user_id, key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS purchased_packages (
      user_id TEXT NOT NULL,
      package_id TEXT NOT NULL,
      PRIMARY KEY (user_id, package_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (package_id) REFERENCES packages(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS registered_events (
      user_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      PRIMARY KEY (user_id, event_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      read INTEGER NOT NULL DEFAULT 0,
      link TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS checkins (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      scanned_by TEXT NOT NULL,
      booking_id TEXT,
      qr_value TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (scanned_by) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS tournament_matches (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      round INTEGER NOT NULL,
      match_number INTEGER NOT NULL,
      player1_id TEXT,
      player2_id TEXT,
      player1_name TEXT,
      player2_name TEXT,
      player1_score INTEGER,
      player2_score INTEGER,
      winner_id TEXT,
      winner_name TEXT,
      scheduled_at TEXT,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS courts (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      name TEXT NOT NULL,
      surface TEXT NOT NULL DEFAULT 'clay',
      indoor INTEGER NOT NULL DEFAULT 0,
      has_lighting INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS booking_participants (
      booking_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_package_id TEXT,
      attendance TEXT,
      PRIMARY KEY (booking_id, user_id),
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rating_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      knltb_rating REAL,
      cic_rating REAL,
      notes TEXT,
      recorded_by TEXT,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id TEXT PRIMARY KEY,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      provider TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_name TEXT,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS event_waitlist (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_id, user_id),
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS player_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      coach_id TEXT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'technique',
      target_date TEXT,
      progress INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ladder_matches (
      id TEXT PRIMARY KEY,
      challenger_id TEXT NOT NULL,
      opponent_id TEXT NOT NULL,
      club_id TEXT,
      proposed_date TEXT,
      challenger_score INTEGER,
      opponent_score INTEGER,
      winner_id TEXT,
      elo_delta REAL,
      status TEXT NOT NULL DEFAULT 'pending',
      score_submitted_by TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT,
      FOREIGN KEY (challenger_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (opponent_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trial_requests (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      club_id TEXT,
      experience_level TEXT NOT NULL DEFAULT 'beginner',
      preferred_days TEXT NOT NULL DEFAULT '[]',
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      converted_user_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Aanmeldingen voor het Maéro-lidmaatschap (Priority / Gold / Platinum), via de website.
    -- Een manager keurt goed; dan krijgt het account met dit e-mailadres het niveau
    -- (of later, zodra er een account met dit e-mailadres wordt aangemaakt).
    CREATE TABLE IF NOT EXISTS membership_applications (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      tier TEXT NOT NULL,
      lang TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      user_id TEXT,
      decided_by TEXT,
      decided_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS drill_templates (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'technique',
      duration_minutes INTEGER NOT NULL DEFAULT 20,
      level TEXT NOT NULL DEFAULT 'all',
      description TEXT NOT NULL,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS family_links (
      parent_id TEXT NOT NULL,
      child_id TEXT NOT NULL,
      relationship TEXT NOT NULL DEFAULT 'parent',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (parent_id, child_id),
      FOREIGN KEY (parent_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (child_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'info',
      club_id TEXT,
      pinned INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS player_assessments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      coach_id TEXT,
      serve REAL NOT NULL DEFAULT 5,
      forehand REAL NOT NULL DEFAULT 5,
      backhand REAL NOT NULL DEFAULT 5,
      volley REAL NOT NULL DEFAULT 5,
      movement REAL NOT NULL DEFAULT 5,
      mental REAL NOT NULL DEFAULT 5,
      summary TEXT,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS stringing_orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      club_id TEXT,
      racket_model TEXT NOT NULL,
      string_type TEXT NOT NULL,
      tension_kg REAL NOT NULL DEFAULT 24,
      price REAL NOT NULL DEFAULT 25,
      status TEXT NOT NULL DEFAULT 'queued',
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS promo_codes (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      discount_type TEXT NOT NULL DEFAULT 'percent',
      discount_value REAL NOT NULL,
      max_uses INTEGER,
      uses_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS court_rentals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      club_id TEXT NOT NULL,
      court_id TEXT NOT NULL,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      duration INTEGER NOT NULL DEFAULT 60,
      price REAL NOT NULL DEFAULT 25,
      status TEXT NOT NULL DEFAULT 'confirmed',
      invoice_id TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS player_videos (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      coach_id TEXT,
      title TEXT NOT NULL,
      video_url TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'technique',
      timestamp_notes TEXT,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      division TEXT NOT NULL,
      club_id TEXT,
      captain_id TEXT,
      season TEXT NOT NULL DEFAULT 'Voorjaar 2026',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS team_members (
      team_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'player',
      PRIMARY KEY (team_id, user_id),
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS team_fixtures (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      match_date TEXT NOT NULL,
      match_time TEXT NOT NULL DEFAULT '10:00',
      opponent_team TEXT NOT NULL,
      is_home INTEGER NOT NULL DEFAULT 1,
      location TEXT,
      home_score INTEGER,
      away_score INTEGER,
      status TEXT NOT NULL DEFAULT 'scheduled',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS fixture_availability (
      fixture_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'available',
      note TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (fixture_id, user_id),
      FOREIGN KEY (fixture_id) REFERENCES team_fixtures(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS academy_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Two companies invoice through the portal: lessons (ABN AMRO) and sales (ING).
    -- Each has its own company details, bank, Incassant-ID, VAT rate and invoice series.
    CREATE TABLE IF NOT EXISTS billing_profiles (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      company_name TEXT NOT NULL DEFAULT '',
      company_address TEXT NOT NULL DEFAULT '',
      kvk_number TEXT NOT NULL DEFAULT '',
      vat_number TEXT NOT NULL DEFAULT '',
      iban TEXT NOT NULL DEFAULT '',
      sepa_creditor_id TEXT NOT NULL DEFAULT '',
      vat_rate REAL NOT NULL DEFAULT 21,
      invoice_footer TEXT NOT NULL DEFAULT '',
      invoice_prefix TEXT NOT NULL DEFAULT 'INV-',
      payment_term_days INTEGER NOT NULL DEFAULT 14,
      online_payments INTEGER NOT NULL DEFAULT 0,
      next_invoice_seq INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sepa_batches (
      id TEXT PRIMARY KEY,
      msg_id TEXT NOT NULL UNIQUE,
      collection_date TEXT NOT NULL,
      tx_count INTEGER NOT NULL,
      total REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'created',
      xml TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      confirmed_at TEXT
    );
  `)

  ensureColumn('bookings', 'court_id', 'TEXT')
  ensureColumn('bookings', 'lesson_type', "TEXT NOT NULL DEFAULT 'private'")
  ensureColumn('bookings', 'max_participants', 'INTEGER NOT NULL DEFAULT 1')
  ensureColumn('bookings', 'recurrence_group_id', 'TEXT')
  ensureColumn('bookings', 'coach_notes', 'TEXT')
  ensureColumn('bookings', 'attendance', 'TEXT')
  ensureColumn('bookings', 'reminder_sent', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn('bookings', 'drill_template_id', 'TEXT')
  ensureColumn('user_packages', 'low_credit_notified', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn('user_packages', 'auto_renewed', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn('packages', 'no_membership', 'INTEGER NOT NULL DEFAULT 0')
  // Lespakket-velden (cursusinformatie). Leeg = niet tonen.
  ensureColumn('packages', 'age_group', 'TEXT') // 'youth' (t/m 17) | 'adult' (18+)
  ensureColumn('packages', 'group_size', 'TEXT')
  ensureColumn('packages', 'weeks', 'INTEGER')
  ensureColumn('packages', 'location', 'TEXT')
  ensureColumn('packages', 'court_type', 'TEXT') // 'indoor' | 'outdoor'
  ensureColumn('packages', 'course_code', 'TEXT')
  ensureColumn('packages', 'lesson_time', 'TEXT')
  ensureColumn('packages', 'private_lesson', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn('packages', 'duo_lesson', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn('invoices', 'sepa_batch_id', 'TEXT')
  // Set when a mandate's first collection is confirmed: later ones are RCUR instead of FRST.
  ensureColumn('sepa_mandates', 'first_collected_at', 'TEXT')
  // Evidence of the debtor's consent: the exact mandate text, when, from where, by whom.
  ensureColumn('sepa_mandates', 'place', 'TEXT')
  ensureColumn('sepa_mandates', 'consent_text', 'TEXT')
  ensureColumn('sepa_mandates', 'consent_at', 'TEXT')
  ensureColumn('sepa_mandates', 'consent_ip', 'TEXT')
  ensureColumn('sepa_mandates', 'consent_user_id', 'TEXT')
  // 'one_off' (eenmalig) mandates cover exactly one invoice; 'recurring' (doorlopend) all of a company's.
  ensureColumn('sepa_mandates', 'mandate_type', "TEXT NOT NULL DEFAULT 'recurring'")
  ensureColumn('sepa_mandates', 'one_off_invoice_id', 'TEXT')
  ensureColumn('invoices', 'lines', 'TEXT') // JSON [{description, amount (incl. btw), vat_rate, vat_amount}]; NULL = single-line invoice
  ensureColumn('invoices', 'sepa_mandate_id', 'TEXT') // the mandate an invoice was collected under
  seedBillingProfiles()
  // Everything that existed before billing profiles belongs to the lessons company.
  for (const t of ['invoices', 'sepa_mandates', 'sepa_batches']) {
    ensureColumn(t, 'billing_profile_id', "TEXT NOT NULL DEFAULT 'lessons'")
  }
  if (ensureColumn('clubs', 'sort_order', 'INTEGER NOT NULL DEFAULT 0')) seedClubOrder()
  addClubOnce('club-heb-durf', 'T.V. Heb Durf', 'Sportpark 9, 1121 MS Landsmeer', 'heb durf', 'anonymus')
  renameVipTiersOnce()

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_bookings_date_coach ON bookings(date, coach_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_court_date ON bookings(court_id, date);
    CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
    CREATE INDEX IF NOT EXISTS idx_invoices_user_status ON invoices(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, read);
    CREATE INDEX IF NOT EXISTS idx_court_rentals_court_date ON court_rentals(court_id, date);
    CREATE INDEX IF NOT EXISTS idx_stringing_user_status ON stringing_orders(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_team_fixtures_team_date ON team_fixtures(team_id, match_date);
  `)
}

// The lessons profile starts from the single company profile that existed before.
function seedBillingProfiles() {
  const get = (k: string) =>
    ((db.prepare('SELECT value FROM academy_settings WHERE key = ?').get(k) as { value: string } | undefined)?.value || '')
  const insert = db.prepare(
    `INSERT OR IGNORE INTO billing_profiles
       (id, label, company_name, company_address, kvk_number, vat_number, iban, sepa_creditor_id, vat_rate, invoice_footer, invoice_prefix, payment_term_days, online_payments)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  insert.run('lessons', 'Lessen (ABN AMRO)', get('company_name') || 'CIC Tennis Academy', get('company_address'), get('kvk_number'),
    get('vat_number'), get('iban'), get('sepa_creditor_id'), 21, get('invoice_footer'), 'INV-', 14, 1)
  insert.run('sales', 'Verkoop (ING)', '', '', '', '', '', '', 9, '', 'VK-', 14, 0)
}

function ensureColumn(table: string, colName: string, colDef: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
  if (cols.some((c) => c.name === colName)) return false
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${colName} ${colDef}`)
  return true
}

// Adds one of the academy's clubs to the live portal, once (a flag in academy_settings), so that
// deleting or renaming it in the portal later is respected. Only where the academy's real clubs are
// (the club named in `before` exists); it gets the place just before that club in the website order.
function addClubOnce(flag: string, name: string, location: string, match: string, before: string) {
  const key = `seed:${flag}`
  if (db.prepare('SELECT 1 FROM academy_settings WHERE key = ?').get(key)) return
  const clubs = db.prepare('SELECT id, name, sort_order FROM clubs').all() as { id: string; name: string; sort_order: number }[]
  const next = clubs.find((c) => c.name.toLowerCase().includes(before))
  if (!next) return
  db.transaction(() => {
    if (!clubs.some((c) => c.name.toLowerCase().includes(match))) {
      const prev = Math.max(0, ...clubs.filter((c) => c.sort_order < next.sort_order).map((c) => c.sort_order))
      db.prepare('INSERT INTO clubs (id, name, location, sort_order) VALUES (?, ?, ?, ?)').run(
        crypto.randomUUID(), name, location, Math.floor((prev + next.sort_order) / 2) || next.sort_order - 1,
      )
    }
    db.prepare("INSERT INTO academy_settings (key, value, updated_at) VALUES (?, '1', datetime('now'))").run(key)
  })()
}

// VIP-niveaus heten Priority / Gold / Platinum (Maéro-lidmaatschap). Eenmalig de oude
// waarden omzetten: gold → platinum eerst, dan silver → gold, bronze → priority.
function renameVipTiersOnce() {
  const key = 'migrate:vip-tiers-maero'
  if (db.prepare('SELECT 1 FROM academy_settings WHERE key = ?').get(key)) return
  const steps: [string, string][] = [['gold', 'platinum'], ['silver', 'gold'], ['bronze', 'priority']]
  db.transaction(() => {
    for (const [from, to] of steps) {
      db.prepare('UPDATE users SET vip_tier = ? WHERE vip_tier = ?').run(to, from)
      db.prepare('UPDATE packages SET vip_tier_required = ? WHERE vip_tier_required = ?').run(to, from)
      db.prepare('UPDATE packages SET vip_tier_upgrade = ? WHERE vip_tier_upgrade = ?').run(to, from)
    }
    db.prepare("INSERT INTO academy_settings (key, value, updated_at) VALUES (?, '1', datetime('now'))").run(key)
  })()
}

// Runs once, when clubs.sort_order is first added: puts the academy's clubs in the
// order the website shows them, and adds LTC Anonymus Purmerend if it is missing.
// After this the order is managed in the portal (Clubs → Volgorde op website).
function seedClubOrder() {
  const order = ['tie-breakers', 'ddv', 'pst', 'west', 'zap', 'anonymus']
  const clubs = db.prepare('SELECT id, name FROM clubs').all() as { id: string; name: string }[]
  const tx = db.transaction(() => {
    const isReal = clubs.some((c) => order.some((o) => c.name.toLowerCase().includes(o)))
    if (isReal && !clubs.some((c) => c.name.toLowerCase().includes('anonymus'))) {
      const id = crypto.randomUUID()
      db.prepare('INSERT INTO clubs (id, name, location) VALUES (?, ?, ?)').run(id, 'LTC Anonymus Purmerend', 'Purmerend')
      clubs.push({ id, name: 'LTC Anonymus Purmerend' })
    }
    const set = db.prepare('UPDATE clubs SET sort_order = ? WHERE id = ?')
    for (const c of clubs) {
      const rank = order.findIndex((o) => c.name.toLowerCase().includes(o))
      set.run(rank === -1 ? 100 : (rank + 1) * 10, c.id)
    }
  })
  tx()
}

export function migratePlaintextPasswords() {
  const rows = db
    .prepare("SELECT id, password_hash FROM users WHERE password_hash NOT LIKE 'scrypt$%'")
    .all() as { id: string; password_hash: string }[]
  if (rows.length === 0) return
  const update = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
  const tx = db.transaction(() => {
    for (const row of rows) {
      update.run(hashPassword(row.password_hash || 'demo123'), row.id)
    }
  })
  tx()
  console.log(`🔐 Migrated ${rows.length} plaintext password(s) to scrypt hashes`)
}

export function getAcademySetting(key: string): string {
  try {
    const row = db
      .prepare('SELECT value FROM academy_settings WHERE key = ?')
      .get(key) as { value: string } | undefined
    return row?.value ?? ''
  } catch {
    return ''
  }
}

export function setAcademySetting(key: string, value: string): void {
  const trimmed = String(value ?? '').trim()
  if (!trimmed) {
    db.prepare('DELETE FROM academy_settings WHERE key = ?').run(key)
    return
  }
  db.prepare(
    `INSERT INTO academy_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  ).run(key, trimmed)
}

export function getAllAcademySettings(): Record<string, string> {
  try {
    const rows = db.prepare('SELECT key, value FROM academy_settings').all() as {
      key: string
      value: string
    }[]
    const out: Record<string, string> = {}
    for (const r of rows) out[r.key] = r.value
    return out
  } catch {
    return {}
  }
}
