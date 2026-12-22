// SEPA Core direct debit (incasso) file: pain.008.001.02, accepted by ABN AMRO
// for upload in Internet Bankieren Zakelijk and by its Business Account Payment API.

/** ISO 7064 mod 97-10 over an already rearranged alphanumeric string. */
function mod97(s: string): number {
  let rem = 0
  for (const ch of s) {
    const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch
    for (const d of v) rem = (rem * 10 + Number(d)) % 97
  }
  return rem
}

export function normalizeIban(iban: string): string {
  return String(iban || '').replace(/\s+/g, '').toUpperCase()
}

export function isValidIban(iban: string): boolean {
  const s = normalizeIban(iban)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false
  if (s.startsWith('NL') && s.length !== 18) return false
  return mod97(s.slice(4) + s.slice(0, 4)) === 1
}

/** Incassant-ID / SEPA Creditor Identifier, e.g. NL98ZZZ999999999990000.
 *  Positions 5-7 (business code, ZZZ) are excluded from the check digits. */
export function isValidCreditorId(id: string): boolean {
  const s = normalizeIban(id)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{3}[A-Z0-9]{1,28}$/.test(s)) return false
  if (s.startsWith('NL') && s.length !== 19) return false
  return mod97(s.slice(7) + s.slice(0, 4)) === 1
}

/** SEPA allows only a basic Latin set: strip accents, replace the rest. */
function sepaText(s: string, max: number): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9/\-?:().,'+ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

export interface SepaTx {
  endToEndId: string
  amount: number
  mandateId: string
  mandateSignedOn: string // YYYY-MM-DD
  sequence: 'FRST' | 'RCUR' | 'OOFF'
  debtorName: string
  debtorIban: string
  remittance: string
}

export interface SepaBatchInput {
  msgId: string
  createdAt: string // ISO timestamp
  collectionDate: string // YYYY-MM-DD
  creditorName: string
  creditorIban: string
  creditorId: string
  transactions: SepaTx[]
}

const money = (n: number) => (Math.round(n * 100) / 100).toFixed(2)
const sum = (txs: SepaTx[]) => money(txs.reduce((a, t) => a + Math.round(t.amount * 100), 0) / 100)
const NOTPROVIDED = '<FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId>'

