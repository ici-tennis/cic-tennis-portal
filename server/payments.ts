import crypto from 'node:crypto'
import { getAcademySetting, setAcademySetting } from './db.js'

export type PaymentProviderName = 'mollie' | 'stripe' | 'tikkie' | 'simulation'

export interface PaymentProviderConfig {
  provider: PaymentProviderName
  live: boolean
  supportedMethods: ('sepa' | 'wero' | 'ideal')[]
}

export function getActiveMollieKey(): string {
  return getAcademySetting('mollie_api_key') || process.env.MOLLIE_API_KEY || ''
}

export function getActiveStripeKey(): string {
  return getAcademySetting('stripe_secret_key') || process.env.STRIPE_SECRET_KEY || ''
}

// ─── Tikkie (ABN AMRO) ───────────────────────────────────────────────────────
// Sandbox until tikkie_sandbox is explicitly set to '0'.

export function getActiveTikkieKey(): string {
  return getAcademySetting('tikkie_api_key') || process.env.TIKKIE_API_KEY || ''
}

export function isTikkieSandbox(): boolean {
  return (getAcademySetting('tikkie_sandbox') || process.env.TIKKIE_SANDBOX || '1') !== '0'
}

function tikkieBaseUrl(): string {
  if (process.env.TIKKIE_API_URL) return process.env.TIKKIE_API_URL
  return isTikkieSandbox()
    ? 'https://api-sandbox.abnamro.com/v2/tikkie'
    : 'https://api.abnamro.com/v2/tikkie'
}

async function tikkieFetch(path: string, init: { method?: string; body?: unknown; appToken?: boolean } = {}) {
  const headers: Record<string, string> = {
    'API-Key': getActiveTikkieKey(),
    Accept: 'application/json',
    'Content-Type': 'application/json',
  }
  if (init.appToken !== false) headers['X-App-Token'] = await getTikkieAppToken()
  const res = await fetch(`${tikkieBaseUrl()}${path}`, {
    method: init.method || 'GET',
    headers,
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  })
  const data = (await res.json().catch(() => ({}))) as any
  if (!res.ok) {
    const msg = data?.errors?.[0]?.message || data?.errors?.[0]?.code || res.statusText
    throw new Error(`Tikkie ${path} failed (${res.status}): ${msg}`)
  }
  return data
}

// Production app tokens come from the Tikkie Business Portal; in sandbox we
// create one on first use and keep it.
async function getTikkieAppToken(): Promise<string> {
  const stored = getAcademySetting('tikkie_app_token') || process.env.TIKKIE_APP_TOKEN || ''
  if (stored || !isTikkieSandbox()) return stored
  const data = await tikkieFetch('/sandboxapps', { method: 'POST', appToken: false })
  if (!data.appToken) throw new Error('Tikkie sandbox did not return an appToken')
  await waitForTikkieAppToken(data.appToken)
  setAcademySetting('tikkie_app_token', data.appToken)
  return data.appToken
}

// A fresh sandbox token is rejected ("appToken is in an invalid format", 401)
// for a few seconds after /sandboxapps; poll a cheap read until it is accepted.
async function waitForTikkieAppToken(appToken: string, attempts = 10): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(`${tikkieBaseUrl()}/paymentrequests?pageNumber=0&pageSize=1`, {
      headers: { 'API-Key': getActiveTikkieKey(), 'X-App-Token': appToken, Accept: 'application/json' },
    })
    if (res.status !== 401) return
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error('Tikkie sandbox app token was not activated in time, try again')
}

export async function getTikkiePaymentRequest(token: string): Promise<{
  paymentRequestToken: string
  referenceId?: string
  amountInCents?: number
  status: string
  numberOfPayments?: number
  totalAmountPaidInCents?: number
}> {
  return tikkieFetch(`/paymentrequests/${encodeURIComponent(token)}`)
}

/** Registers our webhook URL for payment notifications (one subscription per app). */
export async function subscribeTikkieWebhook(url: string): Promise<string> {
  const data = await tikkieFetch('/paymentrequestssubscription', { method: 'POST', body: { url } })
  return String(data.subscriptionId || '')
}

