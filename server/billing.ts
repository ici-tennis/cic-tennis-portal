import db from './db.js'

// Billing profiles: the two companies that invoice through the portal.
// 'lessons' (lessons, packages, court rental) banks with ABN AMRO,
// 'sales' (shop sales) with ING. Each has its own details, VAT and series.

export type BillingProfileId = 'lessons' | 'sales'
export const BILLING_PROFILE_IDS: BillingProfileId[] = ['lessons', 'sales']

export interface BillingProfile {
  id: BillingProfileId
  label: string
  company_name: string
  company_address: string
  kvk_number: string
  vat_number: string
  iban: string
  sepa_creditor_id: string
  vat_rate: number
  invoice_footer: string
  invoice_prefix: string
  payment_term_days: number
  online_payments: number
  next_invoice_seq: number
}

export const isBillingProfileId = (v: unknown): v is BillingProfileId =>
  typeof v === 'string' && (BILLING_PROFILE_IDS as string[]).includes(v)

export function getBillingProfile(id: string | null | undefined): BillingProfile {
  const pid = isBillingProfileId(id) ? id : 'lessons'
  return db.prepare('SELECT * FROM billing_profiles WHERE id = ?').get(pid) as BillingProfile
}

export function listBillingProfiles(): BillingProfile[] {
  return db.prepare("SELECT * FROM billing_profiles ORDER BY CASE id WHEN 'lessons' THEN 0 ELSE 1 END").all() as BillingProfile[]
}

/** What any logged-in user may see (shown on invoices and mandate forms). */
export function publicBillingProfile(p: BillingProfile) {
  return {
    id: p.id,
    label: p.label,
    company_name: p.company_name,
    company_address: p.company_address,
    kvk_number: p.kvk_number,
    vat_number: p.vat_number,
    iban: p.iban,
    sepa_creditor_id: p.sepa_creditor_id,
    vat_rate: p.vat_rate,
    invoice_footer: p.invoice_footer,
    online_payments: Boolean(p.online_payments),
  }
}

/** Next number in the company's own unbroken series, e.g. VK-2026-0001. */
export function nextInvoiceNumber(profileId: string): string {
  const p = getBillingProfile(profileId)
  const year = new Date().getFullYear()
  const bump = db.prepare('UPDATE billing_profiles SET next_invoice_seq = next_invoice_seq + 1 WHERE id = ? RETURNING next_invoice_seq')
  const exists = db.prepare('SELECT 1 FROM invoices WHERE invoice_number = ?')
  // Skips numbers already taken (e.g. typed in by hand), so the series never collides.
  for (;;) {
    const { next_invoice_seq } = bump.get(p.id) as { next_invoice_seq: number }
    const nr = `${p.invoice_prefix}${year}-${String(next_invoice_seq).padStart(4, '0')}`
    if (!exists.get(nr)) return nr
  }
}

export const cents = (n: number) => Math.round(n * 100) / 100

/** VAT contained in a price that includes VAT. */
export const vatFromGross = (gross: number, ratePct: number) => cents(gross - gross / (1 + ratePct / 100))

/** VAT to add on top of a price without VAT. */
export const vatOnNet = (net: number, ratePct: number) => cents((net * ratePct) / 100)

export function dueDateFor(profileId: string, from = new Date()): string {
  const days = getBillingProfile(profileId).payment_term_days
  return new Date(from.getTime() + days * 86400000).toISOString().slice(0, 10)
}
