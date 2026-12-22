/**
 * PDF invoice generation using jsPDF.
 * Creates a real downloadable PDF with full invoice details.
 */
import { jsPDF } from 'jspdf'
import type { Invoice } from '../types'
import type { BillingProfilePublic } from '../hooks/useApiData'
import { formatCurrency, formatDate } from '../lib/utils'

export function generateInvoicePDF(invoice: Invoice, profile?: BillingProfilePublic): void {
  const doc = new jsPDF()
  const pageWidth = doc.internal.pageSize.getWidth()
  const companyName = profile?.company_name?.trim() || 'CIC Tennis Academy'

  // ─── Header ────────────────────────────────────────────────────────
  doc.setFontSize(24)
  doc.setFont('helvetica', 'bold')
  doc.text(companyName, 14, 25)

  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(100)
  let headerY = 32
  if (profile?.company_address?.trim()) {
    doc.text(profile.company_address.trim(), 14, headerY)
    headerY += 5
  }
  const taxParts = [
    profile?.kvk_number?.trim() ? `KVK: ${profile.kvk_number.trim()}` : '',
    profile?.vat_number?.trim() ? `BTW: ${profile.vat_number.trim()}` : '',
  ].filter(Boolean)
  if (taxParts.length > 0) {
    doc.text(taxParts.join(' | '), 14, headerY)
    headerY += 5
  }
  if (profile?.iban?.trim()) {
    doc.text(`IBAN: ${profile.iban.trim()}`, 14, headerY)
  }

  // ─── Invoice title ─────────────────────────────────────────────────
  doc.setFontSize(18)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(0)
  doc.text('FACTUUR', pageWidth - 14, 25, { align: 'right' })

  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(100)
  doc.text(`Factuurnummer: ${invoice.invoice_number}`, pageWidth - 14, 33, { align: 'right' })
  doc.text(`Datum: ${formatDate(invoice.created_at)}`, pageWidth - 14, 39, { align: 'right' })
  doc.text(`Vervaldatum: ${formatDate(invoice.due_date)}`, pageWidth - 14, 45, { align: 'right' })

  // ─── Status badge ──────────────────────────────────────────────────
  const statusColors: Record<string, [number, number, number]> = {
    paid: [34, 197, 94],
    sent: [234, 179, 8],
    overdue: [239, 68, 68],
    draft: [156, 163, 175],
    cancelled: [156, 163, 175],
  }
  const color = statusColors[invoice.status] || [156, 163, 175]
  doc.setTextColor(...color)
  doc.setFont('helvetica', 'bold')
  doc.text(invoice.status.toUpperCase(), pageWidth - 14, 52, { align: 'right' })

  // ─── Divider ───────────────────────────────────────────────────────
  doc.setDrawColor(200)
  doc.line(14, 58, pageWidth - 14, 58)

  // ─── Bill to ───────────────────────────────────────────────────────
  doc.setTextColor(0)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.text('Factuur aan:', 14, 68)

  doc.setFont('helvetica', 'normal')
  doc.text(invoice.user?.full_name || 'Klant', 14, 74)
  doc.text(invoice.user?.email || '', 14, 80)

  // ─── Table header ─────────────────────────────────────────────────
  const tableTop = 95
  doc.setFillColor(245, 245, 245)
  doc.rect(14, tableTop - 5, pageWidth - 28, 10, 'F')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.text('Omschrijving', 18, tableTop + 1)
  doc.text('BTW', pageWidth - 60, tableTop + 1, { align: 'right' })
  doc.text('Bedrag excl.', pageWidth - 18, tableTop + 1, { align: 'right' })

  // ─── Table rows ────────────────────────────────────────────────────
  // Single-line invoices have no stored lines: rebuild one, deriving the rate from the amounts.
  const net = invoice.amount - invoice.vat_amount
  const derivedRate = net > 0 ? [0, 9, 21].reduce((a, b) => (Math.abs(b - (invoice.vat_amount / net) * 100) < Math.abs(a - (invoice.vat_amount / net) * 100) ? b : a)) : 0
  const lines = invoice.lines?.length
    ? invoice.lines
    : [{ description: invoice.description, amount: invoice.amount, vat_rate: derivedRate, vat_amount: invoice.vat_amount }]
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  let rowY = tableTop + 12
  for (const line of lines) {
    if (rowY > 240) {
      doc.addPage()
      rowY = 20
    }
    doc.text(doc.splitTextToSize(line.description, pageWidth - 100)[0], 18, rowY)
    doc.text(`${line.vat_rate}%`, pageWidth - 60, rowY, { align: 'right' })
    doc.text(formatCurrency(line.amount - line.vat_amount), pageWidth - 18, rowY, { align: 'right' })
    rowY += 7
  }

  // ─── Totals ────────────────────────────────────────────────────────
  const vatByRate = new Map<number, number>()
  for (const l of lines) vatByRate.set(l.vat_rate, (vatByRate.get(l.vat_rate) || 0) + l.vat_amount)
  const rates = [...vatByRate.keys()].sort((a, b) => a - b)
  if (rowY + rates.length * 8 + 50 > 270) {
    doc.addPage()
    rowY = 20
  }
  let totalsY = rowY + 8
  doc.setDrawColor(200)
  doc.line(pageWidth / 2, totalsY - 5, pageWidth - 14, totalsY - 5)

  doc.setFontSize(9)
  doc.text('Subtotaal:', pageWidth / 2 + 5, totalsY + 2)
  doc.text(formatCurrency(net), pageWidth - 18, totalsY + 2, { align: 'right' })

  for (const rate of rates) {
    totalsY += 8
    doc.text(`BTW (${rate}%):`, pageWidth / 2 + 5, totalsY + 2)
    doc.text(formatCurrency(vatByRate.get(rate)!), pageWidth - 18, totalsY + 2, { align: 'right' })
  }
  totalsY -= 8

  doc.setDrawColor(200)
  doc.line(pageWidth / 2, totalsY + 14, pageWidth - 14, totalsY + 14)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Totaal:', pageWidth / 2 + 5, totalsY + 23)
  doc.text(formatCurrency(invoice.amount), pageWidth - 18, totalsY + 23, { align: 'right' })

  // ─── Payment info ──────────────────────────────────────────────────
  if (invoice.status === 'paid' && invoice.paid_at) {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(34, 197, 94)
    doc.text(`Betaald op: ${formatDate(invoice.paid_at)}`, 14, totalsY + 45)
  } else if (profile?.iban?.trim()) {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(80)
    doc.text(
      `Gelieve te voldoen o.v.v. ${invoice.invoice_number} op IBAN ${profile.iban.trim()} t.n.v. ${companyName}`,
      14,
      totalsY + 45,
    )
  }

  // ─── Footer ────────────────────────────────────────────────────────
  const footerY = doc.internal.pageSize.getHeight() - 20
  doc.setTextColor(150)
  doc.setFontSize(8)
  const footerText = profile?.invoice_footer?.trim()
    ? profile.invoice_footer.trim()
    : `${companyName} — Gegenereerd op ${formatDate(new Date())}`
  doc.text(footerText, pageWidth / 2, footerY, { align: 'center' })

  // ─── Save ──────────────────────────────────────────────────────────
  doc.save(`${invoice.invoice_number}.pdf`)
}

