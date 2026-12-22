import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const TEST_PORT = 3098
const BASE_URL = `http://127.0.0.1:${TEST_PORT}/api`

let tempDir: string
let serverProc: ChildProcess
let managerToken = ''
let traineeToken = ''
let janToken = ''

async function apiReq<T = any>(
  route: string,
  options: { method?: string; body?: unknown; token?: string } = {},
): Promise<{ status: number; headers: Headers; data: T; text: string }> {
  const res = await fetch(`${BASE_URL}${route}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  })
  const text = await res.text()
  let data: any = null
  try {
    data = JSON.parse(text)
  } catch {
    data = text
  }
  return { status: res.status, headers: res.headers, data, text }
}

async function waitForServer(timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/health`)
      if (res.ok) return
    } catch {
      /* waiting for listen */
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('Test server did not become healthy within timeout')
}

// Stand-in for the Tikkie sandbox API (field names per ABN AMRO Tikkie v2).
const tikkieMock = {
  calls: [] as string[],
  tokenRejectionsLeft: 0,
  requests: new Map<string, { description: string; amountInCents: number; referenceId: string; paidCents: number }>(),
  server: http.createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => (raw += c))
    req.on('end', () => {
      tikkieMock.calls.push(`${req.method} ${req.url} key=${req.headers['api-key']} token=${req.headers['x-app-token'] || ''}`)
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(body))
      }
      if (req.method === 'POST' && req.url === '/sandboxapps') {
        tikkieMock.tokenRejectionsLeft = 1
        return send(201, { appToken: 'sandbox-app-token' })
      }
      // Like the real sandbox: a brand-new app token is briefly rejected.
      if (req.method === 'GET' && req.url?.startsWith('/paymentrequests?')) {
        if (tikkieMock.tokenRejectionsLeft-- > 0) {
          return send(401, { errors: [{ code: 'UNAUTHORIZED', message: 'appToken is in an invalid format.', status: 401 }] })
        }
        return send(200, { paymentRequests: [], totalElementCount: 0 })
      }
      if (req.method === 'POST' && req.url === '/paymentrequests') {
        const body = JSON.parse(raw)
        const token = `pr${tikkieMock.requests.size + 1}`
        tikkieMock.requests.set(token, { ...body, paidCents: 0 })
        return send(201, { paymentRequestToken: token, url: `https://tikkie.me/pay/Tikkie/${token}`, status: 'OPEN', ...body })
      }
      const m = req.url?.match(/^\/paymentrequests\/([^/]+)$/)
      const pr = m && tikkieMock.requests.get(m[1])
      if (req.method === 'GET' && pr) {
        return send(200, {
          paymentRequestToken: m![1],
          referenceId: pr.referenceId,
          amountInCents: pr.amountInCents,
          status: 'OPEN',
          numberOfPayments: pr.paidCents ? 1 : 0,
          totalAmountPaidInCents: pr.paidCents,
        })
      }
      send(404, { errors: [{ code: 'NOT_FOUND', message: 'not found', status: 404 }] })
    })
  }),
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cic-tennis-test-'))
  const dbPath = path.join(tempDir, 'test.db')
  await new Promise<void>((r) => tikkieMock.server.listen(0, '127.0.0.1', r))
  const tikkiePort = (tikkieMock.server.address() as { port: number }).port

  serverProc = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      DB_PATH: dbPath,
      DISABLE_SCHEDULER: '1',
      DISABLE_RATE_LIMIT: '1',
      TIKKIE_API_URL: `http://127.0.0.1:${tikkiePort}`,
    },
    stdio: 'ignore',
  })

  await waitForServer()

  const mgrRes = await apiReq('/auth/signin', {
    method: 'POST',
    body: { email: 'manager@cic.nl', password: 'demo123' },
  })
  assert.equal(mgrRes.status, 200)
  managerToken = mgrRes.data.token

  const mariaRes = await apiReq('/auth/signin', {
    method: 'POST',
    body: { email: 'speler@cic.nl', password: 'demo123' },
  })
  assert.equal(mariaRes.status, 200)
  traineeToken = mariaRes.data.token

  const janRes = await apiReq('/auth/signin', {
    method: 'POST',
    body: { email: 'jan@voorbeeld.nl', password: 'demo123' },
  })
  assert.equal(janRes.status, 200)
  janToken = janRes.data.token
})

