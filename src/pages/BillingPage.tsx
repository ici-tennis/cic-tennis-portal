import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { isManager, formatCurrency, formatDate } from '../lib/utils'
import { StatsCard } from '../components/StatsCard'
import { Dialog, Button, Input, Select, Badge } from '../components/ui'
import { CreditCard, Package, Receipt, Plus, Check, Download, ArrowUpRight, ArrowDownLeft, DollarSign, Loader2, X, RotateCcw, Pencil, Calculator } from 'lucide-react'
import { generateInvoicePDF, generateMandatePDF } from '../services/pdf'
import { apiDownload } from '../services/api'
import {
  useAcademyProfile,
  useBillingMutations,
  useInvoices,
  useMandates,
  useMandateTerms,
  usePaymentConfig,
  usePaymentMethods,
  usePayouts,
  useSepaBatches,
  useSepaBatchMutations,
  useSettingsMutation,
  useTransactions,
  useUserPackageMutations,
  useUserPackages,
  useUsers,
  useUserSettings,
} from '../hooks/useApiData'
import type { Invoice, PaymentMethod, Transaction, UserPackage } from '../types'

type Tab = 'overview' | 'mandates' | 'wero' | 'invoices' | 'packages' | 'payouts'

export default function BillingPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()

  const { data: transactions = [] } = useTransactions()
  const { data: invoices = [] } = useInvoices()
  const { data: mandates = [] } = useMandates()
  const { data: payouts = [] } = usePayouts()
  const { data: packages = [] } = useUserPackages()
  const { data: users = [] } = useUsers()
  const { data: userPaymentMethods = {} } = usePaymentMethods()
  const { data: userSettings = {} } = useUserSettings()
  const { data: paymentConfig } = usePaymentConfig()
  const { data: academyProfile } = useAcademyProfile()

  const {
    createInvoice,
    updateInvoice,
    payInvoice,
    createMandate,
    revokeMandate,
    createPayout,
    calculatePayout,
    updatePayout,
    approvePayout,
    processRefund,
    activateWero,
  } = useBillingMutations()
  const { updateUserPackage } = useUserPackageMutations()
  const saveSettings = useSettingsMutation()

  const [tab, setTab] = useState<Tab>('overview')
  const [mandateOpen, setMandateOpen] = useState(false)
  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [mandateIban, setMandateIban] = useState('')
  const [mandateHolder, setMandateHolder] = useState('')
  const [mandatePlace, setMandatePlace] = useState('')
  const [mandateConsent, setMandateConsent] = useState(false)
  const { data: mandateTerms } = useMandateTerms(mandateOpen)
  const [invClient, setInvClient] = useState('')
  const [invDesc, setInvDesc] = useState('')
  const [invAmount, setInvAmount] = useState('')
  const [invDue, setInvDue] = useState('')
  const [processing, setProcessing] = useState(false)
  const [weroPhone, setWeroPhone] = useState('')
  const [weroOpen, setWeroOpen] = useState(false)
  const [payoutOpen, setPayoutOpen] = useState(false)
  const [payoutAmount, setPayoutAmount] = useState('')
  const [payoutLessons, setPayoutLessons] = useState('10')
  const [payoutPeriodStart, setPayoutPeriodStart] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10)
  })
  const [payoutPeriodEnd, setPayoutPeriodEnd] = useState(() => new Date().toISOString().slice(0, 10))
  const [refundInvoice, setRefundInvoice] = useState<Invoice | null>(null)
  const [refundTransaction, setRefundTransaction] = useState<Transaction | null>(null)
  const [refundTxAmount, setRefundTxAmount] = useState('')
  const [editPackage, setEditPackage] = useState<UserPackage | null>(null)
  const [editLessons, setEditLessons] = useState('')
  const [cancelPackageId, setCancelPackageId] = useState<string | null>(null)
  const [refundPackageId, setRefundPackageId] = useState<string | null>(null)

  const manager = user ? isManager(user.role) : false
  const isCoach = user?.role === 'coach'
  const allowedMethods: PaymentMethod[] = user
    ? (userPaymentMethods[user.id] ?? user.allowed_payment_methods ?? ['sepa'])
    : ['sepa']

  const weroProfileId = (() => {
    const raw = userSettings.wero_profile || ''
    try {
      const parsed = JSON.parse(raw)
      return typeof parsed === 'string' ? parsed : raw
    } catch {
      return raw
    }
  })()

  const myTransactions = manager ? transactions : transactions.filter((tx) => tx.user_id === user?.id)
  const myInvoices = manager ? invoices : invoices.filter((inv) => inv.user_id === user?.id)
  const myMandates = manager ? mandates : mandates.filter((m) => m.user_id === user?.id)
  const myPackages = manager ? packages : packages.filter((p) => p.user_id === user?.id)

  const totalVolume = manager
    ? myTransactions
        .filter((tx) => tx.category !== 'refund' && tx.category !== 'payout')
        .reduce((a, tx) => a + Math.abs(tx.amount), 0) -
      myTransactions
        .filter((tx) => tx.category === 'refund')
        .reduce((a, tx) => a + Math.abs(tx.amount), 0)
    : myTransactions
        .filter((tx) => tx.category !== 'refund' && tx.category !== 'payout')
        .reduce((a, tx) => a + Math.abs(tx.amount), 0) -
      myTransactions
        .filter((tx) => tx.category === 'refund')
        .reduce((a, tx) => a + Math.abs(tx.amount), 0)

  const clientUsers = users.filter((u) => u.role === 'trainee' || u.role === 'coach')

  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: t('reports.overview') },
    ...(allowedMethods.includes('sepa') || manager ? [{ id: 'mandates' as Tab, label: t('billing.sepaMandate') }] : []),
    ...(allowedMethods.includes('wero') || manager ? [{ id: 'wero' as Tab, label: 'Wero' }] : []),
    { id: 'invoices', label: t('billing.invoices') },
    ...(user?.role === 'trainee' || isCoach || manager ? [{ id: 'packages' as Tab, label: t('billing.activePackages') }] : []),
    ...(manager || isCoach ? [{ id: 'payouts' as Tab, label: t('billing.coachPayments') }] : []),
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">{t('billing.title')}</h1>
          <p className="text-sm text-[var(--color-text-secondary)]">{t('billing.subtitle')}</p>
        </div>
        {manager && paymentConfig && (
          <Badge variant={paymentConfig.live ? 'success' : 'info'}>
            {paymentConfig.live
              ? `${paymentConfig.provider.toUpperCase()} Live`
              : t('billing.directInvoicing')}
          </Badge>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatsCard title={t('billing.totalSpent')} value={formatCurrency(Math.max(0, totalVolume))} icon={<CreditCard className="w-5 h-5" />} />
        <StatsCard title={t('billing.activePackages')} value={myPackages.filter((p) => p.active).length} icon={<Package className="w-5 h-5" />} variant="success" />
        <StatsCard title={t('billing.transactions')} value={myTransactions.length} icon={<Receipt className="w-5 h-5" />} variant="info" />
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-1.5 overflow-x-auto">
        {tabs.map((tb) => (
          <button key={tb.id} onClick={() => setTab(tb.id)} className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${tab === tb.id ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-400' : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]'}`}>
            {tb.label}
          </button>
        ))}
      </div>

      {/* Overview / Transactions */}
      {tab === 'overview' && (
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)]">
          <div className="p-4 border-b border-[var(--color-border)] flex items-center justify-between">
            <h2 className="font-semibold">{t('billing.transactions')}</h2>
          </div>
          <div className="divide-y divide-[var(--color-border)]">
            {myTransactions.length === 0 ? (
              <p className="p-8 text-center text-[var(--color-text-tertiary)]">{t('billing.noTransactions')}</p>
            ) : myTransactions.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between p-4 hover:bg-[var(--color-surface-secondary)] transition-colors">
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${tx.type === 'income' ? 'bg-primary-100 dark:bg-primary-900/20' : 'bg-red-100 dark:bg-red-900/20'}`}>
                    {tx.type === 'income' ? <ArrowDownLeft className="w-4 h-4 text-primary-600" /> : <ArrowUpRight className="w-4 h-4 text-red-600" />}
                  </div>
                  <div>
                    <p className="text-sm font-medium">{tx.description}</p>
                    <p className="text-xs text-[var(--color-text-tertiary)]">{formatDate(tx.created_at)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-sm font-semibold ${tx.type === 'income' ? 'text-primary-600' : 'text-red-600'}`}>
                    {tx.type === 'income' ? '+' : '-'}{formatCurrency(Math.abs(tx.amount))}
                  </span>
                  {manager && tx.category !== 'refund' && (
                    <Button size="sm" variant="ghost" title={t('billing.refundPlayer')} onClick={() => { setRefundTransaction(tx); setRefundTxAmount(String(Math.abs(tx.amount))) }}><RotateCcw className="w-3.5 h-3.5" /></Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SEPA Mandates */}
      {tab === 'mandates' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={() => setMandateOpen(true)} size="sm"><Plus className="w-4 h-4" /> {t('billing.createMandate')}</Button>
          </div>
          {manager && <SepaBatchesPanel />}
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] divide-y divide-[var(--color-border)]">
            {myMandates.length === 0 ? (
              <p className="p-8 text-center text-[var(--color-text-tertiary)]">{t('billing.noMandates', 'Geen mandaten gevonden')}</p>
            ) : myMandates.map((m) => {
              const signed = Boolean(m.consent_at)
              const live = m.status === 'active' && signed
              return (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-medium">{m.account_holder}{manager && m.user ? ` · ${m.user.full_name}` : ''}</p>
                  <p className="text-xs text-[var(--color-text-secondary)] font-mono">{m.iban}</p>
                  <p className="text-xs text-[var(--color-text-tertiary)]">
                    {signed ? `${t('billing.mandateReference')}: ${m.reference} · ${t('billing.mandateSigned')} ${formatDate(m.consent_at!)}` : `${t('billing.created')}: ${formatDate(m.created_at)}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={live ? 'success' : m.status === 'cancelled' ? 'danger' : 'warning'}>
                    {live ? t('billing.mandateActive') : m.status === 'cancelled' ? t('billing.mandateRevoked') : t('billing.mandateResign')}
                  </Badge>
                  {signed && m.consent_text && (
                    <Button size="sm" variant="outline" onClick={() => generateMandatePDF(m.consent_text!, m.reference || m.id)}>
                      <Download className="w-4 h-4" /> PDF
                    </Button>
                  )}
                  {m.status !== 'cancelled' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        try {
                          await revokeMandate.mutateAsync(m.id)
                          toast.success(t('billing.mandateRevokedToast'))
                        } catch (err: any) {
                          toast.error(err.message)
                        }
                      }}
                    >
                      <X className="w-4 h-4" /> {t('billing.revokeMandate')}
                    </Button>
                  )}
                </div>
              </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Wero */}
      {tab === 'wero' && (
        <div className="space-y-4">
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900/20 flex items-center justify-center">
                <CreditCard className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <h3 className="font-semibold">Wero</h3>
                <p className="text-xs text-[var(--color-text-tertiary)]">{t('billing.weroDescription', 'Europese instant betalingen via je telefoonnummer')}</p>
              </div>
            </div>

            {weroProfileId ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Badge variant="success">{t('billing.weroActive', 'Actief')}</Badge>
                  <span className="text-sm text-[var(--color-text-secondary)]">ID: {weroProfileId.slice(0, 20)}...</span>
                </div>
                <p className="text-sm text-[var(--color-text-secondary)]">{t('billing.weroLinked', 'Je Wero profiel is gekoppeld. Je kunt Wero gebruiken bij betalingen.')}</p>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={async () => {
                    await saveSettings.mutateAsync({ wero_profile: '' })
                    toast.success(t('billing.weroRemoved', 'Wero profiel ontkoppeld'))
                  }}
                >
                  {t('billing.weroRemove', 'Ontkoppelen')}
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-[var(--color-text-secondary)]">{t('billing.weroSetupInfo', 'Koppel je telefoonnummer om Wero instant betalingen te activeren.')}</p>
                <Button size="sm" onClick={() => setWeroOpen(true)}><Plus className="w-4 h-4" /> {t('billing.weroSetup', 'Wero activeren')}</Button>
              </div>
            )}
          </div>

          {!allowedMethods.includes('wero') && !manager && (
            <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-lg p-4">
              <p className="text-sm text-amber-700 dark:text-amber-400">{t('billing.weroNotAllowed', 'Wero is niet ingeschakeld voor je account. Neem contact op met je manager.')}</p>
            </div>
          )}
        </div>
      )}

      {/* Invoices */}
      {tab === 'invoices' && (
        <div className="space-y-4">
          {manager && (
            <div className="flex justify-end">
              <Button onClick={() => setInvoiceOpen(true)} size="sm"><Plus className="w-4 h-4" /> {t('billing.createInvoice')}</Button>
            </div>
          )}
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-[var(--color-surface-secondary)] text-left">
                  <th className="px-4 py-3 text-xs font-medium text-[var(--color-text-tertiary)]">{t('billing.invoiceNumber')}</th>
                  <th className="px-4 py-3 text-xs font-medium text-[var(--color-text-tertiary)] hidden md:table-cell">{t('common.description')}</th>
                  <th className="px-4 py-3 text-xs font-medium text-[var(--color-text-tertiary)]">{t('common.amount')}</th>
                  <th className="px-4 py-3 text-xs font-medium text-[var(--color-text-tertiary)] hidden md:table-cell">{t('billing.dueDate')}</th>
                  <th className="px-4 py-3 text-xs font-medium text-[var(--color-text-tertiary)]">{t('common.status')}</th>
                  <th className="px-4 py-3 text-xs font-medium text-[var(--color-text-tertiary)]">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {myInvoices.length === 0 ? (
                  <tr><td colSpan={6} className="p-8 text-center text-[var(--color-text-tertiary)]">{t('billing.noInvoices', 'Geen facturen gevonden')}</td></tr>
                ) : myInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-[var(--color-surface-secondary)]">
                    <td className="px-4 py-3 text-sm font-mono">{inv.invoice_number}</td>
                    <td className="px-4 py-3 text-sm hidden md:table-cell">{inv.description}</td>
                    <td className="px-4 py-3 text-sm font-medium">{formatCurrency(inv.amount)}</td>
                    <td className="px-4 py-3 text-sm hidden md:table-cell">{formatDate(inv.due_date)}</td>
                    <td className="px-4 py-3">
                      <Badge variant={inv.status === 'paid' ? 'success' : inv.status === 'overdue' ? 'danger' : 'warning'}>{inv.status}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        {(inv.status === 'sent' || inv.status === 'overdue') && (inv.user_id === user?.id || manager) && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={payInvoice.isPending}
                            title="Online betalen"
                            onClick={async () => {
                              try {
                                const res = await payInvoice.mutateAsync({ id: inv.id, method: 'ideal' })
                                if (res.status === 'redirect' && res.checkoutUrl) {
                                  window.location.href = res.checkoutUrl
                                } else {
                                  toast.success(`Factuur ${inv.invoice_number} betaald!`)
                                }
                              } catch (err: any) {
                                toast.error(err.message)
                              }
                            }}
                          >
                            <CreditCard className="w-3.5 h-3.5" /> Nu betalen
                          </Button>
                        )}
                        {manager && inv.status !== 'paid' && inv.status !== 'cancelled' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            title={t('billing.markPaid')}
                            onClick={async () => {
                              try {
                                await updateInvoice.mutateAsync({
                                  id: inv.id,
                                  data: { status: 'paid', paid_at: new Date().toISOString() },
                                })
                                toast.success(`${t('billing.invoiceMarkedPaid')} ${inv.invoice_number}`)
                              } catch (err: any) {
                                toast.error(err.message)
                              }
                            }}
                          >
                            <Check className="w-4 h-4" />
                          </Button>
                        )}
                        {manager && inv.status === 'paid' && <Button size="sm" variant="ghost" title={t('billing.refund')} onClick={() => setRefundInvoice(inv)}><RotateCcw className="w-4 h-4" /></Button>}
                        {manager && (inv.status === 'sent' || inv.status === 'overdue') && (
                          <Button
                            size="sm"
                            variant="ghost"
                            title={t('billing.cancelInvoice')}
                            onClick={async () => {
                              try {
                                await updateInvoice.mutateAsync({ id: inv.id, data: { status: 'cancelled' } })
                                toast.success(`${t('billing.invoiceCancelled')} ${inv.invoice_number}`)
                              } catch (err: any) {
                                toast.error(err.message)
                              }
                            }}
                          >
                            <X className="w-4 h-4" />
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" title={t('billing.invoiceDownloaded')} onClick={() => {
                          generateInvoicePDF(inv, academyProfile)
                          toast.success(`${t('billing.invoiceDownloaded')} ${inv.invoice_number}`)
                        }}><Download className="w-4 h-4" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Active Packages */}
      {tab === 'packages' && (
        <div className="space-y-4">
          {myPackages.length === 0 ? (
            <p className="p-8 text-center text-[var(--color-text-tertiary)]">{t('billing.noPackages', 'Geen actieve pakketten')}</p>
          ) : myPackages.map((up) => (
            <div key={up.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="font-semibold">{up.package?.name}</h3>
                  {manager && <p className="text-xs text-[var(--color-text-tertiary)]">{t('billing.user')}: {up.user_name || up.user_id}</p>}
                </div>
                <Badge variant={up.active ? 'success' : 'danger'}>{up.active ? t('billing.packageActive') : t('billing.packageCancelled')}</Badge>
              </div>
              <div className="flex items-end gap-2 mb-3">
                <span className="text-3xl font-bold text-primary-600">{up.lessons_remaining}</span>
                <span className="text-sm text-[var(--color-text-secondary)] mb-1">/ {up.lessons_total} {t('billing.lessonsRemaining')}</span>
              </div>
              <div className="w-full bg-[var(--color-surface-tertiary)] rounded-full h-3 mb-3">
                <div className="bg-primary-500 h-3 rounded-full" style={{ width: `${up.lessons_total > 0 ? (up.lessons_remaining / up.lessons_total) * 100 : 0}%` }} />
              </div>
              <p className="text-xs text-[var(--color-text-tertiary)]">{t('billing.expiresAt')}: {formatDate(up.expires_at)}</p>
              {manager && up.active && (
                <div className="flex gap-2 mt-4 pt-3 border-t border-[var(--color-border)]">
                  <Button size="sm" variant="secondary" onClick={() => { setEditPackage(up); setEditLessons(String(up.lessons_remaining)) }}><Pencil className="w-4 h-4" /> {t('billing.adjustLessons')}</Button>
                  <Button size="sm" variant="outline" onClick={() => setCancelPackageId(up.id)}><X className="w-4 h-4" /> {t('billing.cancelPackage')}</Button>
                  <Button size="sm" variant="danger" onClick={() => setRefundPackageId(up.id)}><RotateCcw className="w-4 h-4" /> {t('billing.refundPackage')}</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Coach Payouts */}
      {tab === 'payouts' && (
        <div className="space-y-4">
          {isCoach && (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setPayoutOpen(true)}><Plus className="w-4 h-4" /> Uitbetaling aanvragen</Button>
            </div>
          )}
          {payouts.length === 0 ? (
            <p className="p-8 text-center text-[var(--color-text-tertiary)]">Geen uitbetalingen gevonden</p>
          ) : payouts.map((p) => (
            <div key={p.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary-100 dark:bg-primary-900/20 flex items-center justify-center">
                    <DollarSign className="w-5 h-5 text-primary-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">{p.coach?.full_name}</p>
                    <p className="text-xs text-[var(--color-text-secondary)]">{p.lessons_count} lessen • {formatDate(p.period_start)} - {formatDate(p.period_end)}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-lg font-bold text-primary-600">{formatCurrency(p.amount)}</p>
                  <Badge variant={p.status === 'pending' ? 'warning' : p.status === 'approved' ? 'success' : p.status === 'paid' ? 'info' : 'danger'}>{p.status}</Badge>
                </div>
              </div>
              {manager && p.status === 'pending' && (
                <div className="flex justify-end mt-3">
                  <Button
                    size="sm"
                    disabled={processing}
                    onClick={async () => {
                      setProcessing(true)
                      try {
                        const result = await approvePayout.mutateAsync(p.id)
                        toast.success(`${t('billing.payoutApproved')} ${p.coach?.full_name} — ID: ${result.payout_ref}`)
                      } catch (err: any) {
                        toast.error(err.message)
                      } finally { setProcessing(false) }
                    }}
                  >
                    {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {t('billing.approvePayout')}
                  </Button>
                </div>
              )}
              {manager && p.status === 'approved' && (
                <div className="flex justify-end mt-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={processing}
                    onClick={async () => {
                      try {
                        await updatePayout.mutateAsync({
                          id: p.id,
                          data: { status: 'paid', processed_at: new Date().toISOString() },
                        })
                        toast.success(`${p.coach?.full_name} gemarkeerd als uitbetaald`)
                      } catch (err: any) {
                        toast.error(err.message)
                      }
                    }}
                  >
                    <Check className="w-4 h-4" /> Markeer als betaald
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Request Payout Dialog (Coach) */}
      <Dialog open={payoutOpen} onClose={() => setPayoutOpen(false)} title="Uitbetaling aanvragen" size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await createPayout.mutateAsync({
                amount: parseFloat(payoutAmount) || 0,
                lessons_count: parseInt(payoutLessons, 10) || 0,
                period_start: payoutPeriodStart,
                period_end: payoutPeriodEnd,
              })
              setPayoutOpen(false)
              setPayoutAmount('')
              toast.success('Uitbetalingsverzoek ingediend')
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Periode van"
              type="date"
              value={payoutPeriodStart}
              onChange={(e) => setPayoutPeriodStart(e.target.value)}
              required
            />
            <Input
              label="Periode tot"
              type="date"
              value={payoutPeriodEnd}
              onChange={(e) => setPayoutPeriodEnd(e.target.value)}
              required
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            disabled={calculatePayout.isPending}
            onClick={async () => {
              try {
                const res = await calculatePayout.mutateAsync({
                  period_start: payoutPeriodStart,
                  period_end: payoutPeriodEnd,
                })
                setPayoutLessons(String(res.lessons_count))
                setPayoutAmount(String(res.suggested_amount))
                toast.success(`${res.lessons_count} lessen berekend (€${res.suggested_amount})`)
              } catch (err: any) {
                toast.error(err.message)
              }
            }}
          >
            {calculatePayout.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Calculator className="w-4 h-4" />}
            {t('autoCalculatePayroll')}
          </Button>
          <Input label="Bedrag (€)" type="number" min="0" step="0.01" value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)} required />
          <Input label="Aantal lessen" type="number" min="0" value={payoutLessons} onChange={(e) => setPayoutLessons(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setPayoutOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Dialog>

      {/* SEPA Mandate Dialog: the member gives a recurring mandate online */}
      <Dialog open={mandateOpen} onClose={() => setMandateOpen(false)} title={t('billing.createMandate')}>
        {mandateTerms && !mandateTerms.ready ? (
          <p className="text-sm text-[var(--color-text-secondary)]">{t('billing.mandateNotReady')}</p>
        ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            setProcessing(true)
            try {
              await createMandate.mutateAsync({ iban: mandateIban, account_holder: mandateHolder, place: mandatePlace, consent: true })
              setMandateOpen(false)
              setMandateIban('')
              setMandateHolder('')
              setMandatePlace('')
              setMandateConsent(false)
              toast.success(t('billing.sepaCreated'))
            } catch (err: any) {
              toast.error(err.message)
            } finally { setProcessing(false) }
          }}
          className="space-y-4"
        >
          {mandateTerms && (
            <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-3 text-xs space-y-2">
              <p className="font-semibold text-sm">{t('billing.mandateTitle')}</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                <dt className="text-[var(--color-text-secondary)]">{t('billing.creditorName')}</dt><dd>{mandateTerms.creditor_name}</dd>
                {mandateTerms.creditor_address && (<><dt className="text-[var(--color-text-secondary)]">{t('billing.creditorAddress')}</dt><dd>{mandateTerms.creditor_address}</dd></>)}
                <dt className="text-[var(--color-text-secondary)]">Incassant-ID</dt><dd className="font-mono">{mandateTerms.creditor_id}</dd>
                <dt className="text-[var(--color-text-secondary)]">{t('billing.mandateReference')}</dt><dd>{t('billing.mandateReferenceLater')}</dd>
              </dl>
              <p>{mandateTerms.authorisation}</p>
            </div>
          )}
          <Input label={t('billing.accountHolder')} value={mandateHolder} onChange={(e) => setMandateHolder(e.target.value)} required />
          <Input label={t('billing.iban')} placeholder="NL00BANK0000000000" value={mandateIban} onChange={(e) => setMandateIban(e.target.value.toUpperCase())} required pattern="^[A-Z]{2}[0-9]{2}[A-Z0-9 ]{4,40}$" />
          <Input label={t('billing.mandatePlace')} value={mandatePlace} onChange={(e) => setMandatePlace(e.target.value)} required />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={mandateConsent} onChange={(e) => setMandateConsent(e.target.checked)} required />
            <span>{t('billing.mandateConsent', { name: mandateTerms?.creditor_name || '' })}</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setMandateOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={processing || !mandateConsent || !mandateTerms}>{processing ? <Loader2 className="w-4 h-4 animate-spin" /> : null} {t('billing.signMandate')}</Button>
          </div>
        </form>
        )}
      </Dialog>

      {/* Wero Setup Dialog */}
      <Dialog open={weroOpen} onClose={() => setWeroOpen(false)} title={t('billing.weroSetup', 'Wero activeren')}>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            setProcessing(true)
            try {
              await activateWero.mutateAsync(weroPhone)
              setWeroOpen(false)
              setWeroPhone('')
              toast.success(t('billing.weroActivated', 'Wero profiel geactiveerd!'))
            } catch (err: any) {
              toast.error(err.message)
            } finally { setProcessing(false) }
          }}
          className="space-y-4"
        >
          <p className="text-sm text-[var(--color-text-secondary)]">{t('billing.weroPhoneInfo', 'Voer je telefoonnummer in om je Wero profiel te koppelen voor instant betalingen.')}</p>
          <Input label={t('billing.weroPhone', 'Telefoonnummer')} type="tel" placeholder="+31 6 12345678" value={weroPhone} onChange={(e) => setWeroPhone(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setWeroOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={processing}>{processing ? <Loader2 className="w-4 h-4 animate-spin" /> : null} {t('billing.weroActivate', 'Activeren')}</Button>
          </div>
        </form>
      </Dialog>

      {/* Invoice Dialog */}
      <Dialog open={invoiceOpen} onClose={() => setInvoiceOpen(false)} title={t('billing.createInvoice')}>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!invClient) return
            const amt = parseFloat(invAmount) || 0
            try {
              const created = await createInvoice.mutateAsync({
                user_id: invClient,
                description: invDesc,
                amount: amt,
                status: 'sent',
                due_date: invDue || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
              })
              setInvoiceOpen(false)
              setInvClient('')
              setInvDesc('')
              setInvAmount('')
              setInvDue('')
              toast.success(`${t('billing.invoiceCreated')} — ${created.invoice_number}`)
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Select
            label={t('billing.client')}
            value={invClient}
            onChange={(e) => setInvClient(e.target.value)}
            options={[{ value: '', label: t('common.selectClient') }, ...clientUsers.map((u) => ({ value: u.id, label: u.full_name }))]}
          />
          <Input label={t('common.description')} value={invDesc} onChange={(e) => setInvDesc(e.target.value)} required />
          <div className="grid grid-cols-2 gap-4">
            <Input label={`${t('common.amount')} (€)`} type="number" min="0.01" step="0.01" value={invAmount} onChange={(e) => setInvAmount(e.target.value)} required />
            <Input label={t('billing.dueDate')} type="date" value={invDue} onChange={(e) => setInvDue(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setInvoiceOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('billing.createInvoice')}</Button>
          </div>
        </form>
      </Dialog>

      {/* Refund Player Transaction Dialog */}
      <Dialog open={!!refundTransaction} onClose={() => setRefundTransaction(null)} title={t('billing.refundPlayer')}>
        {refundTransaction && (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800">
              <p className="text-sm font-medium">{refundTransaction.description}</p>
              <p className="text-sm text-[var(--color-text-secondary)]">{formatDate(refundTransaction.created_at)} — {formatCurrency(Math.abs(refundTransaction.amount))}</p>
            </div>
            <Input label={`${t('billing.refundAmount')} (€)`} type="number" min="0.01" max={String(Math.abs(refundTransaction.amount))} step="0.01" value={refundTxAmount} onChange={(e) => setRefundTxAmount(e.target.value)} required />
            <p className="text-xs text-[var(--color-text-tertiary)]">{t('billing.maxRefund')}: {formatCurrency(Math.abs(refundTransaction.amount))}</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setRefundTransaction(null)}>{t('common.cancel')}</Button>
              <Button
                variant="danger"
                disabled={processing}
                onClick={async () => {
                  setProcessing(true)
                  try {
                    const amt = Math.min(parseFloat(refundTxAmount) || 0, Math.abs(refundTransaction.amount))
                    if (amt <= 0) return
                    await processRefund.mutateAsync({
                      user_id: refundTransaction.user_id,
                      amount: amt,
                      description: `${t('billing.refund')} — ${refundTransaction.description}`,
                    })
                    setRefundTransaction(null)
                    toast.success(`${t('billing.refundProcessed')} — ${formatCurrency(amt)}`)
                  } catch (err: any) {
                    toast.error(err.message)
                  } finally { setProcessing(false) }
                }}
              >
                {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} {t('billing.processRefund')}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Refund Invoice Dialog */}
      <Dialog open={!!refundInvoice} onClose={() => setRefundInvoice(null)} title={t('billing.refundInvoice')}>
        {refundInvoice && (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800">
              <p className="text-sm font-medium">{refundInvoice.invoice_number}</p>
              <p className="text-sm text-[var(--color-text-secondary)]">{refundInvoice.description} — {formatCurrency(refundInvoice.amount)}</p>
            </div>
            <p className="text-sm text-[var(--color-text-secondary)]">{t('billing.refundConfirm')}</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setRefundInvoice(null)}>{t('common.cancel')}</Button>
              <Button
                variant="danger"
                disabled={processing}
                onClick={async () => {
                  setProcessing(true)
                  try {
                    await processRefund.mutateAsync({
                      user_id: refundInvoice.user_id,
                      amount: refundInvoice.amount,
                      description: `${t('billing.refund')} ${refundInvoice.invoice_number}`,
                      invoice_id: refundInvoice.id,
                    })
                    setRefundInvoice(null)
                    toast.success(`${t('billing.refundProcessed')} ${refundInvoice.invoice_number}`)
                  } catch (err: any) {
                    toast.error(err.message)
                  } finally { setProcessing(false) }
                }}
              >
                {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} {t('billing.processRefund')}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Edit Package Lessons Dialog */}
      <Dialog open={!!editPackage} onClose={() => setEditPackage(null)} title={t('billing.adjustLessons')}>
        {editPackage && (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const newVal = Math.max(0, parseInt(editLessons, 10) || 0)
              try {
                await updateUserPackage.mutateAsync({ id: editPackage.id, data: { lessons_remaining: newVal } })
                setEditPackage(null)
                toast.success(t('billing.lessonsAdjusted'))
              } catch (err: any) {
                toast.error(err.message)
              }
            }}
            className="space-y-4"
          >
            <p className="text-sm text-[var(--color-text-secondary)]">{editPackage.package?.name} — {t('billing.user')}: {editPackage.user_name || editPackage.user_id}</p>
            <Input label={t('billing.remainingLessons')} type="number" min="0" max={String(editPackage.lessons_total)} value={editLessons} onChange={(e) => setEditLessons(e.target.value)} required />
            <p className="text-xs text-[var(--color-text-tertiary)]">{t('billing.currentTotal')}: {editPackage.lessons_total}</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" type="button" onClick={() => setEditPackage(null)}>{t('common.cancel')}</Button>
              <Button type="submit"><Check className="w-4 h-4" /> {t('common.save')}</Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Cancel Package Dialog */}
      <Dialog open={!!cancelPackageId} onClose={() => setCancelPackageId(null)} title={t('billing.cancelPackage')}>
        <div className="space-y-4">
          <div className="p-4 rounded-lg bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800">
            <p className="text-sm text-red-700 dark:text-red-400">{t('billing.cancelPackageConfirm')}</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCancelPackageId(null)}>{t('common.cancel')}</Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (!cancelPackageId) return
                try {
                  await updateUserPackage.mutateAsync({ id: cancelPackageId, data: { active: false } })
                  setCancelPackageId(null)
                  toast.success(t('billing.packageCancelledSuccess'))
                } catch (err: any) {
                  toast.error(err.message)
                }
              }}
            >
              <X className="w-4 h-4" /> {t('billing.confirmCancel')}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Refund Package Dialog */}
      <Dialog open={!!refundPackageId} onClose={() => setRefundPackageId(null)} title={t('billing.refundPackage')}>
        {(() => {
          const pkg = packages.find((p) => p.id === refundPackageId)
          return pkg ? (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800">
                <p className="text-sm font-medium">{pkg.package?.name}</p>
                <p className="text-sm text-[var(--color-text-secondary)]">{t('billing.refundPackageConfirm')}</p>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setRefundPackageId(null)}>{t('common.cancel')}</Button>
                <Button
                  variant="danger"
                  disabled={processing}
                  onClick={async () => {
                    setProcessing(true)
                    try {
                      const refundAmount = pkg.package && pkg.lessons_total > 0
                        ? Math.round((pkg.lessons_remaining / pkg.lessons_total) * (pkg.package.price || 0) * 100) / 100
                        : 0
                      if (refundAmount > 0) {
                        await processRefund.mutateAsync({
                          user_id: pkg.user_id,
                          amount: refundAmount,
                          description: `${t('billing.refund')} ${pkg.package?.name || 'Pakket'}`,
                          user_package_id: pkg.id,
                        })
                      } else {
                        await updateUserPackage.mutateAsync({ id: pkg.id, data: { active: false, lessons_remaining: 0 } })
                      }
                      setRefundPackageId(null)
                      toast.success(`${t('billing.refundProcessed')} — ${formatCurrency(refundAmount)}`)
                    } catch (err: any) {
                      toast.error(err.message)
                    } finally { setProcessing(false) }
                  }}
                >
                  {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} {t('billing.processRefund')}
                </Button>
              </div>
            </div>
          ) : null
        })()}
      </Dialog>
    </div>
  )
}

// Incasso batches: a pain.008 file per run, uploaded by hand in ABN AMRO
// Internet Bankieren Zakelijk, confirmed here once the money is in.
function SepaBatchesPanel() {
  const { t } = useTranslation()
  const toast = useToast()
  const { data } = useSepaBatches()
  const { createBatch, confirmBatch, deleteBatch } = useSepaBatchMutations()
  const [date, setDate] = useState('')
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn()
      toast.success(ok)
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 space-y-4">
      <div>
        <h3 className="font-semibold">{t('billing.sepaBatches')}</h3>
        <p className="text-xs text-[var(--color-text-secondary)]">{t('billing.sepaBatchesHint')}</p>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          run(() => createBatch.mutateAsync(date), t('billing.sepaBatchCreated'))
        }}
      >
        <Input type="date" label={t('billing.collectionDate')} value={date} onChange={(e) => setDate(e.target.value)} required />
        <Button type="submit" size="sm" disabled={!data?.collectible.count || createBatch.isPending}>
          <Plus className="w-4 h-4" /> {t('billing.createSepaBatch')} ({data?.collectible.count ?? 0} · {formatCurrency(data?.collectible.total ?? 0)})
        </Button>
      </form>
      {(data?.batches.length ?? 0) > 0 && (
        <div className="divide-y divide-[var(--color-border)]">
          {data!.batches.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="text-sm font-medium font-mono">{b.msg_id}</p>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  {formatDate(b.collection_date)} · {b.tx_count}× · {formatCurrency(b.total)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={b.status === 'confirmed' ? 'success' : 'warning'}>
                  {b.status === 'confirmed' ? t('billing.sepaConfirmed') : t('billing.sepaAwaiting')}
                </Badge>
                <Button size="sm" variant="outline" onClick={() => run(() => apiDownload(`/sepa/batches/${b.id}/file`, `${b.msg_id}.xml`), t('billing.sepaDownloaded'))}>
                  <Download className="w-4 h-4" />
                </Button>
                {b.status === 'created' && (
                  <>
                    <Button size="sm" variant="secondary" onClick={() => run(() => confirmBatch.mutateAsync(b.id), t('billing.sepaBatchConfirmed'))}>
                      <Check className="w-4 h-4" /> {t('billing.sepaConfirm')}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => run(() => deleteBatch.mutateAsync(b.id), t('billing.sepaBatchDeleted'))}>
                      <X className="w-4 h-4" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