/**
 * Generate a financial report PDF (for club or tax exports)
 */
/** Copy of a SEPA mandate exactly as the member agreed to it. */
export function generateMandatePDF(consentText: string, reference: string): void {
  const doc = new jsPDF()
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(doc.splitTextToSize(consentText, doc.internal.pageSize.getWidth() - 28), 14, 20)
  doc.save(`SEPA-machtiging-${reference}.pdf`)
}

export function generateReportPDF(data: {
  title: string
  period: string
  sections: { heading: string; rows: { label: string; value: string }[] }[]
}): void {
  const doc = new jsPDF()
  const pageWidth = doc.internal.pageSize.getWidth()

  doc.setFontSize(20)
  doc.setFont('helvetica', 'bold')
  doc.text('CIC Tennis', 14, 20)

  doc.setFontSize(16)
  doc.text(data.title, 14, 32)

  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(100)
  doc.text(`Periode: ${data.period}`, 14, 40)
  doc.text(`Gegenereerd: ${formatDate(new Date())}`, 14, 46)

  doc.setDrawColor(200)
  doc.line(14, 50, pageWidth - 14, 50)

  let y = 60
  for (const section of data.sections) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.setTextColor(0)
    doc.text(section.heading, 14, y)
    y += 8

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    for (const row of section.rows) {
      doc.setTextColor(80)
      doc.text(row.label, 18, y)
      doc.setTextColor(0)
      doc.text(row.value, pageWidth - 18, y, { align: 'right' })
      y += 7
    }
    y += 5
  }

  const footerY = doc.internal.pageSize.getHeight() - 20
  doc.setTextColor(150)
  doc.setFontSize(8)
  doc.text('CIC Tennis Platform — Financieel Rapport', pageWidth / 2, footerY, { align: 'center' })

  const filename = data.title.toLowerCase().replace(/\s+/g, '_') + '.pdf'
  doc.save(filename)
}
