import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../contexts/ToastContext'
import { StatsCard } from '../components/StatsCard'
import { Button, Select, Badge } from '../components/ui'
import { formatCurrency, formatDate } from '../lib/utils'
import { TrendingUp, TrendingDown, DollarSign, Users, FileText, Download, Receipt, CalendarDays, CheckCircle2 } from 'lucide-react'
import { generateReportPDF } from '../services/pdf'
import { exportCSV } from '../services/export'
import { useReportSummary, useUtilizationReport } from '../hooks/useApiData'

type Tab = 'overview' | 'income' | 'expenses' | 'vat' | 'payouts' | 'utilization'

export default function ReportsPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('overview')
  const [dateRange, setDateRange] = useState('all')

  const { data: summary, isLoading } = useReportSummary(dateRange)
  const { data: utilization } = useUtilizationReport(dateRange)

  // The last five calendar quarters, newest first (VAT returns are per quarter).
  const quarters = Array.from({ length: 5 }, (_, i) => {
    const now = new Date()
    const q = Math.floor(now.getMonth() / 3) - i
    const year = now.getFullYear() + Math.floor(q / 4)
    const n = ((q % 4) + 4) % 4 + 1
    return { value: `${year}-Q${n}`, label: `Q${n} ${year}` }
  })
  const dateLabel =
    quarters.find((q) => q.value === dateRange)?.label ??
    (dateRange === 'all'
      ? t('common.all')
      : dateRange === 'week'
        ? t('reports.thisWeek')
        : dateRange === 'month'
          ? t('reports.thisMonth')
          : dateRange === 'quarter'
            ? t('reports.thisQuarter')
            : t('reports.thisYear'))
  const vatBreakdown = summary?.vat_breakdown ?? []

  const incomeData = summary?.income_data ?? []
  const expenseData = summary?.expense_data ?? []
  const coachPayouts = summary?.coach_payouts ?? []
  const monthlySeries = summary?.monthly_series ?? []

  const totalIncome = summary?.total_income ?? 0
  const totalExpenses = summary?.total_expenses ?? 0
  const netIncome = summary?.net_income ?? 0
  const vatTotal = summary?.vat_total ?? 0
  const vatOnIncome = summary?.vat_on_income ?? 0
  const inputTax = summary?.input_tax ?? 0
  const vatPayable = summary?.vat_payable ?? 0
  const activeUsers = summary?.active_users ?? 0
  const vipMembers = summary?.vip_members ?? 0
  const invoicesPaid = summary?.invoices_paid ?? 0
  const invoicesOverdue = summary?.invoices_overdue ?? 0
  const totalCoachPayouts = coachPayouts.reduce((acc, c) => acc + c.total, 0)

  const maxChartValue = Math.max(
    1,
    ...monthlySeries.flatMap((m) => [m.income, m.expenses]),
  )

  const handleExport = () => {
    const headers = [t('reports.category'), t('reports.transactions'), t('common.amount')]
    const rows: string[][] = [
      ...incomeData.map((d) => [`Inkomsten: ${d.category}`, String(d.count), formatCurrency(d.amount)]),
      ...expenseData.map((d) => [`Uitgaven: ${d.category}`, '-', formatCurrency(d.amount)]),
      [t('reports.netIncome'), '', formatCurrency(netIncome)],
      [t('reports.vatTotal'), '', formatCurrency(vatTotal)],
    ]
    exportCSV(`cic-rapport-${dateRange}.csv`, headers, rows)
    toast.success(`${t('reports.reportExported')} (${dateLabel})`)
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: t('reports.overview') },
    { id: 'income', label: t('reports.income') },
    { id: 'expenses', label: t('reports.expenses') },
    { id: 'vat', label: t('reports.vatTab') },
    { id: 'payouts', label: t('reports.coachPayments') },
    { id: 'utilization', label: 'Bezetting & Coaches' },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{t('reports.title')}</h1>
        <div className="flex gap-2">
          <Select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            options={[
              { value: 'all', label: t('common.all') },
              { value: 'week', label: t('reports.thisWeek') },
              { value: 'month', label: t('reports.thisMonth') },
              { value: 'quarter', label: t('reports.thisQuarter') },
              { value: 'year', label: t('reports.thisYear') },
              ...quarters,
            ]}
          />
          <Button variant="secondary" size="sm" onClick={handleExport}>
            <Download className="w-4 h-4" /> {t('common.export')}
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard title={t('reports.totalRevenue')} value={formatCurrency(totalIncome)} icon={<TrendingUp className="w-5 h-5" />} variant="success" />
        <StatsCard title={t('reports.totalExpenses')} value={formatCurrency(totalExpenses)} icon={<TrendingDown className="w-5 h-5" />} variant="danger" />
        <StatsCard title={t('reports.netIncome')} value={formatCurrency(netIncome)} icon={<DollarSign className="w-5 h-5" />} variant={netIncome >= 0 ? 'success' : 'danger'} />
        <StatsCard title={t('reports.vatTotal')} value={formatCurrency(vatTotal)} icon={<Receipt className="w-5 h-5" />} variant="warning" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard title={t('reports.activeUsers')} value={activeUsers} icon={<Users className="w-5 h-5" />} />
        <StatsCard title={t('reports.vipMembers')} value={vipMembers} icon={<Users className="w-5 h-5" />} variant="info" />
        <StatsCard title={t('reports.invoicesPaid')} value={invoicesPaid} icon={<FileText className="w-5 h-5" />} variant="success" />
        <StatsCard title={t('reports.invoicesOverdue')} value={invoicesOverdue} icon={<FileText className="w-5 h-5" />} variant="danger" />
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-1.5 overflow-x-auto">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id)}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${tab === tb.id ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-400' : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]'}`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary-600 border-t-transparent" />
        </div>
      ) : (
        <>
          {/* Overview */}
          {tab === 'overview' && (
            <div className="space-y-6">
              {monthlySeries.length > 0 && (
                <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-semibold">{t('reports.income')} vs. {t('reports.expenses')}</h3>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-primary-500 inline-block" /> {t('reports.income')}</span>
                      <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-rose-500 inline-block" /> {t('reports.expenses')}</span>
                    </div>
                  </div>
                  <div className="w-full overflow-x-auto">
                    <svg viewBox={`0 0 ${Math.max(monthlySeries.length * 90, 320)} 180`} className="w-full h-48">
                      {monthlySeries.map((m, idx) => {
                        const xBase = idx * 90 + 25
                        const incH = Math.round((m.income / maxChartValue) * 120)
                        const expH = Math.round((m.expenses / maxChartValue) * 120)
                        return (
                          <g key={m.month}>
                            <rect x={xBase} y={140 - incH} width={22} height={Math.max(incH, 2)} rx={4} className="fill-primary-500" />
                            <rect x={xBase + 26} y={140 - expH} width={22} height={Math.max(expH, 2)} rx={4} className="fill-rose-500" />
                            <text x={xBase + 24} y={162} textAnchor="middle" className="fill-current text-[11px] text-[var(--color-text-tertiary)]">
                              {m.month}
                            </text>
                          </g>
                        )
                      })}
                    </svg>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
                  <h3 className="font-semibold mb-4">{t('reports.income')}</h3>
                  {incomeData.length === 0 ? (
                    <p className="text-sm text-[var(--color-text-tertiary)]">{t('billing.noTransactions')}</p>
                  ) : (
                    <div className="space-y-3">
                      {incomeData.map((d) => (
                        <div key={d.category}>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-sm">{d.category}</span>
                            <span className="text-sm font-semibold text-primary-600">{formatCurrency(d.amount)}</span>
                          </div>
                          <div className="w-full bg-[var(--color-surface-tertiary)] rounded-full h-2">
                            <div className="bg-primary-500 h-2 rounded-full" style={{ width: `${totalIncome > 0 ? (d.amount / totalIncome) * 100 : 0}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
                  <h3 className="font-semibold mb-4">{t('reports.expenses')}</h3>
                  {expenseData.length === 0 ? (
                    <p className="text-sm text-[var(--color-text-tertiary)]">{t('billing.noTransactions')}</p>
                  ) : (
                    <div className="space-y-3">
                      {expenseData.map((d) => (
                        <div key={d.category}>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-sm">{d.category}</span>
                            <span className="text-sm font-semibold text-red-600">{formatCurrency(d.amount)}</span>
                          </div>
                          <div className="w-full bg-[var(--color-surface-tertiary)] rounded-full h-2">
                            <div className="bg-red-500 h-2 rounded-full" style={{ width: `${totalExpenses > 0 ? (d.amount / totalExpenses) * 100 : 0}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Income Details */}
          {tab === 'income' && (
            <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden">
              <table className="w-full">
                <thead><tr className="bg-[var(--color-surface-secondary)]">
                  <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)]">{t('reports.category')}</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)] hidden md:table-cell">{t('reports.transactions')}</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-[var(--color-text-tertiary)]">{t('common.amount')}</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-[var(--color-text-tertiary)] hidden md:table-cell">% van {t('reports.total').toLowerCase()}</th>
                </tr></thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {incomeData.map((d) => (
                    <tr key={d.category}>
                      <td className="px-4 py-3 text-sm font-medium">{d.category}</td>
                      <td className="px-4 py-3 text-sm hidden md:table-cell">{d.count}</td>
                      <td className="px-4 py-3 text-sm text-right font-semibold text-primary-600">{formatCurrency(d.amount)}</td>
                      <td className="px-4 py-3 text-sm text-right hidden md:table-cell">{totalIncome > 0 ? ((d.amount / totalIncome) * 100).toFixed(1) : '0.0'}%</td>
                    </tr>
                  ))}
                  <tr className="bg-[var(--color-surface-secondary)] font-bold">
                    <td className="px-4 py-3 text-sm">{t('reports.total')}</td>
                    <td className="px-4 py-3 text-sm hidden md:table-cell">{incomeData.reduce((a, d) => a + d.count, 0)}</td>
                    <td className="px-4 py-3 text-sm text-right text-primary-600">{formatCurrency(totalIncome)}</td>
                    <td className="px-4 py-3 text-sm text-right hidden md:table-cell">100%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Expenses Details */}
          {tab === 'expenses' && (
            <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden">
              <table className="w-full">
                <thead><tr className="bg-[var(--color-surface-secondary)]">
                  <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)]">{t('reports.category')}</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-[var(--color-text-tertiary)]">{t('common.amount')}</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-[var(--color-text-tertiary)] hidden md:table-cell">% van {t('reports.total').toLowerCase()}</th>
                </tr></thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {expenseData.map((d) => (
                    <tr key={d.category}>
                      <td className="px-4 py-3 text-sm font-medium">{d.category}</td>
                      <td className="px-4 py-3 text-sm text-right font-semibold text-red-600">{formatCurrency(d.amount)}</td>
                      <td className="px-4 py-3 text-sm text-right hidden md:table-cell">{totalExpenses > 0 ? ((d.amount / totalExpenses) * 100).toFixed(1) : '0.0'}%</td>
                    </tr>
                  ))}
                  <tr className="bg-[var(--color-surface-secondary)] font-bold">
                    <td className="px-4 py-3 text-sm">{t('reports.total')}</td>
                    <td className="px-4 py-3 text-sm text-right text-red-600">{formatCurrency(totalExpenses)}</td>
                    <td className="px-4 py-3 text-sm text-right hidden md:table-cell">100%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* VAT Report */}
          {tab === 'vat' && (
            <div className="space-y-4">
              <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
                <h3 className="font-semibold mb-4">{t('reports.vatOverview')}</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 rounded-lg bg-primary-50 dark:bg-primary-900/20">
                    <p className="text-xs text-[var(--color-text-tertiary)]">{t('reports.vatOnIncome')}</p>
                    <p className="text-xl font-bold text-primary-600">{formatCurrency(vatOnIncome)}</p>
                  </div>
                  <div className="p-4 rounded-lg bg-red-50 dark:bg-red-900/20">
                    <p className="text-xs text-[var(--color-text-tertiary)]">{t('reports.inputTax')}</p>
                    <p className="text-xl font-bold text-red-600">{formatCurrency(inputTax)}</p>
                  </div>
                  <div className="p-4 rounded-lg bg-blue-50 dark:bg-blue-900/20">
                    <p className="text-xs text-[var(--color-text-tertiary)]">{t('reports.vatPayable')}</p>
                    <p className="text-xl font-bold text-blue-600">{formatCurrency(vatPayable)}</p>
                  </div>
                </div>
              </div>
              {vatBreakdown.map((c) => (
                <div key={c.billing_profile_id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--color-border)]">
                    <h3 className="font-semibold">{c.label}{c.company_name ? ` — ${c.company_name}` : ''}</h3>
                    {c.vat_number && <p className="text-xs text-[var(--color-text-tertiary)]">{t('reports.vatNumber')}: {c.vat_number}</p>}
                  </div>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-[var(--color-surface-secondary)] text-xs text-[var(--color-text-tertiary)]">
                        <th className="px-4 py-2 text-left font-medium">{t('reports.vatRate')}</th>
                        <th className="px-4 py-2 text-right font-medium">{t('reports.revenueExVat')}</th>
                        <th className="px-4 py-2 text-right font-medium">{t('reports.vat')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.rates.length === 0 && (
                        <tr><td colSpan={3} className="px-4 py-3 text-[var(--color-text-tertiary)]">{t('reports.noInvoices')}</td></tr>
                      )}
                      {c.rates.map((r) => (
                        <tr key={r.rate} className="border-t border-[var(--color-border)]">
                          <td className="px-4 py-2">{r.rate}%</td>
                          <td className="px-4 py-2 text-right">{formatCurrency(r.net)}</td>
                          <td className="px-4 py-2 text-right">{formatCurrency(r.vat)}</td>
                        </tr>
                      ))}
                      {c.input_tax > 0 && (
                        <tr className="border-t border-[var(--color-border)]">
                          <td className="px-4 py-2" colSpan={2}>{t('reports.inputTax')} ({t('reports.estimate')})</td>
                          <td className="px-4 py-2 text-right">− {formatCurrency(c.input_tax)}</td>
                        </tr>
                      )}
                      <tr className="border-t border-[var(--color-border)] font-semibold">
                        <td className="px-4 py-2" colSpan={2}>{t('reports.vatPayable')}</td>
                        <td className="px-4 py-2 text-right">{formatCurrency(c.vat_payable)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ))}
              <Button
                variant="secondary"
                onClick={() => {
                  generateReportPDF({
                    title: `BTW Aangifte - ${dateLabel}`,
                    period: formatDate(new Date()),
                    sections: [
                      {
                        heading: t('reports.vatOverview'),
                        rows: [
                          { label: t('reports.vatOnIncome'), value: formatCurrency(vatOnIncome) },
                          { label: t('reports.inputTax'), value: formatCurrency(inputTax) },
                          { label: t('reports.vatPayable'), value: formatCurrency(vatPayable) },
                        ],
                      },
                      ...vatBreakdown.map((c) => ({
                        heading: `${c.label}${c.company_name ? ` — ${c.company_name}` : ''}${c.vat_number ? ` (${c.vat_number})` : ''}`,
                        rows: [
                          ...c.rates.flatMap((r) => [
                            { label: `${t('reports.revenueExVat')} ${r.rate}%`, value: formatCurrency(r.net) },
                            { label: `${t('reports.vat')} ${r.rate}%`, value: formatCurrency(r.vat) },
                          ]),
                          ...(c.input_tax > 0 ? [{ label: `${t('reports.inputTax')} (${t('reports.estimate')})`, value: `- ${formatCurrency(c.input_tax)}` }] : []),
                          { label: t('reports.vatPayable'), value: formatCurrency(c.vat_payable) },
                        ],
                      })),
                      { heading: t('reports.income'), rows: incomeData.map((d) => ({ label: d.category, value: formatCurrency(d.amount) })) },
                      { heading: t('reports.expenses'), rows: expenseData.map((d) => ({ label: d.category, value: formatCurrency(d.amount) })) },
                    ],
                  })
                  toast.success(t('reports.taxReportGenerated'))
                }}
              >
                <Download className="w-4 h-4" /> {t('reports.generateTaxReport')}
              </Button>
            </div>
          )}

          {/* Coach Payouts */}
          {tab === 'payouts' && (
            <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden">
              <table className="w-full">
                <thead><tr className="bg-[var(--color-surface-secondary)]">
                  <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)]">Coach</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)] hidden md:table-cell">Periode</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-[var(--color-text-tertiary)] hidden md:table-cell">Lessen</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)] hidden md:table-cell">{t('common.status')}</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-[var(--color-text-tertiary)]">{t('reports.total')}</th>
                </tr></thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {coachPayouts.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3 text-sm font-medium">{c.name}</td>
                      <td className="px-4 py-3 text-sm hidden md:table-cell">{c.period}</td>
                      <td className="px-4 py-3 text-sm text-right hidden md:table-cell">{c.lessons}</td>
                      <td className="px-4 py-3 text-sm hidden md:table-cell">
                        <Badge variant={c.status === 'paid' ? 'info' : c.status === 'approved' ? 'success' : 'warning'}>{c.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-sm text-right font-semibold">{formatCurrency(c.total)}</td>
                    </tr>
                  ))}
                  <tr className="bg-[var(--color-surface-secondary)] font-bold">
                    <td className="px-4 py-3 text-sm">{t('reports.total')}</td>
                    <td className="px-4 py-3 text-sm hidden md:table-cell"></td>
                    <td className="px-4 py-3 text-sm text-right hidden md:table-cell">{coachPayouts.reduce((a, c) => a + c.lessons, 0)}</td>
                    <td className="px-4 py-3 text-sm hidden md:table-cell"></td>
                    <td className="px-4 py-3 text-sm text-right">{formatCurrency(totalCoachPayouts)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Utilization & Coaches */}
          {tab === 'utilization' && utilization && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatsCard
                  title="Totaal Lesuren"
                  value={`${utilization.totals.total_hours} uur`}
                  icon={<CalendarDays className="w-5 h-5" />}
                  variant="info"
                />
                <StatsCard
                  title="Aanwezigheidsgraad"
                  value={`${utilization.totals.attendance_rate}%`}
                  icon={<CheckCircle2 className="w-5 h-5" />}
                  variant="success"
                />
                <StatsCard
                  title="Indoor / Outdoor"
                  value={`${utilization.totals.indoor_bookings} / ${utilization.totals.outdoor_bookings}`}
                  icon={<Users className="w-5 h-5" />}
                />
                <StatsCard
                  title="Groepslessen"
                  value={utilization.totals.group_bookings}
                  icon={<TrendingUp className="w-5 h-5" />}
                  variant="warning"
                />
              </div>

              {/* Coach Workload Table */}
              <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--color-border)]">
                  <h3 className="font-semibold">Coach Uren & Voltooiing</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="bg-[var(--color-surface-secondary)] text-left text-xs font-medium text-[var(--color-text-tertiary)]">
                        <th className="px-4 py-3">Coach</th>
                        <th className="px-4 py-3 text-right">Lessen</th>
                        <th className="px-4 py-3 text-right">Voltooid</th>
                        <th className="px-4 py-3 text-right">Geannuleerd</th>
                        <th className="px-4 py-3">Lesuren</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {(() => {
                        const maxCoachHrs = Math.max(1, ...utilization.coaches.map((c) => c.hours_taught))
                        return utilization.coaches.map((c) => (
                          <tr key={c.coach_id}>
                            <td className="px-4 py-3 text-sm font-medium">{c.coach_name}</td>
                            <td className="px-4 py-3 text-sm text-right">{c.bookings_count}</td>
                            <td className="px-4 py-3 text-sm text-right text-primary-600">{c.completed_count}</td>
                            <td className="px-4 py-3 text-sm text-right text-rose-600">{c.cancelled_count}</td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3 min-w-[140px]">
                                <div className="flex-1 bg-[var(--color-surface-tertiary)] rounded-full h-2">
                                  <div
                                    className="bg-primary-600 h-2 rounded-full"
                                    style={{ width: `${Math.round((c.hours_taught / maxCoachHrs) * 100)}%` }}
                                  />
                                </div>
                                <span className="text-xs font-semibold w-12 text-right">{c.hours_taught}u</span>
                              </div>
                            </td>
                          </tr>
                        ))
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Court Utilization Table */}
              <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--color-border)]">
                  <h3 className="font-semibold">Baanbezetting per Club</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="bg-[var(--color-surface-secondary)] text-left text-xs font-medium text-[var(--color-text-tertiary)]">
                        <th className="px-4 py-3">Club & Baan</th>
                        <th className="px-4 py-3">Ondergrond</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Boekingen</th>
                        <th className="px-4 py-3">Uren geboekt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {(() => {
                        const maxCourtHrs = Math.max(1, ...utilization.courts.map((ct) => ct.hours_booked))
                        return utilization.courts.map((ct) => (
                          <tr key={ct.court_id}>
                            <td className="px-4 py-3 text-sm">
                              <span className="font-medium">{ct.court_name}</span>
                              <span className="block text-xs text-[var(--color-text-tertiary)]">{ct.club_name}</span>
                            </td>
                            <td className="px-4 py-3 text-xs capitalize">
                              {ct.surface} ({ct.indoor ? 'Indoor' : 'Outdoor'})
                            </td>
                            <td className="px-4 py-3">
                              <Badge variant={ct.status === 'active' ? 'success' : 'warning'}>
                                {ct.status === 'active' ? 'Actief' : 'Onderhoud'}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 text-sm text-right">{ct.bookings_count}</td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3 min-w-[140px]">
                                <div className="flex-1 bg-[var(--color-surface-tertiary)] rounded-full h-2">
                                  <div
                                    className="bg-amber-500 h-2 rounded-full"
                                    style={{ width: `${Math.round((ct.hours_booked / maxCourtHrs) * 100)}%` }}
                                  />
                                </div>
                                <span className="text-xs font-semibold w-12 text-right">{ct.hours_booked}u</span>
                              </div>
                            </td>
                          </tr>
                        ))
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