export function buildPain008(b: SepaBatchInput): string {
  if (b.transactions.length === 0) throw new Error('No transactions')
  // Each sequence type (first, recurring, one-off) needs its own payment information block.
  const groups = (['FRST', 'RCUR', 'OOFF'] as const)
    .map((seq) => ({ seq, txs: b.transactions.filter((t) => t.sequence === seq) }))
    .filter((g) => g.txs.length > 0)

  const pmtInf = groups
    .map(
      ({ seq, txs }) => `<PmtInf>
<PmtInfId>${sepaText(`${b.msgId}-${seq}`, 35)}</PmtInfId>
<PmtMtd>DD</PmtMtd>
<BtchBookg>true</BtchBookg>
<NbOfTxs>${txs.length}</NbOfTxs>
<CtrlSum>${sum(txs)}</CtrlSum>
<PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl><LclInstrm><Cd>CORE</Cd></LclInstrm><SeqTp>${seq}</SeqTp></PmtTpInf>
<ReqdColltnDt>${b.collectionDate}</ReqdColltnDt>
<Cdtr><Nm>${sepaText(b.creditorName, 70)}</Nm></Cdtr>
<CdtrAcct><Id><IBAN>${normalizeIban(b.creditorIban)}</IBAN></Id></CdtrAcct>
<CdtrAgt>${NOTPROVIDED}</CdtrAgt>
<ChrgBr>SLEV</ChrgBr>
<CdtrSchmeId><Id><PrvtId><Othr><Id>${normalizeIban(b.creditorId)}</Id><SchmeNm><Prtry>SEPA</Prtry></SchmeNm></Othr></PrvtId></Id></CdtrSchmeId>
${txs
  .map(
    (t) => `<DrctDbtTxInf>
<PmtId><EndToEndId>${sepaText(t.endToEndId, 35)}</EndToEndId></PmtId>
<InstdAmt Ccy="EUR">${money(t.amount)}</InstdAmt>
<DrctDbtTx><MndtRltdInf><MndtId>${sepaText(t.mandateId, 35)}</MndtId><DtOfSgntr>${t.mandateSignedOn}</DtOfSgntr></MndtRltdInf></DrctDbtTx>
<DbtrAgt>${NOTPROVIDED}</DbtrAgt>
<Dbtr><Nm>${sepaText(t.debtorName, 70)}</Nm></Dbtr>
<DbtrAcct><Id><IBAN>${normalizeIban(t.debtorIban)}</IBAN></Id></DbtrAcct>
<RmtInf><Ustrd>${sepaText(t.remittance, 140)}</Ustrd></RmtInf>
</DrctDbtTxInf>`,
  )
  .join('\n')}
</PmtInf>`,
    )
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.008.001.02" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<CstmrDrctDbtInitn>
<GrpHdr>
<MsgId>${sepaText(b.msgId, 35)}</MsgId>
<CreDtTm>${b.createdAt.slice(0, 19)}</CreDtTm>
<NbOfTxs>${b.transactions.length}</NbOfTxs>
<CtrlSum>${sum(b.transactions)}</CtrlSum>
<InitgPty><Nm>${sepaText(b.creditorName, 70)}</Nm></InitgPty>
</GrpHdr>
${pmtInf}
</CstmrDrctDbtInitn>
</Document>
`
}

// ─── Mandate (machtiging) ────────────────────────────────────────────────────

/** Mandate reference (kenmerk machtiging) as sent in pain.008 MndtId. */
export const mandateReference = (mandateId: string) => mandateId.replace(/-/g, '').toUpperCase()

export type MandateType = 'recurring' | 'one_off'

/** Standard Dutch SEPA authorisation text for a recurring (doorlopende) or one-off (eenmalige) Core mandate. */
export function mandateAuthorisation(creditorName: string, type: MandateType = 'recurring'): string {
  const [orders, how] = type === 'one_off' ? ['een eenmalige incasso-opdracht', 'eenmalig'] : ['doorlopende incasso-opdrachten', 'doorlopend']
  return (
    `Door het geven van deze machtiging geeft u toestemming aan ${creditorName} om ${orders} ` +
    `te sturen naar uw bank om een bedrag van uw rekening af te schrijven en aan uw bank ` +
    `om ${how} een bedrag van uw rekening af te schrijven overeenkomstig de opdracht van ${creditorName}. ` +
    `Als u het niet eens bent met deze afschrijving kunt u deze laten terugboeken. Neem hiervoor binnen ` +
    `8 weken na afschrijving contact op met uw bank. Vraag uw bank naar de voorwaarden.`
  )
}

export interface MandateDocInput {
  type: MandateType
  /** One-off only: what is collected, e.g. 'factuur VK-2026-0001, € 45,00'. */
  concerns?: string
  creditorName: string
  creditorAddress: string
  creditorId: string
  reference: string
  debtorName: string
  debtorIban: string
  place: string
  signedAt: string // ISO timestamp
}

/** The full mandate as the debtor agreed to it; stored verbatim as evidence. */
export function buildMandateDocument(m: MandateDocInput): string {
  return [
    m.type === 'one_off' ? 'EENMALIGE SEPA-MACHTIGING' : 'DOORLOPENDE SEPA-MACHTIGING',
    '',
    `Naam incassant: ${m.creditorName}`,
    `Adres incassant: ${m.creditorAddress || '-'}`,
    `Incassant-ID: ${m.creditorId}`,
    `Kenmerk machtiging: ${m.reference}`,
    m.type === 'one_off'
      ? `Reden betaling: ${m.concerns}`
      : `Reden betaling: lessen, pakketten en overige facturen van ${m.creditorName}`,
    '',
    mandateAuthorisation(m.creditorName, m.type),
    '',
    `Naam rekeninghouder: ${m.debtorName}`,
    `IBAN: ${normalizeIban(m.debtorIban)}`,
    `Plaats: ${m.place}`,
    `Datum: ${m.signedAt.slice(0, 10)}`,
    `Akkoord gegeven: online, ${m.signedAt}`,
  ].join('\n')
}
