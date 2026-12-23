import crypto from 'node:crypto'
import db from './db.js'
import { hashPassword } from './auth.js'

function seedNotificationsAndAvailability() {
  const notifCount = db.prepare('SELECT COUNT(*) as c FROM notifications').get() as { c: number }
  if (notifCount.c === 0) {
    const existingUsers = new Set(
      (db.prepare('SELECT id FROM users').all() as { id: string }[]).map((u) => u.id),
    )
    const insertNotif = db.prepare(`
      INSERT INTO notifications (id, user_id, title, message, type, read, link, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const seedNotifs: [string, string, string, string, string, number, string, string][] = [
      ['n-1', '1', 'Nieuwe lesaanvraag', 'Jan Smit heeft een les aangevraagd bij Pieter de Coach.', 'booking', 0, '/calendar', '2026-03-20T10:00:00'],
      ['n-2', '1', 'Voorjaarstoernooi 2026', 'Er zijn al 28 inschrijvingen voor het Voorjaarstoernooi.', 'event', 0, '/events', '2026-03-19T14:30:00'],
      ['n-3', '2', 'Bevestigde les', 'Je les met Maria Speler staat ingepland om 10:00.', 'booking', 0, '/calendar', '2026-03-20T09:00:00'],
      ['n-4', '3', 'Boeking bevestigd', 'Je les bij TC Amsterdam is bevestigd door Pieter de Coach.', 'booking', 0, '/calendar', '2026-03-20T10:00:00'],
      ['n-5', '3', 'Nieuw evenement', 'Voorjaarstoernooi 2026 is nu open voor registratie.', 'event', 0, '/events', '2026-03-19T14:30:00'],
      ['n-6', '3', 'Factuur betaald', 'Factuur CIC-2026-001 (€250,00) is voldaan.', 'invoice', 1, '/billing', '2026-03-18T09:00:00'],
      ['n-7', '4', 'Maandoverzicht gereed', 'Bekijk de actuele financiële rapportages van alle clubs.', 'info', 0, '/reports', '2026-03-20T08:00:00'],
    ]
    for (const n of seedNotifs) {
      if (existingUsers.has(n[1])) {
        insertNotif.run(...n)
      }
    }
  }

  const availCount = db.prepare('SELECT COUNT(*) as c FROM coach_availability').get() as { c: number }
  if (availCount.c === 0) {
    const existingUsers = new Set(
      (db.prepare('SELECT id FROM users').all() as { id: string }[]).map((u) => u.id),
    )
    const insertAvail = db.prepare(`
      INSERT INTO coach_availability (id, coach_id, day_of_week, start_time, end_time)
      VALUES (?, ?, ?, ?, ?)
    `)
    const seedAvail: [string, string, string, string, string][] = [
      ['ca-1', '2', 'Ma', '09:00', '17:00'],
      ['ca-2', '2', 'Wo', '09:00', '17:00'],
      ['ca-3', '2', 'Vr', '09:00', '17:00'],
      ['ca-4', '6', 'Di', '10:00', '18:00'],
      ['ca-5', '6', 'Do', '10:00', '18:00'],
      ['ca-6', '9', 'Ma', '13:00', '21:00'],
      ['ca-7', '9', 'Za', '09:00', '16:00'],
    ]
    for (const a of seedAvail) {
      if (existingUsers.has(a[1])) {
        insertAvail.run(...a)
      }
    }
  }
}

function seedCourtsAndRatings() {
  const courtCount = db.prepare('SELECT COUNT(*) as c FROM courts').get() as { c: number }
  if (courtCount.c === 0) {
    const existingClubs = new Set(
      (db.prepare('SELECT id FROM clubs').all() as { id: string }[]).map((c) => c.id),
    )
    const ins = db.prepare(
      'INSERT INTO courts (id, club_id, name, surface, indoor, has_lighting, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    const courts: [string, string, string, string, number, number, string][] = [
      ['ct-1-1', '1', 'Baan 1', 'clay', 0, 1, 'active'],
      ['ct-1-2', '1', 'Baan 2', 'clay', 0, 1, 'active'],
      ['ct-1-3', '1', 'Baan 3', 'clay', 0, 1, 'active'],
      ['ct-1-4', '1', 'Baan 4', 'clay', 0, 1, 'active'],
      ['ct-1-5', '1', 'Baan 5 (Indoor)', 'hardcourt', 1, 1, 'active'],
      ['ct-1-6', '1', 'Baan 6 (Indoor)', 'hardcourt', 1, 1, 'active'],
      ['ct-2-1', '2', 'Baan 1', 'clay', 0, 1, 'active'],
      ['ct-2-2', '2', 'Baan 2', 'clay', 0, 1, 'active'],
      ['ct-2-3', '2', 'Baan 3', 'clay', 0, 1, 'active'],
      ['ct-2-4', '2', 'Baan 4', 'clay', 0, 1, 'active'],
      ['ct-2-5', '2', 'Baan 5', 'clay', 0, 1, 'active'],
      ['ct-2-6', '2', 'Baan 6', 'clay', 0, 1, 'active'],
      ['ct-2-7', '2', 'Baan 7 (Indoor)', 'hardcourt', 1, 1, 'active'],
      ['ct-2-8', '2', 'Baan 8 (Indoor)', 'hardcourt', 1, 1, 'active'],
      ['ct-3-1', '3', 'Baan 1', 'clay', 0, 1, 'active'],
      ['ct-3-2', '3', 'Baan 2', 'clay', 0, 1, 'active'],
      ['ct-3-3', '3', 'Baan 3', 'clay', 0, 0, 'active'],
      ['ct-3-4', '3', 'Baan 4', 'clay', 0, 0, 'active'],
    ]
    for (const c of courts) {
      if (existingClubs.has(c[1])) ins.run(...c)
    }
  }

  const ratingCount = db.prepare('SELECT COUNT(*) as c FROM rating_history').get() as { c: number }
  if (ratingCount.c === 0) {
    const existingUsers = new Set(
      (db.prepare('SELECT id FROM users').all() as { id: string }[]).map((u) => u.id),
    )
    const ins = db.prepare(
      'INSERT INTO rating_history (id, user_id, knltb_rating, cic_rating, notes, recorded_by, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    const history: [string, string, number, number, string, string, string][] = [
      ['rh-1', '3', 5.8, 5.2, 'Startmeting voorjaarsblok', '2', '2026-01-10T10:00:00'],
      ['rh-2', '3', 5.4, 5.6, 'Constantere forehand en service', '2', '2026-02-15T10:00:00'],
      ['rh-3', '3', 5.0, 6.0, 'Sterke toernooiresultaten', '2', '2026-03-15T10:00:00'],
      ['rh-4', '5', 6.5, 6.5, 'Eerste evaluatie', '2', '2026-01-20T14:00:00'],
      ['rh-5', '5', 6.0, 7.0, 'Goede netspel progressie', '2', '2026-03-01T14:00:00'],
    ]
    for (const h of history) {
      if (existingUsers.has(h[1])) ins.run(...h)
    }
  } else {
    // Align any previously seeded CIC history values with the 1 -> 10 (higher = stronger) scale
    db.prepare("UPDATE rating_history SET cic_rating = 5.2 WHERE id = 'rh-1' AND cic_rating = 6.8").run()
    db.prepare("UPDATE rating_history SET cic_rating = 5.6 WHERE id = 'rh-2' AND cic_rating = 6.4").run()
    db.prepare("UPDATE rating_history SET cic_rating = 6.5 WHERE id = 'rh-4' AND cic_rating = 7.5").run()
  }

  const goalCount = db.prepare('SELECT COUNT(*) as c FROM player_goals').get() as { c: number }
  if (goalCount.c === 0) {
    const existingUsers = new Set(
      (db.prepare('SELECT id FROM users').all() as { id: string }[]).map((u) => u.id),
    )
    const insGoal = db.prepare(
      `INSERT INTO player_goals (id, user_id, coach_id, title, category, target_date, progress, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    const goals: [string, string, string, string, string, string, number, string, string][] = [
      ['pg-1', '3', '2', 'Tweede service met topspin onder druk', 'technique', '2026-06-30', 65, 'active', 'Focus op consistente balopgooi en polsrotatie'],
      ['pg-2', '3', '2', 'Netspel en volley-afwerking na approach', 'tactics', '2026-07-15', 40, 'active', 'Split-step op het moment van tegenstanders contact'],
      ['pg-3', '5', '2', 'Backhand cross-court consistentie', 'matchplay', '2026-06-01', 100, 'completed', 'Doel behaald in voorjaarstoernooi'],
    ]
    for (const g of goals) {
      if (existingUsers.has(g[1])) insGoal.run(...g)
    }
  }

  const ladderCount = db.prepare('SELECT COUNT(*) as c FROM ladder_matches').get() as { c: number }
  if (ladderCount.c === 0) {
    const existingUsers = new Set(
      (db.prepare('SELECT id FROM users').all() as { id: string }[]).map((u) => u.id),
    )
    const insLadder = db.prepare(
      `INSERT INTO ladder_matches
       (id, challenger_id, opponent_id, club_id, proposed_date, challenger_score, opponent_score, winner_id, elo_delta, status, score_submitted_by, notes, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    const ladderSeed: [
      string,
      string,
      string,
      string,
      string,
      number | null,
      number | null,
      string | null,
      number | null,
      string,
      string | null,
      string,
      string,
      string | null,
    ][] = [
      ['lm-1', '3', '7', '1', '2026-03-10', 6, 4, '3', 0.17, 'confirmed', '3', 'Sterke rally’s op gravel', '2026-03-08T12:00:00', '2026-03-10T18:00:00'],
      ['lm-2', '5', '3', '1', '2026-03-18', 6, 3, '5', 0.10, 'confirmed', '5', 'Goede service van Jan', '2026-03-16T10:00:00', '2026-03-18T19:00:00'],
      ['lm-3', '7', '3', '1', '2026-12-15', null, null, null, null, 'pending', null, 'Zin in een rematch?', '2026-03-20T09:00:00', null],
    ]
    for (const m of ladderSeed) {
      if (existingUsers.has(m[1]) && existingUsers.has(m[2])) insLadder.run(...m)
    }
  }

  const trialCount = db.prepare('SELECT COUNT(*) as c FROM trial_requests').get() as { c: number }
  if (trialCount.c === 0) {
    const insTrial = db.prepare(
      `INSERT INTO trial_requests (id, full_name, email, phone, club_id, experience_level, preferred_days, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    insTrial.run(
      'tr-1',
      'Sanne de Groot',
      'sanne.degroot@voorbeeld.nl',
      '+31 6 44332211',
      '1',
      'beginner',
      '["Di","Do"]',
      'Nog nooit op gravel gespeeld, wil graag starten.',
      'pending',
    )
    insTrial.run(
      'tr-2',
      'Bram Vermeer',
      'bram.vermeer@voorbeeld.nl',
      '+31 6 99887766',
      '2',
      'intermediate',
      '["Za","Zo"]',
      'Speel al 2 jaar recreatief, interesse in 10-lessenpakket.',
      'contacted',
    )
  }

  const drillCount = db.prepare('SELECT COUNT(*) as c FROM drill_templates').get() as { c: number }
  if (drillCount.c === 0) {
    const insDrill = db.prepare(
      `INSERT INTO drill_templates (id, title, category, duration_minutes, level, description, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    insDrill.run(
      'dt-1',
      'Service + Plus-One Forehand',
      'technique',
      20,
      'intermediate',
      '1e service op de T gevolgd door offensieve inside-out forehand op de korte return.',
      '2',
    )
    insDrill.run(
      'dt-2',
      'Baseline Cross-Court Consistentie',
      'tactics',
      25,
      'all',
      '20 ballen achter elkaar diep achter de servicelijn met ruime marge boven het net.',
      '2',
    )
    insDrill.run(
      'dt-3',
      'Approach & Volley Afwerking',
      'tactics',
      20,
      'intermediate',
      'Korte bal aanvallen down-the-line, split-step op de servicelijn en volley open hoek.',
      '6',
    )
    insDrill.run(
      'dt-4',
      'Tiebreak Druktraining',
      'matchplay',
      15,
      'advanced',
      'Start op 4-4 in tiebreak, focus op 1e service percentage en tweede bal discipline.',
      '2',
    )
  }

  const famCount = db.prepare('SELECT COUNT(*) as c FROM family_links').get() as { c: number }
  if (famCount.c === 0) {
    const maria = db.prepare("SELECT id FROM users WHERE id = '3'").get()
    const emma = db.prepare("SELECT id FROM users WHERE id = '10'").get()
    if (maria && emma) {
      db.prepare("INSERT OR IGNORE INTO family_links (parent_id, child_id, relationship) VALUES ('3', '10', 'parent')").run()
    }
  }

  const annCount = db.prepare('SELECT COUNT(*) as c FROM announcements').get() as { c: number }
  if (annCount.c === 0) {
    const insAnn = db.prepare(
      `INSERT INTO announcements (id, title, body, priority, club_id, pinned, active, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
    )
    insAnn.run(
      'ann-1',
      'Voorjaarstoernooi 2026 — Inschrijving geopend!',
      'Schrijf je voor 15 april in via Evenementen voor het jaarlijkse CIC open clubtoernooi.',
      'info',
      null,
      1,
      '1',
    )
    insAnn.run(
      'ann-2',
      'Baanonderhoud TC Amsterdam dinsdag 08:00–10:00',
      'Baan 1 en 2 krijgen dinsdagochtend nieuw gravelonderhoud. Indoor banen blijven beschikbaar.',
      'warning',
      '1',
      1,
      '1',
    )
  }

  const assessCount = db.prepare('SELECT COUNT(*) as c FROM player_assessments').get() as { c: number }
  if (assessCount.c === 0) {
    const existingUsers = new Set(
      (db.prepare('SELECT id FROM users').all() as { id: string }[]).map((u) => u.id),
    )
    const insAssess = db.prepare(
      `INSERT INTO player_assessments (id, user_id, coach_id, serve, forehand, backhand, volley, movement, mental, summary, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    if (existingUsers.has('3')) {
      insAssess.run('pa-1', '3', '2', 6, 6.5, 5.5, 5, 6.5, 6, 'Startmeting voorjaarsblok', '2026-01-15T10:00:00')
      insAssess.run('pa-2', '3', '2', 7, 7.5, 6.5, 6, 7.5, 7, 'Sterke vooruitgang op service en forehand diepte', '2026-03-15T10:00:00')
    }
    if (existingUsers.has('10')) {
      insAssess.run('pa-3', '10', '2', 5.5, 6, 5, 5, 7, 6.5, 'Goede voetenwerk basis', '2026-03-10T14:00:00')
    }
  }

  const stringCount = db.prepare('SELECT COUNT(*) as c FROM stringing_orders').get() as { c: number }
  if (stringCount.c === 0) {
    const existingUsers = new Set(
      (db.prepare('SELECT id FROM users').all() as { id: string }[]).map((u) => u.id),
    )
    const insString = db.prepare(
      `INSERT INTO stringing_orders (id, user_id, club_id, racket_model, string_type, tension_kg, price, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    if (existingUsers.has('3')) {
      insString.run('so-1', '3', '1', 'Babolat Pure Aero 98', 'Babolat RPM Blast 1.25', 24.5, 27.5, 'ready', 'Nieuwe grip erbij')
    }
    if (existingUsers.has('5')) {
      insString.run('so-2', '5', '1', 'Wilson Blade 98 v9', 'Luxilon ALU Power 1.25', 23.5, 30, 'queued', 'Voor vrijdag competitie')
    }
  }

  const promoCount = db.prepare('SELECT COUNT(*) as c FROM promo_codes').get() as { c: number }
  if (promoCount.c === 0) {
    const insPromo = db.prepare(
      `INSERT INTO promo_codes (id, code, discount_type, discount_value, max_uses, uses_count, active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
    )
    insPromo.run('pc-1', 'ZOMER15', 'percent', 15, 100, 3)
    insPromo.run('pc-2', 'WELKOM25', 'fixed', 25, 50, 1)
  }

  const rentalCount = db.prepare('SELECT COUNT(*) as c FROM court_rentals').get() as { c: number }
  if (rentalCount.c === 0) {
    const maria = db.prepare("SELECT id FROM users WHERE id = '3'").get()
    const court = db.prepare("SELECT id FROM courts WHERE id = 'ct-1-1'").get()
    if (maria && court) {
      db.prepare(
        `INSERT INTO court_rentals (id, user_id, club_id, court_id, date, start_time, end_time, duration, price, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run('cr-1', '3', '1', 'ct-1-1', '2026-04-12', '14:00', '15:00', 60, 25, 'confirmed', 'Vrij spelen met dubbelpartner')
    }
  }

  const videoCount = db.prepare('SELECT COUNT(*) as c FROM player_videos').get() as { c: number }
  if (videoCount.c === 0) {
    const maria = db.prepare("SELECT id FROM users WHERE id = '3'").get()
    if (maria) {
      const insVid = db.prepare(
        `INSERT INTO player_videos (id, user_id, coach_id, title, video_url, category, timestamp_notes, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      insVid.run(
        'pv-1',
        '3',
        '2',
        'Service toss & trophy position',
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        'serve',
        '0:18 goede kniebuiging, 0:42 toss iets verder voor het lichaam',
        '2026-03-14T11:00:00',
      )
      insVid.run(
        'pv-2',
        '3',
        '2',
        'Forehand topspin rally analyse',
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        'technique',
        '0:10 vroege voorbereiding, 0:35 volledige follow-through',
        '2026-03-18T15:30:00',
      )
    }
  }

  const teamCount = db.prepare('SELECT COUNT(*) as c FROM teams').get() as { c: number }
  if (teamCount.c === 0) {
    const existingUsers = new Set(
      (db.prepare('SELECT id FROM users').all() as { id: string }[]).map((u) => u.id),
    )
    const insTeam = db.prepare(
      `INSERT INTO teams (id, name, division, club_id, captain_id, season)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    insTeam.run('team-1', 'TC Amsterdam Heren 1', '2e Klasse Zondag', '1', '5', 'Voorjaar 2026')
    insTeam.run('team-2', 'TC Amsterdam Gemengd 1', '3e Klasse Zaterdag', '1', '3', 'Voorjaar 2026')

    const insMember = db.prepare(
      'INSERT OR IGNORE INTO team_members (team_id, user_id, role) VALUES (?, ?, ?)',
    )
    for (const [tid, uid, role] of [
      ['team-1', '5', 'captain'],
      ['team-1', '3', 'player'],
      ['team-1', '7', 'player'],
      ['team-2', '3', 'captain'],
      ['team-2', '7', 'player'],
      ['team-2', '10', 'player'],
    ]) {
      if (existingUsers.has(uid)) insMember.run(tid, uid, role)
    }

    const insFix = db.prepare(
      `INSERT INTO team_fixtures (id, team_id, match_date, match_time, opponent_team, is_home, location, home_score, away_score, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    insFix.run('fix-1', 'team-1', '2026-03-22', '10:00', 'TC Hilversum 2', 1, 'TC Amsterdam', 4, 2, 'completed')
    insFix.run('fix-2', 'team-1', '2026-04-12', '10:00', 'ALTC DDV 1', 0, 'ALTC DDV Amstelveen', null, null, 'scheduled')
    insFix.run('fix-3', 'team-2', '2026-04-11', '13:00', 'LTC Amstelpark 3', 1, 'TC Amsterdam', null, null, 'scheduled')

    const insAvail = db.prepare(
      'INSERT OR IGNORE INTO fixture_availability (fixture_id, user_id, status, note) VALUES (?, ?, ?, ?)',
    )
    const availSeeds: [string, string, string, string | null][] = [
      ['fix-2', '5', 'available', 'Hele dag beschikbaar'],
      ['fix-2', '3', 'reserve', 'Alleen dubbel'],
      ['fix-3', '3', 'available', null],
      ['fix-3', '7', 'available', null],
    ]
    for (const [fid, uid, status, note] of availSeeds) {
      if (existingUsers.has(uid)) insAvail.run(fid, uid, status, note)
    }
  }
}

export function seedDatabase() {
  const count = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }

  if (process.env.SEED_DEMO === '0') {
    if (count.c === 0 && process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
      const adminId = crypto.randomUUID()
      const adminEmail = process.env.ADMIN_EMAIL.trim().toLowerCase()
      const adminName = (process.env.ADMIN_NAME || 'Academy Owner').trim()
      const adminHash = hashPassword(process.env.ADMIN_PASSWORD)
      db.prepare(
        `INSERT INTO users (id, email, full_name, password_hash, role, vip_tier, is_active, created_at)
         VALUES (?, ?, ?, ?, 'owner', 'platinum', 1, datetime('now'))`,
      ).run(adminId, adminEmail, adminName, adminHash)
      console.log(`✅ Production owner bootstrapped: ${adminEmail}`)
    }
    return
  }

  // Only seed core demo rows if users table is empty
  if (count.c > 0) {
    seedNotificationsAndAvailability()
    seedCourtsAndRatings()
    return
  }

  console.log('🌱 Seeding database with demo data...')

  // ─── Users ─────────────────────────────────────────────────────────────────
  const defaultHash = hashPassword('demo123')
  const insertUser = db.prepare(`
    INSERT INTO users (id, email, full_name, password_hash, phone, role, vip_tier, knltb_rating, cic_rating, is_active, created_at, last_login)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  const users = [
    ['1', 'manager@cic.nl', 'Jan de Manager', defaultHash, '+31 6 12345678', 'manager', 'platinum', 8.5, 9.0, 1, '2025-01-01', '2026-03-15'],
    ['2', 'coach@cic.nl', 'Pieter de Coach', defaultHash, '+31 6 87654321', 'coach', 'gold', 7.0, 8.0, 1, '2025-06-15', '2026-03-15'],
    ['3', 'speler@cic.nl', 'Maria Speler', defaultHash, '+31 6 11112222', 'trainee', 'priority', 5.0, 6.0, 1, '2025-09-01', '2026-03-14'],
    ['4', 'owner@cic.nl', 'Karel Eigenaar', defaultHash, null, 'owner', 'platinum', null, null, 1, '2025-01-01', '2026-03-15'],
    ['5', 'jan@voorbeeld.nl', 'Jan Smit', defaultHash, null, 'trainee', 'platinum', 6.0, 7.0, 1, '2025-09-01', '2026-03-15'],
    ['6', 'sarah@cic.nl', 'Sarah Tennisser', defaultHash, null, 'coach', 'standard', 7.5, 8.5, 1, '2025-07-01', null],
    ['7', 'lisa@voorbeeld.nl', 'Lisa de Vries', defaultHash, null, 'trainee', 'gold', 4.5, 5.5, 1, '2025-11-01', '2026-03-14'],
    ['8', 'tom@voorbeeld.nl', 'Tom Bakker', defaultHash, null, 'trainee', 'priority', 3.0, 4.0, 0, '2025-12-15', null],
    ['9', 'mark@cic.nl', 'Mark van Berg', defaultHash, null, 'coach', 'standard', 6.5, 7.5, 1, '2025-08-20', '2026-03-13'],
    ['10', 'emma@voorbeeld.nl', 'Emma Jansen', defaultHash, null, 'trainee', 'standard', 3.5, 4.5, 1, '2026-01-10', '2026-03-12'],
  ]
  for (const u of users) insertUser.run(...u)

  // ─── Clubs ─────────────────────────────────────────────────────────────────
  const insertClub = db.prepare(`
    INSERT INTO clubs (id, name, location, courts_day, courts_evening, facilities, hourly_rate, evening_rate, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  insertClub.run('1', 'TC Amsterdam', 'Amstelpark 10, Amsterdam', 6, 4, '["Kleedkamers","Parkeren","Restaurant","Pro Shop"]', 25, 35, '2025-01-01')
  insertClub.run('2', 'TC Rotterdam', 'Kralingse Plas 5, Rotterdam', 8, 6, '["Kleedkamers","Parkeren","Fitness"]', 30, 40, '2025-03-01')
  insertClub.run('3', 'TC Den Haag', 'Zuiderpark 12, Den Haag', 4, 2, '["Kleedkamers","Parkeren"]', 22, 30, '2025-06-01')

  // ─── User-Club Assignments ─────────────────────────────────────────────────
  const insertAssignment = db.prepare('INSERT INTO user_club_assignments (user_id, club_id) VALUES (?, ?)')
  const assignments: [string, string][] = [
    ['1', '1'], ['1', '2'], ['1', '3'],  // Manager: all clubs
    ['2', '1'], ['2', '2'],              // Coach Pieter: Amsterdam, Rotterdam
    ['3', '1'],                           // Speler Maria: Amsterdam
    ['4', '1'], ['4', '2'], ['4', '3'],  // Owner: all clubs
    ['5', '1'],                           // Jan Smit: Amsterdam
    ['6', '1'],                           // Sarah: Amsterdam
    ['7', '1'],                           // Lisa: Amsterdam
    ['8', '2'],                           // Tom: Rotterdam
    ['9', '2'],                           // Mark: Rotterdam
    ['10', '1'],                          // Emma: Amsterdam
  ]
  for (const a of assignments) insertAssignment.run(...a)

  // ─── Packages ──────────────────────────────────────────────────────────────
  const insertPkg = db.prepare(`
    INSERT INTO packages (id, name, description, price, lessons, validity_days, lesson_duration, available_days, available_times, package_type, club_id, vip_tier_required, vip_tier_upgrade, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `)
  insertPkg.run('1', 'Basis Pakket', '10 privélessen voor beginners. Ideaal om de basistechnieken te leren.', 250, 10, 90, 60, '["Ma","Wo","Vr"]', '["09:00-12:00"]', 'one_time', '1', null, null, '2025-01-01')
  insertPkg.run('2', 'Plus Pakket', '20 privélessen voor gevorderde spelers met uitgebreide begeleiding.', 450, 20, 120, 60, '["Ma","Di","Wo","Do","Vr"]', '["09:00-17:00"]', 'one_time', '1', null, 'priority', '2025-01-01')
  insertPkg.run('3', 'Premium Pakket', '40 lessen met persoonlijk trainingsplan en wedstrijdvoorbereiding.', 800, 40, 180, 90, '["Ma","Di","Wo","Do","Vr","Za"]', '["08:00-20:00"]', 'one_time', '2', 'priority', 'gold', '2025-01-01')
  insertPkg.run('4', 'Maandelijks Onbeperkt', 'Onbeperkt lessen per maand. De ultieme keuze voor serieuze spelers.', 199, 99, 30, 60, '["Ma","Di","Wo","Do","Vr","Za","Zo"]', '["07:00-22:00"]', 'recurring', '1', 'gold', 'platinum', '2025-01-01')

  // ─── Bookings ──────────────────────────────────────────────────────────────
  const insertBooking = db.prepare(`
    INSERT INTO bookings (id, user_id, coach_id, club_id, date, start_time, end_time, duration, status, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  insertBooking.run('1', '3', '2', '1', '2026-03-20', '10:00', '11:00', 60, 'confirmed', 'Focus op forehand', '2026-03-15')
  insertBooking.run('2', '5', '2', '1', '2026-03-20', '14:00', '15:00', 60, 'pending', null, '2026-03-16')
  insertBooking.run('3', '7', '6', '2', '2026-03-21', '09:00', '10:30', 90, 'confirmed', null, '2026-03-17')
  insertBooking.run('4', '8', '2', '1', '2026-03-22', '16:00', '17:00', 60, 'completed', null, '2026-03-18')

  // ─── Events ────────────────────────────────────────────────────────────────
  const insertEvent = db.prepare(`
    INSERT INTO events (id, title, description, event_type, date, start_time, end_time, location, club_id, capacity, registered_count, ticket_price, member_discount, divisions, entry_requirements, junior_only, vip_only, status, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  insertEvent.run('1', 'Voorjaarstoernooi 2026', 'Het jaarlijkse CIC voorjaarstoernooi met spelers van alle niveaus.', 'tournament', '2026-04-15', '09:00', '18:00', 'TC Amsterdam', '1', 64, 28, 35, 20, '["Heren Enkel","Dames Enkel","Heren Dubbel","Gemengd Dubbel"]', 'Minimaal KNLTB rating 6.0', 0, 0, 'open', '1', '2026-01-15')
  insertEvent.run('2', 'Masterclass Serve & Volley', 'Intensieve masterclass met focus op serve en volley technieken.', 'masterclass', '2026-04-05', '10:00', '13:00', 'TC Rotterdam', '2', 16, 12, 45, 15, '["Alle niveaus"]', null, 0, 0, 'open', '2', '2026-02-01')
  insertEvent.run('3', 'Junior Tennis Clinic', 'Speciale clinic voor jeugdspelers (8-16 jaar).', 'clinic', '2026-04-20', '10:00', '15:00', 'TC Den Haag', '3', 24, 18, 15, 0, '["8-12 jaar","13-16 jaar"]', 'Leeftijd 8-16 jaar', 1, 0, 'open', '1', '2026-02-15')
  insertEvent.run('4', 'VIP Tennis Gala', 'Exclusief tennisevenement voor VIP-leden met diner en demo wedstrijden.', 'social', '2026-05-10', '17:00', '23:00', 'TC Amsterdam', '1', 80, 0, 75, 30, '[]', null, 0, 1, 'draft', '4', '2026-03-01')

  // ─── Invoices ──────────────────────────────────────────────────────────────
  const insertInvoice = db.prepare(`
    INSERT INTO invoices (id, invoice_number, user_id, amount, vat_amount, description, status, due_date, paid_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  insertInvoice.run('1', 'CIC-2026-001', '3', 250, 52.5, 'Basis Pakket - 10 lessen', 'paid', '2026-03-15', '2026-03-10', '2026-02-15')
  insertInvoice.run('2', 'CIC-2026-002', '5', 450, 94.5, 'Plus Pakket - 20 lessen', 'sent', '2026-04-01', null, '2026-03-01')
  insertInvoice.run('3', 'CIC-2026-003', '7', 35, 7.35, 'Voorjaarstoernooi 2026 - Inschrijving', 'paid', '2026-04-10', '2026-03-20', '2026-03-15')

  // ─── Transactions ──────────────────────────────────────────────────────────
  const insertTx = db.prepare(`
    INSERT INTO transactions (id, user_id, amount, type, description, category, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  insertTx.run('1', '3', 250, 'income', 'Basis Pakket aankoop (SEPA)', 'package', '2026-03-10')
  insertTx.run('2', '5', 450, 'income', 'Plus Pakket aankoop (SEPA)', 'package', '2026-03-01')
  insertTx.run('3', '7', 35, 'income', 'Voorjaarstoernooi inschrijving', 'event', '2026-03-20')
  insertTx.run('4', '2', -350, 'expense', 'Coach uitbetaling - Maart 2026', 'payout', '2026-03-15')

  // ─── SEPA Mandates ─────────────────────────────────────────────────────────
  const insertMandate = db.prepare(`
    INSERT INTO sepa_mandates (id, user_id, iban, account_holder, status, created_at, approved_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  insertMandate.run('1', '3', 'NL91ABNA0417164300', 'M. Speler', 'active', '2025-10-01', '2025-10-02')
  insertMandate.run('2', '5', 'NL39RABO0300065264', 'J. Smit', 'active', '2025-11-15', '2025-11-16')
  insertMandate.run('3', '8', 'NL18INGB0000002222', 'T. Bakker', 'pending', '2026-03-01', null)

  // ─── Coach Payouts ─────────────────────────────────────────────────────────
  const insertPayout = db.prepare(`
    INSERT INTO coach_payouts (id, coach_id, amount, status, period_start, period_end, lessons_count, requested_at, processed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  insertPayout.run('1', '2', 1200, 'paid', '2026-02-01', '2026-02-28', 24, '2026-03-01', '2026-03-05')
  insertPayout.run('2', '2', 1050, 'approved', '2026-03-01', '2026-03-31', 21, '2026-03-15', null)
  insertPayout.run('3', '6', 800, 'pending', '2026-03-01', '2026-03-31', 16, '2026-03-15', null)

  // ─── User Payment Methods ──────────────────────────────────────────────────
  const insertPayMethod = db.prepare('INSERT INTO user_payment_methods (user_id, method) VALUES (?, ?)')
  insertPayMethod.run('1', 'sepa')
  insertPayMethod.run('1', 'wero')
  insertPayMethod.run('2', 'sepa')
  insertPayMethod.run('3', 'sepa')
  insertPayMethod.run('5', 'sepa')
  insertPayMethod.run('7', 'sepa')

  // ─── User Packages ─────────────────────────────────────────────────────────
  const insertUserPkg = db.prepare(`
    INSERT INTO user_packages (id, user_id, package_id, lessons_remaining, lessons_total, expires_at, purchased_at, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `)
  insertUserPkg.run('1', '3', '1', 7, 10, '2026-06-10', '2026-03-10')
  insertUserPkg.run('2', '5', '2', 20, 20, '2026-07-01', '2026-03-01')

  // ─── Chat Conversations & Messages ─────────────────────────────────────────
  const insertConv = db.prepare('INSERT INTO chat_conversations (id, type, name, created_at) VALUES (?, ?, ?, ?)')
  insertConv.run('1', 'direct', null, '2026-03-01')
  insertConv.run('2', 'direct', null, '2026-03-05')
  insertConv.run('3', 'group', 'TC Amsterdam Team', '2026-02-01')

  const insertParticipant = db.prepare('INSERT INTO chat_participants (conversation_id, user_id) VALUES (?, ?)')
  insertParticipant.run('1', '1')
  insertParticipant.run('1', '2')
  insertParticipant.run('2', '1')
  insertParticipant.run('2', '3')
  insertParticipant.run('3', '1')
  insertParticipant.run('3', '2')
  insertParticipant.run('3', '6')

  const insertMsg = db.prepare('INSERT INTO chat_messages (id, conversation_id, sender_id, content, type, read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
  insertMsg.run('1', '1', '2', 'Hoi Jan, de planning voor volgende week staat klaar.', 'text', 1, '2026-03-18T10:00:00')
  insertMsg.run('2', '1', '1', 'Top! Ik zal het even bekijken.', 'text', 1, '2026-03-18T10:05:00')
  insertMsg.run('3', '2', '3', 'Kan ik mijn les van donderdag verzetten?', 'text', 1, '2026-03-19T14:00:00')
  insertMsg.run('4', '2', '1', 'Ja dat kan, wanneer zou je willen?', 'text', 0, '2026-03-19T14:30:00')
  insertMsg.run('5', '3', '1', 'Team update: nieuwe lespakketten beschikbaar!', 'text', 1, '2026-03-17T09:00:00')

  // ─── Settings (default notification prefs for manager) ─────────────────────
  const insertSetting = db.prepare('INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?)')
  insertSetting.run('1', 'notif_email', 'true')
  insertSetting.run('1', 'notif_push', 'true')
  insertSetting.run('1', 'notif_booking', 'true')
  insertSetting.run('1', 'notif_reminder', 'true')
  insertSetting.run('1', 'notif_chat', 'true')
  insertSetting.run('1', 'notif_marketing', 'false')
  insertSetting.run('1', 'theme', 'light')

  seedNotificationsAndAvailability()
  seedCourtsAndRatings()

  console.log('✅ Database seeded successfully')
}
