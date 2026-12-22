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
  sequence: 'FRST' | 'RCUR'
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
  // FRST and RCUR must be in separate payment information blocks.
  const groups = (['FRST', 'RCUR'] as const)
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
