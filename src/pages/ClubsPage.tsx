import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { StatsCard } from '../components/StatsCard'
import { Dialog, Button, Input, Select, Badge } from '../components/ui'
import { formatCurrency } from '../lib/utils'
import { Search, Plus, Edit2, Trash2, Building2, MapPin, Clock, Users, TrendingUp, BarChart3, Calendar } from 'lucide-react'
import { generateReportPDF } from '../services/pdf'
import { useClubFinancials, useClubMutations, useClubs, useCourtMutations, useCourts, useUsers } from '../hooks/useApiData'
import type { Club, ClubFinancials } from '../types'

type ClubWithFinancials = Club & { financials: ClubFinancials; bookings_count: number; players_count: number }

const EMPTY_FINANCIALS: ClubFinancials = {
  club_id: '',
  total_income: 0,
  total_expenses: 0,
  court_rental: 0,
  vat: 0,
  net_profit: 0,
  profitable: true,
}

export default function ClubsPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()

  const { data: rawClubs = [] } = useClubs()
  const { data: clubFinancials = {} } = useClubFinancials()
  const { data: users = [] } = useUsers()
  const { createClub, updateClub, deleteClub } = useClubMutations()
  const [selectedClub, setSelectedClub] = useState<ClubWithFinancials | null>(null)
  const { data: selectedClubCourts = [] } = useCourts(selectedClub?.id)
  const { createCourt, updateCourt } = useCourtMutations()

  const [search, setSearch] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [financialOpen, setFinancialOpen] = useState(false)
  const [newCourtName, setNewCourtName] = useState('')
  const [newCourtSurface, setNewCourtSurface] = useState('clay')
  const [newCourtIndoor, setNewCourtIndoor] = useState(false)
  const [newClub, setNewClub] = useState({
    name: '',
    location: '',
    courts_day: '',
    courts_evening: '',
    hourly_rate: '',
    evening_rate: '',
    sort_order: '',
  })
  const [editingClub, setEditingClub] = useState<ClubWithFinancials | null>(null)
  const [deleteConfirmClub, setDeleteConfirmClub] = useState<string | null>(null)

  const clubs: ClubWithFinancials[] = rawClubs.map((c) => {
    const fin = clubFinancials[c.id]
    return {
      ...c,
      financials: fin || { ...EMPTY_FINANCIALS, club_id: c.id },
      bookings_count: fin?.bookings_count ?? 0,
      players_count: fin?.players_count ?? 0,
    }
  })

  const userClubIds = user?.club_ids ?? []
  const isOwner = user?.role === 'owner'
  const visibleClubs =
    isOwner || userClubIds.length === 0 ? clubs : clubs.filter((c) => userClubIds.includes(c.id))
  const filtered = visibleClubs.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()))

  const totalYearlyHours = visibleClubs.reduce((acc, c) => acc + (c.courts_day + c.courts_evening) * 52 * 8, 0)
  const totalCourts = visibleClubs.reduce((acc, c) => acc + c.courts_day + c.courts_evening, 0)
  const totalPlayers = users.filter((u) => u.role === 'trainee').length
  const totalProfit = visibleClubs.reduce((acc, c) => acc + c.financials.net_profit, 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t('clubs.title')}</h1>
          <p className="text-sm text-[var(--color-text-secondary)]">{t('clubs.subtitle')}</p>
        </div>
        {isOwner && (
          <Button
            onClick={() => {
              setEditingClub(null)
              setNewClub({ name: '', location: '', courts_day: '', courts_evening: '', hourly_rate: '', evening_rate: '', sort_order: '' })
              setAddOpen(true)
            }}
            size="sm"
          >
            <Plus className="w-4 h-4" /> {t('clubs.addClub')}
          </Button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard title={t('clubs.yearlyHours')} value={totalYearlyHours.toLocaleString()} icon={<Clock className="w-5 h-5" />} />
        <StatsCard title={t('clubs.courts')} value={totalCourts} icon={<Calendar className="w-5 h-5" />} variant="info" />
        <StatsCard title={t('clubs.totalPlayers')} value={totalPlayers} icon={<Users className="w-5 h-5" />} variant="success" />
        <StatsCard title={t('clubs.netProfit')} value={formatCurrency(totalProfit)} icon={<TrendingUp className="w-5 h-5" />} variant={totalProfit >= 0 ? 'success' : 'danger'} />
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-tertiary)]" />
        <input
          type="text"
          placeholder={t('common.search')}
          aria-label={t('common.search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
        />
      </div>

      {/* Clubs Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.map((club) => (
          <div key={club.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5 hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-primary-100 dark:bg-primary-900/20 flex items-center justify-center">
                  <Building2 className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                </div>
                <div>
                  <h3 className="font-semibold">{club.name}</h3>
                  <p className="text-xs text-[var(--color-text-secondary)] flex items-center gap-1"><MapPin className="w-3 h-3" />{club.location}</p>
                </div>
              </div>
              <Badge variant={club.financials.profitable ? 'success' : 'danger'}>
                {club.financials.profitable ? t('clubs.profitable') : t('clubs.notProfitable')}
              </Badge>
            </div>

            <div className="grid grid-cols-3 gap-3 mb-4 text-sm">
              <div className="p-2.5 rounded-lg bg-[var(--color-surface-secondary)]">
                <p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.courtsDaytime')}</p>
                <p className="font-semibold">{club.courts_day}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--color-surface-secondary)]">
                <p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.courtsEvening')}</p>
                <p className="font-semibold">{club.courts_evening}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--color-surface-secondary)]">
                <p className="text-xs text-[var(--color-text-tertiary)]">{t('calendar.bookings')}</p>
                <p className="font-semibold">{club.bookings_count}</p>
              </div>
            </div>

            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="flex-1" onClick={() => { setSelectedClub(club); setDetailsOpen(true) }}>
                {t('clubs.details')}
              </Button>
              <Button variant="outline" size="sm" className="flex-1" onClick={() => { setSelectedClub(club); setFinancialOpen(true) }}>
                <BarChart3 className="w-4 h-4" /> {t('clubs.financialReport')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditingClub(club)
                  setNewClub({
                    name: club.name,
                    location: club.location,
                    courts_day: String(club.courts_day),
                    courts_evening: String(club.courts_evening),
                    hourly_rate: String(club.hourly_rate),
                    evening_rate: String(club.evening_rate),
                    sort_order: String(club.sort_order ?? ''),
                  })
                  setAddOpen(true)
                }}
              >
                <Edit2 className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="sm" className="text-red-500" onClick={() => setDeleteConfirmClub(club.id)}>
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/* Add/Edit Club Dialog */}
      <Dialog open={addOpen} onClose={() => { setAddOpen(false); setEditingClub(null) }} title={editingClub ? t('clubs.editClub') : t('clubs.addClub')}>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const payload: Partial<Club> = {
              name: newClub.name,
              location: newClub.location,
              courts_day: parseInt(newClub.courts_day, 10) || 4,
              courts_evening: parseInt(newClub.courts_evening, 10) || 2,
              hourly_rate: parseFloat(newClub.hourly_rate) || 25,
              evening_rate: parseFloat(newClub.evening_rate) || 35,
              ...(newClub.sort_order !== '' ? { sort_order: parseInt(newClub.sort_order, 10) || 0 } : {}),
              facilities: editingClub?.facilities || ['Kleedkamers'],
            }
            try {
              if (editingClub) {
                await updateClub.mutateAsync({ id: editingClub.id, data: payload })
                toast.success(`${t('clubs.clubUpdated')}: "${newClub.name}"`)
              } else {
                await createClub.mutateAsync(payload)
                toast.success(`${t('clubs.clubAdded')}: "${newClub.name}"`)
              }
              setAddOpen(false)
              setEditingClub(null)
              setNewClub({ name: '', location: '', courts_day: '', courts_evening: '', hourly_rate: '', evening_rate: '', sort_order: '' })
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Input label={t('common.name')} value={newClub.name} onChange={(e) => setNewClub({ ...newClub, name: e.target.value })} required />
          <Input label={t('clubs.location')} value={newClub.location} onChange={(e) => setNewClub({ ...newClub, location: e.target.value })} required />
          <div className="grid grid-cols-2 gap-4">
            <Input label={t('clubs.courtsDaytime')} type="number" value={newClub.courts_day} onChange={(e) => setNewClub({ ...newClub, courts_day: e.target.value })} required />
            <Input label={t('clubs.courtsEvening')} type="number" value={newClub.courts_evening} onChange={(e) => setNewClub({ ...newClub, courts_evening: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label={t('clubs.daytimeRate')} type="number" value={newClub.hourly_rate} onChange={(e) => setNewClub({ ...newClub, hourly_rate: e.target.value })} required />
            <Input label={t('clubs.eveningRate')} type="number" value={newClub.evening_rate} onChange={(e) => setNewClub({ ...newClub, evening_rate: e.target.value })} required />
          </div>
          <Input label={t('clubs.websiteOrder')} type="number" value={newClub.sort_order} onChange={(e) => setNewClub({ ...newClub, sort_order: e.target.value })} placeholder={t('clubs.websiteOrderHint')} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => { setAddOpen(false); setEditingClub(null) }}>{t('common.cancel')}</Button>
            <Button type="submit">{editingClub ? t('common.update') : t('clubs.addClub')}</Button>
          </div>
        </form>
      </Dialog>

      {/* Club Details Dialog */}
      <Dialog open={detailsOpen} onClose={() => setDetailsOpen(false)} title={selectedClub?.name || ''} size="lg">
        {selectedClub && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.location')}</p><p className="text-sm font-medium">{selectedClub.location}</p></div>
              <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.courtsDaytime')}</p><p className="text-sm font-medium">{selectedClub.courts_day} {t('clubs.courts')}</p></div>
              <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.courtsEvening')}</p><p className="text-sm font-medium">{selectedClub.courts_evening} {t('clubs.courts')}</p></div>
              <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('common.facilities')}</p><p className="text-sm font-medium">{selectedClub.facilities.join(', ')}</p></div>
            </div>
            <div className="border-t border-[var(--color-border)] pt-4">
              <h4 className="font-semibold mb-3">{t('clubs.financialOverview')}</h4>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-primary-50 dark:bg-primary-900/20"><p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.income')}</p><p className="font-semibold text-primary-600">{formatCurrency(selectedClub.financials.total_income)}</p></div>
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20"><p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.expenses')}</p><p className="font-semibold text-red-600">{formatCurrency(selectedClub.financials.total_expenses)}</p></div>
                <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20"><p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.courtRental')}</p><p className="font-semibold text-blue-600">{formatCurrency(selectedClub.financials.court_rental)}</p></div>
                <div className="p-3 rounded-lg bg-yellow-50 dark:bg-yellow-900/20"><p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.vat')}</p><p className="font-semibold text-yellow-600">{formatCurrency(selectedClub.financials.vat)}</p></div>
                <div className={`p-3 rounded-lg ${selectedClub.financials.profitable ? 'bg-primary-50 dark:bg-primary-900/20' : 'bg-red-50 dark:bg-red-900/20'}`}>
                  <p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.netProfit')}</p>
                  <p className={`font-semibold ${selectedClub.financials.profitable ? 'text-primary-600' : 'text-red-600'}`}>{formatCurrency(selectedClub.financials.net_profit)}</p>
                </div>
              </div>
            </div>

            {/* Individual Courts Management */}
            <div className="border-t border-[var(--color-border)] pt-4 space-y-3">
              <h4 className="font-semibold">Banenbeheer ({selectedClubCourts.length})</h4>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {selectedClubCourts.map((ct) => (
                  <div key={ct.id} className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--color-surface-secondary)] text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{ct.name}</span>
                      <Badge variant="default">{ct.surface}</Badge>
                      <Badge variant={ct.indoor ? 'info' : 'default'}>{ct.indoor ? 'Indoor' : 'Outdoor'}</Badge>
                    </div>
                    <Button
                      size="sm"
                      variant={ct.status === 'active' ? 'secondary' : 'outline'}
                      onClick={async () => {
                        const nextStatus = ct.status === 'active' ? 'maintenance' : 'active'
                        await updateCourt.mutateAsync({ id: ct.id, data: { status: nextStatus } })
                        toast.success(`${ct.name}: ${nextStatus === 'active' ? 'Actief' : 'Onderhoud'}`)
                      }}
                    >
                      {ct.status === 'active' ? 'Actief' : 'Onderhoud'}
                    </Button>
                  </div>
                ))}
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (!newCourtName.trim()) return
                  await createCourt.mutateAsync({
                    club_id: selectedClub.id,
                    name: newCourtName.trim(),
                    surface: newCourtSurface,
                    indoor: newCourtIndoor,
                  })
                  setNewCourtName('')
                  toast.success('Baan toegevoegd')
                }}
                className="flex flex-wrap items-end gap-2 pt-2"
              >
                <div className="flex-1 min-w-[140px]">
                  <Input label="Nieuwe baan" placeholder="Baan 9" value={newCourtName} onChange={(e) => setNewCourtName(e.target.value)} />
                </div>
                <Select
                  label="Ondergrond"
                  value={newCourtSurface}
                  onChange={(e) => setNewCourtSurface(e.target.value)}
                  options={[
                    { value: 'clay', label: 'Gravel' },
                    { value: 'hardcourt', label: 'Hardcourt' },
                    { value: 'grass', label: 'Gras' },
                  ]}
                />
                <label className="flex items-center gap-1.5 text-sm pb-2.5">
                  <input type="checkbox" className="rounded" checked={newCourtIndoor} onChange={(e) => setNewCourtIndoor(e.target.checked)} />
                  Indoor
                </label>
                <Button type="submit" size="sm" className="mb-0.5"><Plus className="w-4 h-4" /> Toevoegen</Button>
              </form>
            </div>
          </div>
        )}
      </Dialog>

      {/* Financial Report Dialog */}
      <Dialog open={financialOpen} onClose={() => setFinancialOpen(false)} title={`${t('clubs.financialReport')} - ${selectedClub?.name}`} size="lg">
        {selectedClub && (
          <div className="space-y-4">
            <div className="text-center p-8 border-2 border-dashed border-[var(--color-border)] rounded-xl">
              <BarChart3 className="w-12 h-12 mx-auto text-[var(--color-text-tertiary)] mb-3" />
              <p className="text-sm text-[var(--color-text-secondary)]">{t('clubs.detailedReport')} {selectedClub.name}</p>
              <div className="mt-4 grid grid-cols-3 gap-4 max-w-lg mx-auto">
                <div className="p-3 rounded-lg bg-primary-50 dark:bg-primary-900/20 text-center">
                  <p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.income')}</p>
                  <p className="text-lg font-bold text-primary-600">{formatCurrency(selectedClub.financials.total_income)}</p>
                </div>
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-center">
                  <p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.expenses')}</p>
                  <p className="text-lg font-bold text-red-600">{formatCurrency(selectedClub.financials.total_expenses)}</p>
                </div>
                <div className="p-3 rounded-lg bg-primary-50 dark:bg-primary-900/20 text-center">
                  <p className="text-xs text-[var(--color-text-tertiary)]">{t('clubs.netProfit')}</p>
                  <p className="text-lg font-bold text-primary-600">{formatCurrency(selectedClub.financials.net_profit)}</p>
                </div>
              </div>
            </div>
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                if (selectedClub) {
                  generateReportPDF({
                    title: `Financieel Rapport - ${selectedClub.name}`,
                    period: new Date().getFullYear().toString(),
                    sections: [
                      {
                        heading: 'Inkomsten & Uitgaven',
                        rows: [
                          { label: 'Totale Inkomsten', value: formatCurrency(selectedClub.financials.total_income) },
                          { label: 'Totale Uitgaven', value: formatCurrency(selectedClub.financials.total_expenses) },
                          { label: 'Baanhuur', value: formatCurrency(selectedClub.financials.court_rental) },
                          { label: 'BTW', value: formatCurrency(selectedClub.financials.vat) },
                          { label: 'Netto Winst', value: formatCurrency(selectedClub.financials.net_profit) },
                        ],
                      },
                      {
                        heading: 'Club Details',
                        rows: [
                          { label: 'Banen Overdag', value: String(selectedClub.courts_day) },
                          { label: 'Banen Avond', value: String(selectedClub.courts_evening) },
                          { label: 'Uurtarief', value: formatCurrency(selectedClub.hourly_rate) },
                          { label: 'Avondtarief', value: formatCurrency(selectedClub.evening_rate) },
                        ],
                      },
                    ],
                  })
                  toast.success(`${t('clubs.reportExported')} ${selectedClub.name}`)
                }
              }}
            >
              {t('common.export')}
            </Button>
          </div>
        )}
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteConfirmClub} onClose={() => setDeleteConfirmClub(null)} title={t('clubs.deleteClub')} size="sm">
        <p className="text-sm text-[var(--color-text-secondary)] mb-4">{t('clubs.deleteClubConfirm')}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteConfirmClub(null)}>{t('common.cancel')}</Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (!deleteConfirmClub) return
              try {
                await deleteClub.mutateAsync(deleteConfirmClub)
                setDeleteConfirmClub(null)
                toast.success(t('clubs.clubDeleted'))
              } catch (err: any) {
                toast.error(err.message)
              }
            }}
          >
            {t('common.delete')}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