function resolveActiveGateway(): { provider: PaymentProviderName; key: string } {
  const pref = getAcademySetting('payment_provider') || 'auto'
  const mollieKey = getActiveMollieKey()
  const stripeKey = getActiveStripeKey()
  const tikkieKey = getActiveTikkieKey()

  if (pref === 'direct') {
    return { provider: 'simulation', key: '' }
  }
  if (pref === 'tikkie') {
    return tikkieKey ? { provider: 'tikkie', key: tikkieKey } : { provider: 'simulation', key: '' }
  }
  if (pref === 'mollie') {
    return mollieKey ? { provider: 'mollie', key: mollieKey } : { provider: 'simulation', key: '' }
  }
  if (pref === 'stripe') {
    return stripeKey ? { provider: 'stripe', key: stripeKey } : { provider: 'simulation', key: '' }
  }
  if (mollieKey) return { provider: 'mollie', key: mollieKey }
  if (stripeKey) return { provider: 'stripe', key: stripeKey }
  if (tikkieKey) return { provider: 'tikkie', key: tikkieKey }
  return { provider: 'simulation', key: '' }
}

export function getPaymentProviderConfig(): PaymentProviderConfig {
  const { provider } = resolveActiveGateway()
  return {
    provider,
    live: provider !== 'simulation',
    supportedMethods: ['sepa', 'wero', 'ideal'],
  }
}

export async function createPaymentIntent(params: {
  amount: number
  description: string
  method: string
  metadata?: Record<string, string>
  redirectUrl?: string
}): Promise<{
  provider: PaymentProviderName
  externalId: string
  checkoutUrl?: string
  status: string
}> {
  const active = resolveActiveGateway()
  if (active.provider === 'mollie') {
    const mollieKey = active.key
    const res = await fetch('https://api.mollie.com/v2/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mollieKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: {
          currency: 'EUR',
          value: params.amount.toFixed(2),
        },
        description: params.description,
        redirectUrl: params.redirectUrl || `${process.env.APP_URL || 'http://localhost:5173'}/billing`,
        metadata: params.metadata,
      }),
    })
    if (!res.ok) {
      throw new Error(`Mollie payment creation failed (${res.status})`)
    }
    const data = (await res.json()) as any
    return {
      provider: 'mollie',
      externalId: data.id,
      checkoutUrl: data._links?.checkout?.href,
      status: data.status || 'open',
    }
  }

  if (active.provider === 'stripe') {
    const stripeKey = active.key
    const body = new URLSearchParams({
      amount: String(Math.round(params.amount * 100)),
      currency: 'eur',
      description: params.description,
      'automatic_payment_methods[enabled]': 'true',
    })
    if (params.metadata) {
      for (const [k, v] of Object.entries(params.metadata)) {
        body.set(`metadata[${k}]`, v)
      }
    }
    const res = await fetch('https://api.stripe.com/v1/payment_intents', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    })
    if (!res.ok) {
      throw new Error(`Stripe payment intent failed (${res.status})`)
    }
    const data = (await res.json()) as any
    return {
      provider: 'stripe',
      externalId: data.id,
      status: data.status || 'requires_payment_method',
    }
  }

  if (active.provider === 'tikkie') {
    // Tikkie limits description and referenceId to 35 chars; referenceId is
    // the invoice id without dashes (a UUID fits) so the webhook can find it.
    const referenceId = (params.metadata?.invoice_id || '').replace(/-/g, '')
    if (referenceId.length > 35) throw new Error('Invoice id too long for Tikkie referenceId')
    const data = await tikkieFetch('/paymentrequests', {
      method: 'POST',
      body: {
        description: params.description.slice(0, 35),
        amountInCents: Math.round(params.amount * 100),
        ...(referenceId ? { referenceId } : {}),
      },
    })
    return {
      provider: 'tikkie',
      externalId: data.paymentRequestToken,
      checkoutUrl: data.url,
      status: data.status || 'OPEN',
    }
  }

  return {
    provider: 'simulation',
    externalId: `sim_${crypto.randomUUID().slice(0, 16)}`,
    status: 'paid',
  }
}