after(async () => {
  tikkieMock.server.close()
  if (serverProc && !serverProc.killed) {
    serverProc.kill('SIGTERM')
    await new Promise((r) => setTimeout(r, 300))
  }
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

describe('CIC Tennis Portal API Integration Suite', () => {
  it('1. serves /api/health with security headers', async () => {
    const res = await apiReq('/health')
    assert.equal(res.status, 200)
    assert.equal(res.data.status, 'ok')
    assert.equal(res.data.db_ok, true)
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN')
    assert.equal(res.headers.get('x-powered-by'), null)
  })

  it('2. enforces auth, signup, and RBAC boundaries', async () => {
    const badLogin = await apiReq('/auth/signin', {
      method: 'POST',
      body: { email: 'manager@cic.nl', password: 'wrong' },
    })
    assert.equal(badLogin.status, 401)

    const forbiddenAdmin = await apiReq('/admin/system', { token: traineeToken })
    assert.equal(forbiddenAdmin.status, 403)

    const signup = await apiReq('/auth/signup', {
      method: 'POST',
      body: {
        email: `nieuw_${Date.now()}@voorbeeld.nl`,
        password: 'password123',
        full_name: 'Test Speler',
      },
    })
    assert.equal(signup.status, 201)
    assert.ok(signup.data.token)
    assert.equal(signup.data.user.role, 'trainee')
  })

  it('3. enforces court maintenance guard and exports .ics calendar', async () => {
    const courtsRes = await apiReq('/courts?club_id=1', { token: managerToken })
    assert.equal(courtsRes.status, 200)
    const targetCourt = courtsRes.data[0]
    assert.ok(targetCourt)

    await apiReq(`/courts/${targetCourt.id}`, {
      method: 'PUT',
      token: managerToken,
      body: { status: 'maintenance' },
    })

    const blocked = await apiReq('/bookings', {
      method: 'POST',
      token: managerToken,
      body: {
        user_id: '3',
        coach_id: '2',
        club_id: '1',
        court_id: targetCourt.id,
        date: '2027-02-01',
        start_time: '10:00',
        end_time: '11:00',
        duration: 60,
      },
    })
    assert.equal(blocked.status, 409)

    await apiReq(`/courts/${targetCourt.id}`, {
      method: 'PUT',
      token: managerToken,
      body: { status: 'active' },
    })

    const ics = await apiReq('/bookings/export.ics', { token: managerToken })
    assert.equal(ics.status, 200)
    assert.ok(ics.headers.get('content-type')?.includes('text/calendar'))
    assert.ok(ics.text.includes('BEGIN:VCALENDAR'))
  })

  it('4. generates conflict-aware schedule proposals using real DB availability', async () => {
    const sched = await apiReq('/schedule/generate', {
      method: 'POST',
      token: managerToken,
      body: {
        period: 'week',
        club_id: 'all',
        coach_id: 'all',
        player_id: 'all',
        time_slot: 'any',
        duration: 60,
        max_per_day: 3,
        focus: 'balanced',
      },
    })
    assert.equal(sched.status, 200)
    assert.ok(Array.isArray(sched.data.proposals))
    assert.ok(sched.data.proposals.length > 0)
    assert.ok(sched.data.proposals[0].courtName)
    assert.ok(sched.data.proposals[0].reason)
  })

  it('5. calculates automatic Elo CIC ratings on tournament match score without double-adjust', async () => {
    const bracket = await apiReq('/events/1/bracket/generate', {
      method: 'POST',
      token: managerToken,
      body: {},
    })
    assert.equal(bracket.status, 200)
    const r1 = bracket.data.matches.find(
      (m: any) => m.round === 1 && m.player1_id && m.player2_id && m.player2_name !== 'BYE',
    )
    assert.ok(r1)

    const scored = await apiReq(`/events/1/matches/${r1.id}`, {
      method: 'PUT',
      token: managerToken,
      body: { player1_score: 6, player2_score: 4 },
    })
    assert.equal(scored.status, 200)
    assert.equal(scored.data.rating_updates.length, 2)
    assert.ok(scored.data.rating_updates[0].delta > 0)
    assert.ok(scored.data.rating_updates[1].delta < 0)

    const rescored = await apiReq(`/events/1/matches/${r1.id}`, {
      method: 'PUT',
      token: managerToken,
      body: { player1_score: 6, player2_score: 3 },
    })
    assert.equal(rescored.status, 200)
    assert.equal(rescored.data.rating_updates.length, 0)
  })

  it('6. handles full-event waitlist and FIFO auto-promotion on unregister', async () => {
    const ev = await apiReq('/events', {
      method: 'POST',
      token: managerToken,
      body: {
        title: 'Test Waitlist Event',
        event_type: 'clinic',
        date: '2027-03-10',
        start_time: '10:00',
        end_time: '12:00',
        location: 'TC Amsterdam',
        capacity: 1,
        ticket_price: 20,
        status: 'open',
      },
    })
    assert.equal(ev.status, 201)

    const regMaria = await apiReq(`/events/${ev.data.id}/register`, {
      method: 'POST',
      token: traineeToken,
      body: {},
    })
    assert.equal(regMaria.data.status, 'full')

    const waitJan = await apiReq(`/events/${ev.data.id}/waitlist`, {
      method: 'POST',
      token: janToken,
      body: {},
    })
    assert.equal(waitJan.status, 201)
    assert.equal(waitJan.data.position, 1)

    const unregMaria = await apiReq(`/events/${ev.data.id}/register`, {
      method: 'DELETE',
      token: traineeToken,
    })
    assert.equal(unregMaria.data.promoted_user_name, 'Jan Smit')

    const janRegs = await apiReq('/registered-events/5', { token: janToken })
    assert.ok(janRegs.data.includes(ev.data.id))
  })

  it('7. settles online invoices, webhook reconciliation, reminders, and SQLite backup', async () => {
    const inv1 = await apiReq('/invoices', {
      method: 'POST',
      token: managerToken,
      body: {
        invoice_number: 'TEST-PAY-1',
        user_id: '3',
        amount: 45,
        vat_amount: 7.81,
        description: 'Direct Checkout',
        status: 'sent',
        due_date: '2027-04-01',
      },
    })
    const payRes = await apiReq(`/invoices/${inv1.data.id}/pay`, {
      method: 'POST',
      token: traineeToken,
      body: { method: 'ideal' },
    })
    assert.equal(payRes.status, 200)
    assert.equal(payRes.data.invoice.status, 'paid')

    const inv2 = await apiReq('/invoices', {
      method: 'POST',
      token: managerToken,
      body: {
        invoice_number: 'TEST-WH-2',
        user_id: '3',
        amount: 30,
        vat_amount: 5.21,
        description: 'Webhook Checkout',
        status: 'sent',
        due_date: '2027-04-01',
      },
    })
    const whRes = await apiReq('/payments/webhook', {
      method: 'POST',
      body: { invoice_id: inv2.data.id, status: 'paid' },
    })
    assert.equal(whRes.data.reconciled, true)

    const rem = await apiReq('/admin/run-reminders', { method: 'POST', token: managerToken, body: {} })
    assert.equal(rem.status, 200)

    const sys = await apiReq('/admin/system', { token: managerToken })
    assert.equal(sys.status, 200)
    assert.ok(sys.data.db.size_bytes > 0)

    const backupRes = await fetch(`${BASE_URL}/admin/backup`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    })
    assert.equal(backupRes.status, 200)
    const buf = new Uint8Array(await backupRes.arrayBuffer())
    assert.equal(Buffer.from(buf.slice(0, 15)).toString('utf8'), 'SQLite format 3')
  })

  it('8. streams real-time SSE notifications to connected users', async () => {
    const ctrl = new AbortController()
    const streamRes = await fetch(
      `${BASE_URL}/stream?token=${encodeURIComponent(traineeToken)}`,
      { signal: ctrl.signal },
    )
    assert.equal(streamRes.status, 200)
    assert.ok(streamRes.headers.get('content-type')?.includes('text/event-stream'))

    const reader = streamRes.body!.getReader()
    const decoder = new TextDecoder()
    let receivedText = ''

    const pump = (async () => {
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          receivedText += decoder.decode(value, { stream: true })
          if (receivedText.includes('event: rating_updated') || receivedText.includes('event: notification')) {
            break
          }
        }
      } catch {
        /* aborted on completion */
      }
    })()

    // Wait briefly for SSE connected frame, then trigger rating update on trainee id='3'
    await new Promise((r) => setTimeout(r, 150))
    const ratingRes = await apiReq('/players/3/ratings', {
      method: 'POST',
      token: managerToken,
      body: { knltb_rating: 4.9, cic_rating: 6.2, notes: 'SSE live test' },
    })
    assert.equal(ratingRes.status, 201)

    await Promise.race([
      pump,
      new Promise((_, reject) => setTimeout(() => reject(new Error('SSE timeout')), 4000)),
    ])
    ctrl.abort()

    assert.ok(receivedText.includes('event: connected'))
    assert.ok(receivedText.includes('event: notification') || receivedText.includes('event: rating_updated'))
  })

  it('9. manages player development goals with RBAC and auto-completion', async () => {
    const initial = await apiReq('/players/3/goals', { token: traineeToken })
    assert.equal(initial.status, 200)
    assert.ok(Array.isArray(initial.data) && initial.data.length >= 2)

    const traineeCreate = await apiReq('/players/3/goals', {
      method: 'POST',
      token: traineeToken,
      body: { title: 'Unauthorized Goal' },
    })
    assert.equal(traineeCreate.status, 403)

    const created = await apiReq('/players/3/goals', {
      method: 'POST',
      token: managerToken,
      body: {
        title: 'Diepe slice backhand',
        category: 'technique',
        progress: 50,
        notes: 'Lage kniebuiging',
      },
    })
    assert.equal(created.status, 201)
    assert.equal(created.data.status, 'active')

    const selfUpdated = await apiReq(`/players/3/goals/${created.data.id}`, {
      method: 'PUT',
      token: traineeToken,
      body: { progress: 100 },
    })
    assert.equal(selfUpdated.status, 200)
    assert.equal(selfUpdated.data.status, 'completed')
    assert.equal(selfUpdated.data.progress, 100)

    const traineeDel = await apiReq(`/players/3/goals/${created.data.id}`, {
      method: 'DELETE',
      token: traineeToken,
    })
    assert.equal(traineeDel.status, 403)

    const mgrDel = await apiReq(`/players/3/goals/${created.data.id}`, {
      method: 'DELETE',
      token: managerToken,
    })
    assert.equal(mgrDel.status, 200)
  })

  it('10. reports utilization, connects coaches, activates wero, approves payouts, and refunds invoices', async () => {
    const util = await apiReq('/reports/utilization?range=all', { token: managerToken })
    assert.equal(util.status, 200)
    assert.ok(util.data.totals && Array.isArray(util.data.coaches) && Array.isArray(util.data.courts))

    const conn = await apiReq('/coaches/2/connect', { method: 'POST', token: managerToken, body: {} })
    assert.equal(conn.status, 200)
    assert.ok(String(conn.data.stripe_connect_id).startsWith('acct_'))

    const wero = await apiReq('/payments/wero', {
      method: 'POST',
      token: traineeToken,
      body: { phone: '+31 6 55554444' },
    })
    assert.equal(wero.status, 201)
    assert.ok(String(wero.data.profile_id).startsWith('wero_'))

    const inv = await apiReq('/invoices', {
      method: 'POST',
      token: managerToken,
      body: {
        user_id: '3',
        amount: 60,
        description: 'Refundable test invoice',
        due_date: '2027-05-01',
      },
    })
    assert.equal(inv.status, 201)
    assert.ok(String(inv.data.invoice_number).startsWith('INV-'))

    const refRes = await apiReq('/payments/refund', {
      method: 'POST',
      token: managerToken,
      body: {
        user_id: '3',
        amount: 60,
        description: 'E2E refund',
        invoice_id: inv.data.id,
      },
    })
    assert.equal(refRes.status, 201)
    assert.equal(refRes.data.transaction.category, 'refund')

    const payout = await apiReq('/payouts', {
      method: 'POST',
      token: managerToken,
      body: {
        coach_id: '2',
        amount: 180,
        period_start: '2026-12-01',
        period_end: '2026-12-07',
        lessons_count: 6,
      },
    })
    assert.equal(payout.status, 201)

    const approved = await apiReq(`/payouts/${payout.data.id}/approve`, {
      method: 'POST',
      token: managerToken,
      body: {},
    })
    assert.equal(approved.status, 200)
    assert.equal(approved.data.payout.status, 'approved')
    assert.ok(String(approved.data.payout_ref).startsWith('po_'))
  })

  it('11. runs full Club Ladder challenge, score submission, confirmation RBAC, and Elo update', async () => {
    const pre = await apiReq('/ladder', { token: traineeToken })
    assert.equal(pre.status, 200)
    assert.ok(pre.data.players.length >= 3)
    assert.ok(pre.data.matches.length >= 2)
    const preMaria = pre.data.players.find((p: any) => p.id === '3')
    const preJan = pre.data.players.find((p: any) => p.id === '5')
    assert.ok(preMaria && preJan)

    const challenge = await apiReq('/ladder/challenges', {
      method: 'POST',
      token: traineeToken,
      body: { opponent_id: '5', club_id: '1', proposed_date: '2027-06-01', notes: 'E2E Sparring' },
    })
    assert.equal(challenge.status, 201)
    assert.equal(challenge.data.status, 'pending')

    const scored = await apiReq(`/ladder/matches/${challenge.data.id}/score`, {
      method: 'POST',
      token: traineeToken,
      body: { challenger_score: 6, opponent_score: 4 },
    })
    assert.equal(scored.status, 200)
    assert.equal(scored.data.match.status, 'awaiting_confirmation')

    // Submitter cannot self-confirm
    const selfConfirm = await apiReq(`/ladder/matches/${challenge.data.id}/confirm`, {
      method: 'POST',
      token: traineeToken,
      body: {},
    })
    assert.equal(selfConfirm.status, 403)

    // Opponent confirms -> Elo applied
    const confirmed = await apiReq(`/ladder/matches/${challenge.data.id}/confirm`, {
      method: 'POST',
      token: janToken,
      body: {},
    })
    assert.equal(confirmed.status, 200)
    assert.equal(confirmed.data.match.status, 'confirmed')
    assert.equal(confirmed.data.rating_updates.length, 2)

    const post = await apiReq('/ladder', { token: traineeToken })
    const postMaria = post.data.players.find((p: any) => p.id === '3')
    const postJan = post.data.players.find((p: any) => p.id === '5')
    assert.ok(postMaria.cic_rating > preMaria.cic_rating)
    assert.ok(postJan.cic_rating < preJan.cic_rating)
  })

  it('12. accepts public trial-lesson leads on /api/public/* and converts to active trainee', async () => {
    const pubClubs = await apiReq('/public/clubs')
    assert.equal(pubClubs.status, 200)
    assert.ok(Array.isArray(pubClubs.data) && pubClubs.data.length >= 1)

    const prospectEmail = `proefles_${Date.now()}@voorbeeld.nl`
    const createdLead = await apiReq('/public/trial-requests', {
      method: 'POST',
      body: {
        full_name: 'Sophie Proefles',
        email: prospectEmail,
        phone: '+31 6 77889900',
        club_id: pubClubs.data[0].id,
        experience_level: 'intermediate',
        preferred_days: ['Di', 'Do'],
        notes: 'Graag kennismaken',
      },
    })
    assert.equal(createdLead.status, 201)
    assert.equal(createdLead.data.status, 'pending')

    const traineeList = await apiReq('/trial-requests', { token: traineeToken })
    assert.equal(traineeList.status, 403)

    const mgrList = await apiReq('/trial-requests', { token: managerToken })
    assert.equal(mgrList.status, 200)
    assert.ok(mgrList.data.some((tr: any) => tr.id === createdLead.data.id))

    const conv = await apiReq(`/trial-requests/${createdLead.data.id}/convert`, {
      method: 'POST',
      token: managerToken,
      body: {},
    })
    assert.equal(conv.status, 201)
    assert.equal(conv.data.trial.status, 'converted')
    assert.equal(conv.data.user.role, 'trainee')
    assert.ok(conv.data.temp_password)

    const signInNew = await apiReq('/auth/signin', {
      method: 'POST',
      body: { email: prospectEmail, password: conv.data.temp_password },
    })
    assert.equal(signInNew.status, 200)
    assert.equal(signInNew.data.user.email, prospectEmail)
  })

  it('13. manages coach drill templates and attaches them to bookings', async () => {
    const seeded = await apiReq('/drills', { token: managerToken })
    assert.equal(seeded.status, 200)
    assert.ok(Array.isArray(seeded.data) && seeded.data.length >= 4)

    const created = await apiReq('/drills', {
      method: 'POST',
      token: managerToken,
      body: {
        title: 'Kick Serve T-Zone',
        category: 'Serve & Return',
        duration_minutes: 25,
        level: 'advanced',
        description: 'Second serve kick targeting the backhand corner.',
      },
    })
    assert.equal(created.status, 201)
    assert.equal(created.data.title, 'Kick Serve T-Zone')

    const bookingRes = await apiReq('/bookings', {
      method: 'POST',
      token: managerToken,
      body: {
        user_id: '3',
        coach_id: '2',
        club_id: '1',
        date: '2027-07-14',
        start_time: '15:00',
        end_time: '16:00',
        duration: 60,
        drill_template_id: created.data.id,
        notes: 'Focus op kick serve',
      },
    })
    assert.equal(bookingRes.status, 201)

    const listRes = await apiReq('/bookings', { token: managerToken })
    assert.equal(listRes.status, 200)
    const createdBookingId = Array.isArray(bookingRes.data.bookings)
      ? bookingRes.data.bookings[0].id
      : bookingRes.data.id
    const found = listRes.data.find((b: any) => b.id === createdBookingId)
    assert.ok(found)
    assert.equal(found.drill_template_id, created.data.id)
    assert.equal(found.drill_title, 'Kick Serve T-Zone')
    assert.equal(found.drill_description, 'Second serve kick targeting the backhand corner.')

    const delRes = await apiReq(`/drills/${created.data.id}`, {
      method: 'DELETE',
      token: managerToken,
    })
    assert.equal(delRes.status, 200)
    assert.equal(delRes.data.success, true)
  })

  it('14. auto-calculates coach payroll and runs reminder/subscription checks', async () => {
    const booked = await apiReq('/bookings', {
      method: 'POST',
      token: managerToken,
      body: {
        user_id: '3',
        coach_id: '2',
        club_id: '1',
        date: '2027-08-05',
        start_time: '10:00',
        end_time: '11:00',
        duration: 60,
      },
    })
    assert.equal(booked.status, 201)
    const bookingId = Array.isArray(booked.data.bookings)
      ? booked.data.bookings[0].id
      : booked.data.id

    const completed = await apiReq(`/bookings/${bookingId}`, {
      method: 'PUT',
      token: managerToken,
      body: { status: 'completed' },
    })
    assert.equal(completed.status, 200)

    const calc = await apiReq('/payouts/calculate', {
      method: 'POST',
      token: managerToken,
      body: {
        coach_id: '2',
        period_start: '2027-08-01',
        period_end: '2027-08-31',
        commission_rate: 0.7,
      },
    })
    assert.equal(calc.status, 200)
    assert.ok(calc.data.lessons_count >= 1)
    assert.ok(calc.data.total_hours >= 1)
    assert.ok(calc.data.gross_revenue > 0)
    assert.equal(calc.data.commission_rate, 0.7)
    assert.equal(calc.data.suggested_amount, Math.round(calc.data.gross_revenue * 0.7 * 100) / 100)

    const rem = await apiReq('/admin/run-reminders', {
      method: 'POST',
      token: managerToken,
      body: {},
    })
    assert.equal(rem.status, 200)
    assert.equal(typeof rem.data.subscriptions_renewed, 'number')
  })

  it('15. enforces parent-child family scoping and link CRUD', async () => {
    const fam = await apiReq('/family', { token: traineeToken })
    assert.equal(fam.status, 200)
    assert.ok(Array.isArray(fam.data.children))
    assert.ok(fam.data.children.some((c: any) => c.id === '10'))

    const childRatings = await apiReq('/players/10/ratings', { token: traineeToken })
    assert.equal(childRatings.status, 200)
    assert.ok(Array.isArray(childRatings.data))

    const childGoals = await apiReq('/players/10/goals', { token: traineeToken })
    assert.equal(childGoals.status, 200)
    assert.ok(Array.isArray(childGoals.data))

    const unlinkedRatings = await apiReq('/players/10/ratings', { token: janToken })
    assert.equal(unlinkedRatings.status, 403)

    const createdLink = await apiReq('/family', {
      method: 'POST',
      token: managerToken,
      body: { parent_id: '5', child_id: '10', relationship: 'guardian' },
    })
    assert.equal(createdLink.status, 201)
    assert.equal(createdLink.data.relationship, 'guardian')

    const delLink = await apiReq('/family/5/10', {
      method: 'DELETE',
      token: managerToken,
    })
    assert.equal(delLink.status, 200)
    assert.equal(delLink.data.success, true)
  })

  it('16. publishes club announcements with broadcast notifications and RBAC', async () => {
    const initial = await apiReq('/announcements', { token: traineeToken })
    assert.equal(initial.status, 200)
    assert.ok(Array.isArray(initial.data) && initial.data.length >= 2)

    const forbidden = await apiReq('/announcements', {
      method: 'POST',
      token: traineeToken,
      body: { title: 'Hacker', body: 'Nope' },
    })
    assert.equal(forbidden.status, 403)

    const created = await apiReq('/announcements', {
      method: 'POST',
      token: managerToken,
      body: {
        title: 'Clubavond Vrijdag',
        body: 'Gratis hapjes vanaf 19:00 op TC Amsterdam.',
        priority: 'urgent',
        broadcast: true,
      },
    })
    assert.equal(created.status, 201)
    assert.equal(created.data.priority, 'urgent')

    const notifs = await apiReq('/notifications', { token: traineeToken })
    assert.equal(notifs.status, 200)
    assert.ok(notifs.data.some((n: any) => n.title === 'Clubavond Vrijdag'))

    const del = await apiReq(`/announcements/${created.data.id}`, {
      method: 'DELETE',
      token: managerToken,
    })
    assert.equal(del.status, 200)
    assert.equal(del.data.success, true)
  })

  it('17. records 6-axis player technical assessments with parent and RBAC scoping', async () => {
    const own = await apiReq('/players/3/assessments', { token: traineeToken })
    assert.equal(own.status, 200)
    assert.ok(Array.isArray(own.data) && own.data.length >= 2)

    const childAssess = await apiReq('/players/10/assessments', { token: traineeToken })
    assert.equal(childAssess.status, 200)

    const unlinked = await apiReq('/players/10/assessments', { token: janToken })
    assert.equal(unlinked.status, 403)

    const posted = await apiReq('/players/3/assessments', {
      method: 'POST',
      token: managerToken,
      body: {
        serve: 8,
        forehand: 8.5,
        backhand: 7,
        volley: 6.5,
        movement: 8,
        mental: 7.5,
        summary: 'Uitstekende wedstrijdfocus',
      },
    })
    assert.equal(posted.status, 201)
    assert.equal(posted.data.serve, 8)
    assert.equal(posted.data.summary, 'Uitstekende wedstrijdfocus')
  })

  it('18. manages racket stringing queue, ready notification, payment, and cleanup', async () => {
    const created = await apiReq('/stringing', {
      method: 'POST',
      token: traineeToken,
      body: {
        racket_model: 'Head Speed MP 2024',
        string_type: 'Head Lynx Tour 1.25',
        tension_kg: 24,
        notes: 'Graag voor donderdag',
      },
    })
    assert.equal(created.status, 201)
    assert.equal(created.data.status, 'queued')

    const listTrainee = await apiReq('/stringing', { token: traineeToken })
    assert.equal(listTrainee.status, 200)
    assert.ok(listTrainee.data.some((o: any) => o.id === created.data.id))

    const markReady = await apiReq(`/stringing/${created.data.id}`, {
      method: 'PUT',
      token: managerToken,
      body: { status: 'ready' },
    })
    assert.equal(markReady.status, 200)
    assert.equal(markReady.data.status, 'ready')

    const notifs = await apiReq('/notifications', { token: traineeToken })
    assert.ok(notifs.data.some((n: any) => n.title === 'Racket klaar!'))

    const traineeDelForbidden = await apiReq(`/stringing/${created.data.id}`, {
      method: 'DELETE',
      token: traineeToken,
    })
    assert.equal(traineeDelForbidden.status, 403)

    const pickedUp = await apiReq(`/stringing/${created.data.id}`, {
      method: 'PUT',
      token: managerToken,
      body: { status: 'picked_up', record_payment: true },
    })
    assert.equal(pickedUp.status, 200)
    assert.equal(pickedUp.data.status, 'picked_up')

    const mgrDel = await apiReq(`/stringing/${created.data.id}`, {
      method: 'DELETE',
      token: managerToken,
    })
    assert.equal(mgrDel.status, 200)
  })

  it('19. validates promo codes and applies discounts during package checkout', async () => {
    const promo = await apiReq('/promo-codes', {
      method: 'POST',
      token: managerToken,
      body: { code: 'TEST20', discount_type: 'percent', discount_value: 20, max_uses: 2 },
    })
    assert.equal(promo.status, 201)
    assert.equal(promo.data.code, 'TEST20')

    const validation = await apiReq('/promo-codes/validate', {
      method: 'POST',
      token: traineeToken,
      body: { code: 'test20', package_id: '1' },
    })
    assert.equal(validation.status, 200)
    assert.equal(validation.data.original_price, 250)
    assert.equal(validation.data.discount_amount, 50)
    assert.equal(validation.data.final_price, 200)

    const badPromoPurchase = await apiReq('/packages/purchase', {
      method: 'POST',
      token: traineeToken,
      body: { package_id: '1', payment_method: 'sepa', promo_code: 'INVALID999' },
    })
    assert.equal(badPromoPurchase.status, 400)

    const purchase = await apiReq('/packages/purchase', {
      method: 'POST',
      token: traineeToken,
      body: { package_id: '1', payment_method: 'sepa', promo_code: 'TEST20' },
    })
    assert.equal(purchase.status, 201)
    assert.equal(purchase.data.promo_code, 'TEST20')
    assert.equal(purchase.data.discount_amount, 50)
    assert.equal(purchase.data.invoice.amount, 242)
    assert.equal(purchase.data.invoice.vat_amount, 42)

    const codes = await apiReq('/promo-codes', { token: managerToken })
    const updatedPromo = codes.data.find((c: any) => c.id === promo.data.id)
    assert.equal(updatedPromo.uses_count, 1)

    const delPromo = await apiReq(`/promo-codes/${promo.data.id}`, {
      method: 'DELETE',
      token: managerToken,
    })
    assert.equal(delPromo.status, 200)
  })

  it('20. books direct court rentals with pricing, conflict guard, maintenance guard, and cancel', async () => {
    const rental = await apiReq('/court-rentals', {
      method: 'POST',
      token: traineeToken,
      body: {
        club_id: '1',
        court_id: 'ct-1-1',
        date: '2027-09-10',
        start_time: '19:00',
        duration: 90,
        notes: 'Avondpartij',
      },
    })
    assert.equal(rental.status, 201)
    assert.equal(rental.data.rental.end_time, '20:30')
    assert.equal(rental.data.rental.price, 52.5)
    assert.equal(rental.data.invoice.status, 'paid')

    const conflict = await apiReq('/court-rentals', {
      method: 'POST',
      token: janToken,
      body: {
        club_id: '1',
        court_id: 'ct-1-1',
        date: '2027-09-10',
        start_time: '19:30',
        duration: 60,
      },
    })
    assert.equal(conflict.status, 409)

    await apiReq('/courts/ct-1-2', {
      method: 'PUT',
      token: managerToken,
      body: { status: 'maintenance' },
    })
    const maintBlocked = await apiReq('/court-rentals', {
      method: 'POST',
      token: traineeToken,
      body: {
        club_id: '1',
        court_id: 'ct-1-2',
        date: '2027-09-11',
        start_time: '14:00',
        duration: 60,
      },
    })
    assert.equal(maintBlocked.status, 400)
    await apiReq('/courts/ct-1-2', {
      method: 'PUT',
      token: managerToken,
      body: { status: 'active' },
    })

    const del = await apiReq(`/court-rentals/${rental.data.rental.id}`, {
      method: 'DELETE',
      token: traineeToken,
    })
    assert.equal(del.status, 200)
    assert.equal(del.data.success, true)
  })

  it('21. manages coaching video analysis clips with URL validation and parent RBAC', async () => {
    const initial = await apiReq('/players/3/videos', { token: traineeToken })
    assert.equal(initial.status, 200)
    assert.ok(Array.isArray(initial.data) && initial.data.length >= 2)

    const badUrl = await apiReq('/players/3/videos', {
      method: 'POST',
      token: managerToken,
      body: { title: 'Bad Clip', video_url: 'javascript:alert(1)' },
    })
    assert.equal(badUrl.status, 400)

    const created = await apiReq('/players/3/videos', {
      method: 'POST',
      token: managerToken,
      body: {
        title: 'Slice Backhand Slow-Mo',
        video_url: 'https://vimeo.com/123456789',
        category: 'technique',
        timestamp_notes: '0:05 goede schouderdraai',
      },
    })
    assert.equal(created.status, 201)
    assert.equal(created.data.title, 'Slice Backhand Slow-Mo')

    const parentChildRead = await apiReq('/players/10/videos', { token: traineeToken })
    assert.equal(parentChildRead.status, 200)

    const unlinkedRead = await apiReq('/players/10/videos', { token: janToken })
    assert.equal(unlinkedRead.status, 403)

    const del = await apiReq(`/players/3/videos/${created.data.id}`, {
      method: 'DELETE',
      token: managerToken,
    })
    assert.equal(del.status, 200)
    assert.equal(del.data.success, true)
  })

  it('22. computes player XP, level, and milestone badges with parent RBAC', async () => {
    const ach = await apiReq('/players/3/achievements', { token: traineeToken })
    assert.equal(ach.status, 200)
    assert.ok(typeof ach.data.xp === 'number')
    assert.ok(ach.data.level >= 1)
    assert.ok(Array.isArray(ach.data.badges) && ach.data.badges.length === 6)

    const parentAch = await apiReq('/players/10/achievements', { token: traineeToken })
    assert.equal(parentAch.status, 200)

    const forbiddenAch = await apiReq('/players/10/achievements', { token: janToken })
    assert.equal(forbiddenAch.status, 403)
  })

  it('23. creates rotated SQLite snapshots and lists them in system diagnostics', async () => {
    const forbidden = await apiReq('/admin/backups/run', {
      method: 'POST',
      token: traineeToken,
      body: {},
    })
    assert.equal(forbidden.status, 403)

    const run = await apiReq('/admin/backups/run', {
      method: 'POST',
      token: managerToken,
      body: {},
    })
    assert.equal(run.status, 201)
    assert.ok(run.data.filename.startsWith('snapshot-'))
    assert.ok(run.data.size_bytes > 0)

    const sys = await apiReq('/admin/system', { token: managerToken })
    assert.equal(sys.status, 200)
    assert.ok(Array.isArray(sys.data.backups))
    assert.ok(sys.data.backups.some((b: any) => b.filename === run.data.filename))
  })

  it('24. manages KNLTB competition teams, fixtures, availability, and captain scores', async () => {
    const seeded = await apiReq('/teams', { token: traineeToken })
    assert.equal(seeded.status, 200)
    assert.ok(Array.isArray(seeded.data) && seeded.data.length >= 2)

    const traineeCreate = await apiReq('/teams', {
      method: 'POST',
      token: traineeToken,
      body: { name: 'Unauthorized Team', division: '1e Klasse' },
    })
    assert.equal(traineeCreate.status, 403)

    const teamRes = await apiReq('/teams', {
      method: 'POST',
      token: managerToken,
      body: {
        name: 'TC Amsterdam Dames 1',
        division: '1e Klasse Zondag',
        club_id: '1',
        captain_id: '3',
        member_ids: ['7'],
      },
    })
    assert.equal(teamRes.status, 201)
    assert.equal(teamRes.data.name, 'TC Amsterdam Dames 1')

    const fixtureRes = await apiReq(`/teams/${teamRes.data.id}/fixtures`, {
      method: 'POST',
      token: managerToken,
      body: {
        match_date: '2027-05-02',
        match_time: '11:00',
        opponent_team: 'TV Abcoude 1',
        is_home: true,
        location: 'TC Amsterdam',
      },
    })
    assert.equal(fixtureRes.status, 201)

    const availRes = await apiReq(`/fixtures/${fixtureRes.data.id}/availability`, {
      method: 'PUT',
      token: traineeToken,
      body: { status: 'available', note: 'Present' },
    })
    assert.equal(availRes.status, 200)
    assert.equal(availRes.data.status, 'available')

    const nonCaptainScore = await apiReq(`/fixtures/${fixtureRes.data.id}/score`, {
      method: 'PUT',
      token: janToken,
      body: { home_score: 5, away_score: 1 },
    })
    assert.equal(nonCaptainScore.status, 403)

    const captainScore = await apiReq(`/fixtures/${fixtureRes.data.id}/score`, {
      method: 'PUT',
      token: traineeToken,
      body: { home_score: 5, away_score: 1 },
    })
    assert.equal(captainScore.status, 200)
    assert.equal(captainScore.data.status, 'completed')
    assert.equal(captainScore.data.home_score, 5)

    const delTeam = await apiReq(`/teams/${teamRes.data.id}`, {
      method: 'DELETE',
      token: managerToken,
    })
    assert.equal(delTeam.status, 200)
    assert.equal(delTeam.data.success, true)
  })

  it('25. downloads individual rotated snapshots and blocks invalid filenames / unauthorized access', async () => {
    const run = await apiReq('/admin/backups/run', {
      method: 'POST',
      token: managerToken,
      body: {},
    })
    assert.equal(run.status, 201)

    const traineeFetch = await apiReq(`/admin/backups/${run.data.filename}`, {
      token: traineeToken,
    })
    assert.equal(traineeFetch.status, 403)

    const badFilename = await apiReq('/admin/backups/not-a-valid-backup.db', {
      token: managerToken,
    })
    assert.equal(badFilename.status, 400)

    const dl = await fetch(`${BASE_URL}/admin/backups/${run.data.filename}`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    })
    assert.equal(dl.status, 200)
    const buf = Buffer.from(await dl.arrayBuffer())
    assert.equal(buf.subarray(0, 15).toString('utf8'), 'SQLite format 3')
  })

  it('26. reports production go-live readiness flags and team table counts in /api/admin/system', async () => {
    const sys = await apiReq('/admin/system', { token: managerToken })
    assert.equal(sys.status, 200)
    assert.ok(sys.data.readiness)
    assert.equal(typeof sys.data.readiness.auth_secret_set, 'boolean')
    assert.equal(typeof sys.data.readiness.demo_seeding_disabled, 'boolean')
    assert.equal(typeof sys.data.readiness.email_live, 'boolean')
    assert.equal(typeof sys.data.readiness.payments_live, 'boolean')
    assert.equal(typeof sys.data.readiness.https_app_url, 'boolean')
    assert.ok(sys.data.db.tables.teams >= 2)
    assert.ok(sys.data.db.tables.team_fixtures >= 3)
  })

  it('27. configures academy billing profile & masked gateway keys dynamically via API', async () => {
    const traineeForbidden = await apiReq('/admin/billing-settings', { token: traineeToken })
    assert.equal(traineeForbidden.status, 403)

    const updated = await apiReq('/admin/billing-settings', {
      method: 'PUT',
      token: managerToken,
      body: { payment_provider: 'auto', mollie_api_key: 'test_1234567890abcdef' },
    })
    assert.equal(updated.status, 200)
    assert.equal(updated.data.mollie_configured, true)
    assert.equal(updated.data.mollie_masked, 'test_••••cdef')
    assert.equal(updated.data.active_payment_config.provider, 'mollie')
    assert.equal(updated.data.active_payment_config.live, true)

    const lessons = await apiReq('/admin/billing-profiles/lessons', {
      method: 'PUT',
      token: managerToken,
      body: {
        company_name: 'Tennis Club Test BV',
        company_address: 'Baanlaan 10, 1000 AA Amsterdam',
        iban: 'NL91 ABNA 0417 1643 00',
        kvk_number: '87654321',
        vat_number: 'NL876543210B01',
        invoice_footer: 'Bedankt voor het spelen!',
      },
    })
    assert.equal(lessons.status, 200, lessons.text)
    assert.equal(lessons.data.iban, 'NL91ABNA0417164300')
    assert.equal((await apiReq('/admin/billing-profiles/lessons', { method: 'PUT', token: traineeToken, body: {} })).status, 403)
    assert.equal((await apiReq('/admin/billing-profiles/lessons', { method: 'PUT', token: managerToken, body: { iban: 'NL00ABNA0417164300' } })).status, 400)

    const pub = await apiReq('/billing-profiles', { token: traineeToken })
    assert.equal(pub.status, 200)
    const pubLessons = pub.data.find((p: any) => p.id === 'lessons')
    assert.equal(pubLessons.company_name, 'Tennis Club Test BV')
    assert.equal(pubLessons.iban, 'NL91ABNA0417164300')
    assert.equal(pubLessons.next_invoice_seq, undefined)
    assert.equal(pub.data.find((p: any) => p.id === 'sales').vat_rate, 9)

    const cleared = await apiReq('/admin/billing-settings', {
      method: 'PUT',
      token: managerToken,
      body: { clear_mollie_key: true },
    })
    assert.equal(cleared.status, 200)
    assert.equal(cleared.data.mollie_configured, false)
    assert.equal(cleared.data.active_payment_config.provider, 'simulation')
    assert.equal(cleared.data.active_payment_config.live, false)
  })

  it('29. SEPA incasso: builds a pain.008 batch, locks invoices, confirms and switches FRST -> RCUR', async () => {
    const badCid = await apiReq('/admin/billing-profiles/lessons', {
      method: 'PUT',
      token: managerToken,
      body: { sepa_creditor_id: 'NL00ZZZ123456780000' },
    })
    assert.equal(badCid.status, 400)
    const set = await apiReq('/admin/billing-profiles/lessons', {
      method: 'PUT',
      token: managerToken,
      body: { sepa_creditor_id: 'nl69 zzz 1234 5678 0000', iban: 'NL91ABNA0417164300', company_name: 'CIC Tennis Academy' },
    })
    assert.equal(set.status, 200, set.text)
    assert.equal(set.data.sepa_creditor_id, 'NL69ZZZ123456780000')

    const sign = (body: Record<string, unknown>, token = traineeToken) =>
      apiReq('/mandates', { method: 'POST', token, body: { place: 'Amsterdam', consent: true, ...body } })

    // Mandate form: terms show the creditor, IBAN is checked, consent is mandatory.
    const terms = (await apiReq('/mandates/terms', { token: traineeToken })).data.find((x: any) => x.billing_profile_id === 'lessons')
    assert.equal(terms.ready, true)
    assert.equal(terms.creditor_id, 'NL69ZZZ123456780000')
    assert.match(terms.authorisation, /binnen 8 weken na afschrijving/)
    assert.match(terms.authorisation_one_off, /eenmalige incasso-opdracht/)
    assert.equal((await sign({ iban: 'NL03ABNA0123456789', account_holder: 'Maria' })).status, 400)
    assert.equal((await sign({ iban: 'NL02ABNA0123456789', account_holder: 'Maria', consent: false })).status, 400)
    assert.equal((await sign({ iban: 'NL02ABNA0123456789', account_holder: 'Maria', place: '' })).status, 400)
    // Nobody can sign on behalf of another member, not even a manager.
    assert.equal((await sign({ iban: 'NL02ABNA0123456789', account_holder: 'Maria', user_id: '3' }, managerToken)).status, 400)

    const old = await sign({ iban: 'NL20INGB0001234567', account_holder: 'Maria Speler' })
    assert.equal(old.status, 201, old.text)
    const mandate = await sign({ iban: 'nl02 abna 0123 4567 89', account_holder: 'José Müller & Zn' })
    assert.equal(mandate.status, 201, mandate.text)
    assert.equal(mandate.data.status, 'active')
    assert.ok(mandate.data.consent_at)
    assert.match(mandate.data.consent_text, /Incassant-ID: NL69ZZZ123456780000/)
    assert.match(mandate.data.consent_text, new RegExp(`Kenmerk machtiging: ${mandate.data.id.replace(/-/g, '').toUpperCase()}`))
    assert.match(mandate.data.consent_text, /IBAN: NL02ABNA0123456789/)
    assert.match(mandate.data.consent_text, /Plaats: Amsterdam/)
    const mine = await apiReq('/mandates', { token: traineeToken })
    assert.equal(mine.data.find((x: any) => x.id === old.data.id).status, 'cancelled', 'new mandate replaces the old one')

    const mkInvoice = async (nr: string) =>
      (
        await apiReq('/invoices', {
          method: 'POST',
          token: managerToken,
          body: { invoice_number: nr, user_id: '3', amount: 25.5, vat_amount: 4.43, description: 'Lessen december', status: 'sent', due_date: '2027-04-01' },
        })
      ).data
    const inv = await mkInvoice('TEST-SDD-1')

    // Next weekday at least two days ahead (tomorrow may be a weekend day).
    const d = new Date(Date.now() + 2 * 86400000)
    while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1)
    const date = d.toISOString().slice(0, 10)

    const past = await apiReq('/sepa/batches', { method: 'POST', token: managerToken, body: { collection_date: '2020-01-02' } })
    assert.equal(past.status, 400)

    const batch = await apiReq('/sepa/batches', { method: 'POST', token: managerToken, body: { collection_date: date } })
    assert.equal(batch.status, 201, batch.text)

    const file = await fetch(`${BASE_URL}/sepa/batches/${batch.data.id}/file`, { headers: { Authorization: `Bearer ${managerToken}` } })
    const xml = await file.text()
    assert.match(xml, /urn:iso:std:iso:20022:tech:xsd:pain\.008\.001\.02/)
    assert.match(xml, new RegExp(`<NbOfTxs>${batch.data.tx_count}</NbOfTxs>`))
    assert.match(xml, /<Id>NL69ZZZ123456780000<\/Id>/)
    assert.match(xml, /<ReqdColltnDt>/)
    const ourTx = xml.split('<DrctDbtTxInf>').find((t) => t.includes('<EndToEndId>TEST-SDD-1</EndToEndId>'))!
    assert.ok(ourTx, 'invoice is in the batch')
    assert.match(ourTx, /<InstdAmt Ccy="EUR">25\.50<\/InstdAmt>/)
    assert.match(ourTx, /<IBAN>NL02ABNA0123456789<\/IBAN>/)
    assert.match(ourTx, /<Nm>Jose Muller Zn<\/Nm>/)
    assert.match(ourTx, new RegExp(`<MndtId>${mandate.data.id.replace(/-/g, '').toUpperCase()}</MndtId>`))
    assert.match(ourTx, new RegExp(`<DtOfSgntr>${mandate.data.consent_at.slice(0, 10)}</DtOfSgntr>`))
    // Our mandate was never collected before: its transaction sits in the FRST block.
    const frstBlock = xml.split('<PmtInf>').find((p) => p.includes('<SeqTp>FRST</SeqTp>'))!
    assert.ok(frstBlock.includes('<EndToEndId>TEST-SDD-1</EndToEndId>'))

    // Locked: no online payment, not in a second batch.
    const pay = await apiReq(`/invoices/${inv.id}/pay`, { method: 'POST', token: traineeToken, body: {} })
    assert.equal(pay.status, 409)
    const list = await apiReq('/sepa/batches', { token: managerToken })
    assert.equal(list.data.collectible.lessons.count, 0)

    const conf = await apiReq(`/sepa/batches/${batch.data.id}/confirm`, { method: 'POST', token: managerToken, body: {} })
    assert.equal(conf.status, 200, conf.text)
    const invAfter = await apiReq(`/invoices`, { token: managerToken })
    assert.equal(invAfter.data.find((i: any) => i.id === inv.id).status, 'paid')
    const again = await apiReq(`/sepa/batches/${batch.data.id}/confirm`, { method: 'POST', token: managerToken, body: {} })
    assert.equal(again.status, 400)

    // Second collection on the same mandate is RCUR; a batch not yet uploaded can be deleted.
    const inv2 = await mkInvoice('TEST-SDD-2')
    const batch2 = await apiReq('/sepa/batches', { method: 'POST', token: managerToken, body: { collection_date: date } })
    const xml2 = await (await fetch(`${BASE_URL}/sepa/batches/${batch2.data.id}/file`, { headers: { Authorization: `Bearer ${managerToken}` } })).text()
    const rcurBlock = xml2.split('<PmtInf>').find((p) => p.includes('<SeqTp>RCUR</SeqTp>'))!
    assert.ok(rcurBlock.includes('<EndToEndId>TEST-SDD-2</EndToEndId>'))
    const del = await apiReq(`/sepa/batches/${batch2.data.id}`, { method: 'DELETE', token: managerToken })
    assert.equal(del.status, 200)
    const pay2 = await apiReq(`/invoices/${inv2.id}/pay`, { method: 'POST', token: traineeToken, body: {} })
    assert.equal(pay2.status, 200)

    // Revoked by the member: their open invoices are no longer collected.
    assert.equal((await apiReq(`/mandates/${mandate.data.id}/revoke`, { method: 'POST', token: janToken, body: {} })).status, 403)
    const rev = await apiReq(`/mandates/${mandate.data.id}/revoke`, { method: 'POST', token: traineeToken, body: {} })
    assert.equal(rev.data.status, 'cancelled')
    await mkInvoice('TEST-SDD-3')
    const afterRevoke = await apiReq('/sepa/batches', { token: managerToken })
    assert.equal(afterRevoke.data.collectible.lessons.count, 0)
  })

  it('30. two companies: own series, VAT, IBAN, online payment, mandates and one-off (OOFF) direct debits', async () => {
    const sales = await apiReq('/admin/billing-profiles/sales', {
      method: 'PUT',
      token: managerToken,
      body: {
        company_name: 'CIC Shop BV',
        iban: 'NL20INGB0001234567',
        sepa_creditor_id: 'NL69ZZZ123456780000',
        invoice_footer: 'Verkoop: betaling binnen 7 dagen',
        payment_term_days: 7,
      },
    })
    assert.equal(sales.status, 200, sales.text)
    assert.equal(sales.data.vat_rate, 9)

    // Sales invoice: own number series, 9% VAT from the gross amount, due date from its own term.
    const inv = await apiReq('/invoices', {
      method: 'POST',
      token: managerToken,
      body: { user_id: '3', amount: 109, description: 'Racket', status: 'sent', billing_profile_id: 'sales' },
    })
    assert.equal(inv.status, 201, inv.text)
    assert.match(inv.data.invoice_number, new RegExp(`^VK-${new Date().getFullYear()}-\\d{4}$`))
    assert.equal(inv.data.vat_amount, 9)
    assert.equal(inv.data.billing_profile_id, 'sales')
    const listed = (await apiReq('/invoices', { token: traineeToken })).data.find((i: any) => i.id === inv.data.id)
    assert.equal(listed.billing_profile_id, 'sales', 'the invoice list says which company (PDF details, mandate form)')
    assert.equal(inv.data.due_date, new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10))
    const inv2 = await apiReq('/invoices', {
      method: 'POST',
      token: managerToken,
      body: { user_id: '3', amount: 50, description: 'Ballen', status: 'sent', billing_profile_id: 'sales' },
    })
    assert.equal(Number(inv2.data.invoice_number.slice(-4)), Number(inv.data.invoice_number.slice(-4)) + 1)
    assert.equal((await apiReq('/invoices', { method: 'POST', token: managerToken, body: { user_id: '3', amount: 1, billing_profile_id: 'x' } })).status, 400)
    // Per-invoice rate: the same company sometimes bills 21% instead of its default 9%.
    const inv21 = await apiReq('/invoices', {
      method: 'POST',
      token: managerToken,
      body: { user_id: '3', amount: 121, description: 'Shirt', status: 'sent', billing_profile_id: 'sales', vat_rate: 21 },
    })
    assert.equal(inv21.data.vat_amount, 21)
    assert.equal(inv.data.vat_amount, 9, 'default stays the company rate')
    assert.equal((await apiReq('/invoices', { method: 'POST', token: managerToken, body: { user_id: '3', amount: 1, vat_rate: 'x' } })).status, 400)

    // Multi-line invoice: 9% and 21% on one invoice, VAT per line, totals summed.
    const multi = await apiReq('/invoices', {
      method: 'POST',
      token: managerToken,
      body: {
        user_id: '3',
        status: 'draft',
        billing_profile_id: 'sales',
        lines: [
          { description: 'Ballen', amount: 10.9 }, // company default 9%
          { description: 'Shirt', amount: 36.3, vat_rate: 21 },
        ],
      },
    })
    assert.equal(multi.status, 201, multi.text)
    assert.equal(multi.data.amount, 47.2)
    assert.equal(multi.data.vat_amount, 0.9 + 6.3)
    assert.equal(multi.data.description, 'Ballen, Shirt')
    assert.deepEqual(multi.data.lines.map((l: any) => [l.vat_rate, l.vat_amount]), [[9, 0.9], [21, 6.3]])
    const listedMulti = (await apiReq('/invoices', { token: managerToken })).data.find((x: any) => x.id === multi.data.id)
    assert.equal(listedMulti.lines.length, 2)
    for (const lines of [[], [{ description: '', amount: 5 }], [{ description: 'x', amount: 5, vat_rate: 101 }], [{ description: 'Korting', amount: -5 }]]) {
      const bad = await apiReq('/invoices', { method: 'POST', token: managerToken, body: { user_id: '3', billing_profile_id: 'sales', lines } })
      assert.equal(bad.status, 400, JSON.stringify(lines))
    }
    // Editing the total drops the now-stale lines.
    const edited = await apiReq(`/invoices/${multi.data.id}`, { method: 'PUT', token: managerToken, body: { amount: 50 } })
    assert.equal(edited.data.lines, undefined)
    await apiReq(`/invoices/${multi.data.id}`, { method: 'PUT', token: managerToken, body: { status: 'cancelled' } })

    // Online payment goes to the lessons company only; sales invoices are paid by transfer.
    const pay = await apiReq(`/invoices/${inv.data.id}/pay`, { method: 'POST', token: traineeToken, body: {} })
    assert.equal(pay.status, 400)
    assert.match(pay.data.error, /NL20INGB0001234567/)

    // The lessons mandate does not cover sales: nothing to collect for sales yet.
    const before = await apiReq('/sepa/batches', { token: managerToken })
    assert.equal(before.data.collectible.sales.count, 0)

    // One-off mandate for one sales invoice only.
    const sign = (body: Record<string, unknown>) =>
      apiReq('/mandates', {
        method: 'POST',
        token: traineeToken,
        body: { account_holder: 'Maria Speler', iban: 'NL02ABNA0123456789', place: 'Amsterdam', consent: true, billing_profile_id: 'sales', ...body },
      })
    assert.equal((await sign({ mandate_type: 'one_off' })).status, 400, 'one-off needs an invoice')
    assert.equal((await sign({ mandate_type: 'yearly' })).status, 400)
    const oneOff = await sign({ mandate_type: 'one_off', invoice_id: inv.data.id })
    assert.equal(oneOff.status, 201, oneOff.text)
    assert.match(oneOff.data.consent_text, /^EENMALIGE SEPA-MACHTIGING/)
    assert.match(oneOff.data.consent_text, new RegExp(`Reden betaling: factuur ${inv.data.invoice_number}, EUR 109\\.00`))
    assert.match(oneOff.data.consent_text, /eenmalig een bedrag/)

    const d = new Date(Date.now() + 2 * 86400000)
    while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1)
    const date = d.toISOString().slice(0, 10)
    const batch = await apiReq('/sepa/batches', { method: 'POST', token: managerToken, body: { collection_date: date, billing_profile_id: 'sales' } })
    assert.equal(batch.status, 201, batch.text)
    assert.equal(batch.data.billing_profile_id, 'sales')
    assert.equal(batch.data.tx_count, 1, 'only the invoice of the one-off mandate')
    const xml = await (await fetch(`${BASE_URL}/sepa/batches/${batch.data.id}/file`, { headers: { Authorization: `Bearer ${managerToken}` } })).text()
    assert.match(xml, /<SeqTp>OOFF<\/SeqTp>/)
    assert.match(xml, /<Nm>CIC Shop BV<\/Nm>/)
    assert.match(xml, /<IBAN>NL20INGB0001234567<\/IBAN>/)
    assert.ok(!xml.includes('Ballen'))

    // A recurring sales mandate does not replace the one-off, and picks up the other open invoices.
    const rec = await sign({ mandate_type: 'recurring' })
    assert.equal(rec.status, 201, rec.text)
    assert.match(rec.data.consent_text, /^DOORLOPENDE SEPA-MACHTIGING/)
    const mine = await apiReq('/mandates', { token: traineeToken })
    assert.equal(mine.data.find((m: any) => m.id === oneOff.data.id).status, 'active')
    const after = await apiReq('/sepa/batches', { token: managerToken })
    assert.equal(after.data.collectible.sales.count, 2, 'Ballen + Shirt')

    // Confirming the OOFF batch does not mark the recurring mandate as collected (next is still FRST).
    await apiReq(`/sepa/batches/${batch.data.id}/confirm`, { method: 'POST', token: managerToken, body: {} })
    const batch2 = await apiReq('/sepa/batches', { method: 'POST', token: managerToken, body: { collection_date: date, billing_profile_id: 'sales' } })
    const xml2 = await (await fetch(`${BASE_URL}/sepa/batches/${batch2.data.id}/file`, { headers: { Authorization: `Bearer ${managerToken}` } })).text()
    assert.match(xml2, /<SeqTp>FRST<\/SeqTp>/)
    assert.ok(xml2.includes(`<EndToEndId>${inv2.data.invoice_number}</EndToEndId>`))
    await apiReq(`/sepa/batches/${batch2.data.id}`, { method: 'DELETE', token: managerToken })
  })

  it('31. VAT report: per company and rate, per calendar quarter, drafts excluded', async () => {
    const now = new Date()
    const quarter = `${now.getUTCFullYear()}-Q${Math.floor(now.getUTCMonth() / 3) + 1}`
    const report = async (range: string) => {
      const r = await apiReq(`/reports/summary?range=${range}`, { token: managerToken })
      assert.equal(r.status, 200, r.text)
      const at = (company: string, rate: number) =>
        r.data.vat_breakdown.find((c: any) => c.billing_profile_id === company).rates.find((x: any) => x.rate === rate) || { net: 0, vat: 0 }
      return { data: r.data, at }
    }
    const before = await report(quarter)
    const lines = [
      { description: 'Ballen', amount: 109, vat_rate: 9 },
      { description: 'Shirt', amount: 121, vat_rate: 21 },
    ]
    const sent = await apiReq('/invoices', { method: 'POST', token: managerToken, body: { user_id: '3', status: 'sent', billing_profile_id: 'sales', lines } })
    assert.equal(sent.status, 201, sent.text)
    await apiReq('/invoices', { method: 'POST', token: managerToken, body: { user_id: '3', status: 'draft', billing_profile_id: 'sales', lines } })
    const lesson = await apiReq('/invoices', { method: 'POST', token: managerToken, body: { user_id: '3', status: 'sent', amount: 60.5, description: 'Les' } })
    const after = await report(quarter)

    const delta = (company: string, rate: number) => {
      const a = after.at(company, rate)
      const b = before.at(company, rate)
      return [Math.round((a.net - b.net) * 100) / 100, Math.round((a.vat - b.vat) * 100) / 100]
    }
    assert.deepEqual(delta('sales', 9), [100, 9], 'draft not counted')
    assert.deepEqual(delta('sales', 21), [100, 21])
    assert.deepEqual(delta('lessons', 21), [50, 10.5], 'single-line invoice: rate derived from the amounts')
    const sales = after.data.vat_breakdown.find((c: any) => c.billing_profile_id === 'sales')
    assert.equal(sales.input_tax, 0, 'input tax estimate sits with the lessons company')
    assert.equal(sales.vat_payable, sales.vat_on_income)

    // A past quarter holds none of it.
    const old = await report('2000-Q1')
    assert.ok(old.data.vat_breakdown.every((c: any) => c.rates.length === 0))

    for (const id of [sent.data.id, lesson.data.id]) {
      await apiReq(`/invoices/${id}`, { method: 'PUT', token: managerToken, body: { status: 'cancelled' } })
    }
  })

  it('28. Tikkie: creates a payment request and reconciles only verified-paid webhooks', async () => {
    const set = await apiReq('/admin/billing-settings', {
      method: 'PUT',
      token: managerToken,
      body: { payment_provider: 'tikkie', tikkie_api_key: 'tikkie-test-api-key', tikkie_sandbox: true },
    })
    assert.equal(set.status, 200)
    assert.equal(set.data.active_payment_config.provider, 'tikkie')

    const inv = await apiReq('/invoices', {
      method: 'POST',
      token: managerToken,
      body: {
        invoice_number: 'TEST-TIKKIE-1',
        user_id: '3',
        amount: 42.5,
        vat_amount: 7.38,
        description: 'Tikkie Checkout met een lange omschrijving',
        status: 'sent',
        due_date: '2027-04-01',
      },
    })
    const pay = await apiReq(`/invoices/${inv.data.id}/pay`, { method: 'POST', token: traineeToken, body: {} })
    assert.equal(pay.status, 200, pay.text)
    assert.equal(pay.data.status, 'redirect')
    assert.equal(pay.data.provider, 'tikkie')
    assert.match(pay.data.checkoutUrl, /tikkie\.me\/pay\//)

    // Sandbox app token was fetched with the API key, then sent on the create call.
    assert.equal(tikkieMock.calls[0], 'POST /sandboxapps key=tikkie-test-api-key token=')
    // ...then polled until the new token is accepted (401 once), before being used.
    assert.deepEqual(tikkieMock.calls.slice(1, 4), [
      'GET /paymentrequests?pageNumber=0&pageSize=1 key=tikkie-test-api-key token=sandbox-app-token',
      'GET /paymentrequests?pageNumber=0&pageSize=1 key=tikkie-test-api-key token=sandbox-app-token',
      'POST /paymentrequests key=tikkie-test-api-key token=sandbox-app-token',
    ])
    const created = tikkieMock.requests.get(pay.data.externalId)!
    assert.equal(created.amountInCents, 4250)
    assert.ok(created.description.length <= 35)
    assert.ok(created.referenceId.length <= 35)

    // Unpaid request: a (possibly forged) notification must not settle the invoice.
    const early = await apiReq('/payments/webhook', {
      method: 'POST',
      body: { notificationType: 'PAYMENT', paymentRequestToken: pay.data.externalId, paymentToken: 'x' },
    })
    assert.equal(early.data.reconciled, false)

    created.paidCents = 4250
    const wh = await apiReq('/payments/webhook', {
      method: 'POST',
      body: { notificationType: 'PAYMENT', paymentRequestToken: pay.data.externalId, paymentToken: 'x' },
    })
    assert.equal(wh.data.reconciled, true)
    assert.equal(wh.data.invoice_id, inv.data.id)

    const reset = await apiReq('/admin/billing-settings', {
      method: 'PUT',
      token: managerToken,
      body: { payment_provider: 'auto', clear_tikkie_key: true },
    })
    assert.equal(reset.data.tikkie_configured, false)
  })
})
