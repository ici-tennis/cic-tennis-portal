import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { isManager } from '../lib/utils'
import { VIPBadge } from '../components/VIPBadge'
import { Badge, Dialog, Button, Input, Select } from '../components/ui'
import { Search, UserPlus, Package, Sparkles, Mail, Star, Phone, CheckCircle, Loader2, ClipboardList, ExternalLink } from 'lucide-react'
import {
  useBookingMutations,
  useClubs,
  useGenerateSchedule,
  usePackages,
  useTrialMutations,
  useTrialRequests,
  useUserMutations,
  useUserPackageMutations,
  useUsers,
  type ScheduleProposal,
} from '../hooks/useApiData'

export default function PlayersPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const { data: users = [] } = useUsers()
  const { data: packages = [] } = usePackages()
  const { data: clubs = [] } = useClubs()
  const { createUser } = useUserMutations()
  const { assignUserPackage } = useUserPackageMutations()
  const { createBooking } = useBookingMutations()
  const generateSchedule = useGenerateSchedule()

  const players = users.filter((u) => u.role === 'trainee')
  const coaches = users.filter((u) => u.role === 'coach')
  const manager = user ? isManager(user.role) : false
  const { data: trialRequests = [] } = useTrialRequests(user?.role === 'coach' || manager)
  const { updateTrialStatus, convertTrial } = useTrialMutations()

  const [viewTab, setViewTab] = useState<'players' | 'trials'>('players')
  const pendingTrialCount = trialRequests.filter((tr) => tr.status === 'pending').length

  const [search, setSearch] = useState('')
  const [vipFilter, setVipFilter] = useState<string>('all')
  const [inviteOpen, setInviteOpen] = useState(false)
  const [assignOpen, setAssignOpen] = useState(false)
  const [autoScheduleOpen, setAutoScheduleOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [selectedPlayer, setSelectedPlayer] = useState<string>('')
  const [selectedPackage, setSelectedPackage] = useState<string>('')
  const [aiPlayer, setAiPlayer] = useState<string>('')
  const [aiLessons, setAiLessons] = useState<string>('5')
  const [aiResults, setAiResults] = useState<ScheduleProposal[] | null>(null)

  const filteredPlayers = players.filter((p) => {
    const matchSearch =
      p.full_name.toLowerCase().includes(search.toLowerCase()) ||
      p.email.toLowerCase().includes(search.toLowerCase())
    const matchVip = vipFilter === 'all' || p.vip_tier === vipFilter
    return matchSearch && matchVip
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t('players.title')}</h1>
          <p className="text-sm text-[var(--color-text-secondary)]">{t('players.subtitle')}</p>
        </div>
        {manager && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setInviteOpen(true)} size="sm">
              <UserPlus className="w-4 h-4" /> {t('players.invitePlayer')}
            </Button>
            <Button variant="secondary" onClick={() => setAssignOpen(true)} size="sm">
              <Package className="w-4 h-4" /> {t('players.assignPackage')}
            </Button>
            <Button variant="secondary" onClick={() => setAutoScheduleOpen(true)} size="sm">
              <Sparkles className="w-4 h-4" /> {t('players.autoSchedule')}
            </Button>
          </div>
        )}
      </div>

      {/* Role-scoped Leads / Players Switcher */}
      {(manager || user?.role === 'coach') && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1 bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-1">
            <button
              type="button"
              onClick={() => setViewTab('players')}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                viewTab === 'players'
                  ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-400'
                  : 'text-[var(--color-text-secondary)]'
              }`}
            >
              Spelers ({players.length})
            </button>
            <button
              type="button"
              onClick={() => setViewTab('trials')}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
                viewTab === 'trials'
                  ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-400'
                  : 'text-[var(--color-text-secondary)]'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              Proefles Aanvragen
              {pendingTrialCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-500 text-white">
                  {pendingTrialCount}
                </span>
              )}
            </button>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate('/proefles')}>
            <ExternalLink className="w-3.5 h-3.5" /> Open /proefles formulier
          </Button>
        </div>
      )}

      {viewTab === 'trials' && (manager || user?.role === 'coach') && (
        <div className="space-y-3">
          {trialRequests.length === 0 ? (
            <div className="text-center py-12 text-[var(--color-text-tertiary)] bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)]">
              Nog geen proefles-aanvragen ontvangen.
            </div>
          ) : (
            trialRequests.map((tr) => (
              <div
                key={tr.id}
                className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-sm">{tr.full_name}</h3>
                    <Badge
                      variant={
                        tr.status === 'converted'
                          ? 'success'
                          : tr.status === 'contacted'
                            ? 'info'
                            : tr.status === 'archived'
                              ? 'default'
                              : 'warning'
                      }
                    >
                      {tr.status === 'pending'
                        ? 'Nieuw'
                        : tr.status === 'contacted'
                          ? 'Gecontacteerd'
                          : tr.status === 'converted'
                            ? 'Omgezet naar speler'
                            : 'Gearchiveerd'}
                    </Badge>
                    <Badge variant="default">{tr.experience_level}</Badge>
                  </div>
                  <p className="text-xs text-[var(--color-text-secondary)]">
                    {tr.email}{tr.phone ? ` • ${tr.phone}` : ''}{tr.club_name ? ` • ${tr.club_name}` : ''}
                  </p>
                  {tr.preferred_days?.length > 0 && (
                    <p className="text-xs text-[var(--color-text-tertiary)]">
                      Voorkeursdagen: {tr.preferred_days.join(', ')}
                    </p>
                  )}
                  {tr.notes && (
                    <p className="text-xs text-[var(--color-text-secondary)] bg-[var(--color-surface-secondary)] px-2.5 py-1.5 rounded mt-1">
                      {tr.notes}
                    </p>
                  )}
                </div>

                {manager && tr.status !== 'converted' && (
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {tr.status === 'pending' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={updateTrialStatus.isPending}
                        onClick={async () => {
                          try {
                            await updateTrialStatus.mutateAsync({ id: tr.id, status: 'contacted' })
                            toast.success(`${tr.full_name} gemarkeerd als gecontacteerd`)
                          } catch (err: any) {
                            toast.error(err.message)
                          }
                        }}
                      >
                        Markeer gecontacteerd
                      </Button>
                    )}
                    <Button
                      size="sm"
                      disabled={convertTrial.isPending}
                      onClick={async () => {
                        try {
                          const res = await convertTrial.mutateAsync(tr.id)
                          toast.success(
                            `${res.user.full_name} omgezet naar speler! Tijdelijk wachtwoord: ${res.temp_password}`,
                          )
                        } catch (err: any) {
                          toast.error(err.message)
                        }
                      }}
                    >
                      <UserPlus className="w-3.5 h-3.5" /> Omzetten naar speler
                    </Button>
                    {tr.status !== 'archived' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={updateTrialStatus.isPending}
                        onClick={async () => {
                          try {
                            await updateTrialStatus.mutateAsync({ id: tr.id, status: 'archived' })
                            toast.info(`${tr.full_name} gearchiveerd`)
                          } catch (err: any) {
                            toast.error(err.message)
                          }
                        }}
                      >
                        Archiveer
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {viewTab === 'players' && (
        <>
          {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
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
        <Select
          value={vipFilter}
          onChange={(e) => setVipFilter(e.target.value)}
          options={[
            { value: 'all', label: t('common.all') },
            { value: 'priority', label: 'Priority' },
            { value: 'gold', label: 'Gold' },
            { value: 'platinum', label: 'Platinum' },
            { value: 'standard', label: 'Standard' },
          ]}
          className="w-40"
        />
      </div>

      {/* Players List */}
      {filteredPlayers.length === 0 ? (
        <div className="text-center py-12 text-[var(--color-text-tertiary)]">
          <p>{t('players.noPlayers')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPlayers.map((player) => (
            <div key={player.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-primary-100 dark:bg-primary-900/20 flex items-center justify-center font-semibold text-primary-700 dark:text-primary-400">
                    {player.full_name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                  </div>
                  <div>
                    <p className="font-semibold text-sm">{player.full_name}</p>
                    <p className="text-xs text-[var(--color-text-tertiary)]">{player.email}</p>
                  </div>
                </div>
                <VIPBadge tier={player.vip_tier} />
              </div>

              <div className="space-y-2 mb-4">
                {player.phone && (
                  <p className="text-xs text-[var(--color-text-secondary)] flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" /> {player.phone}
                  </p>
                )}
                <div className="flex gap-3">
                  {player.knltb_rating && (
                    <span className="text-xs flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 text-yellow-500" /> KNLTB: {player.knltb_rating}
                    </span>
                  )}
                  {player.cic_rating && (
                    <span className="text-xs flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 text-primary-500" /> CIC: {player.cic_rating}
                    </span>
                  )}
                </div>
              </div>

              <Button variant="outline" size="sm" className="w-full" onClick={() => navigate(`/players/${player.id}`)}>
                {t('players.viewProfile')}
              </Button>
            </div>
          ))}
        </div>
      )}
        </>
      )}

      {/* Invite Player Dialog */}
      <Dialog open={inviteOpen} onClose={() => setInviteOpen(false)} title={t('players.invitePlayer')}>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await createUser.mutateAsync({
                email: inviteEmail,
                full_name: inviteEmail.split('@')[0],
                role: 'trainee',
                vip_tier: 'standard',
                club_ids: clubs[0] ? [clubs[0].id] : [],
              })
              setInviteOpen(false)
              toast.success(`${t('players.inviteSent')} ${inviteEmail}`)
              setInviteEmail('')
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Input label={t('common.email')} type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="speler@email.nl" required />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setInviteOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={createUser.isPending}><Mail className="w-4 h-4" /> {t('players.sendInvite')}</Button>
          </div>
        </form>
      </Dialog>

      {/* Assign Package Dialog */}
      <Dialog open={assignOpen} onClose={() => setAssignOpen(false)} title={t('players.assignPackage')}>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const player = players.find((p) => p.id === selectedPlayer)
            const pkg = packages.find((p) => p.id === selectedPackage)
            if (!player || !pkg) return
            try {
              await assignUserPackage.mutateAsync({ user_id: player.id, package_id: pkg.id })
              setAssignOpen(false)
              toast.success(`${pkg.name} ${t('players.packageAssigned')} ${player.full_name}`)
              setSelectedPlayer('')
              setSelectedPackage('')
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Select
            label={t('common.player')}
            value={selectedPlayer}
            onChange={(e) => setSelectedPlayer(e.target.value)}
            options={[{ value: '', label: t('common.selectPlayer') }, ...players.map((p) => ({ value: p.id, label: p.full_name }))]}
          />
          <Select
            label={t('common.package')}
            value={selectedPackage}
            onChange={(e) => setSelectedPackage(e.target.value)}
            options={[
              { value: '', label: t('common.selectPackage') },
              ...packages.filter((p) => p.active).map((p) => ({ value: p.id, label: `${p.name} - €${p.price}` })),
            ]}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setAssignOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={!selectedPlayer || !selectedPackage || assignUserPackage.isPending}>{t('players.assignPackage')}</Button>
          </div>
        </form>
      </Dialog>

      {/* Auto Schedule Dialog */}
      <Dialog open={autoScheduleOpen} onClose={() => { setAutoScheduleOpen(false); setAiResults(null) }} title={t('players.autoSchedule')}>
        <div className="space-y-4">
          <div className="p-4 rounded-lg bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800">
            <p className="text-sm text-primary-700 dark:text-primary-400 flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              {t('players.aiDescription')}
            </p>
          </div>
          <Select
            label={t('common.player')}
            value={aiPlayer}
            onChange={(e) => setAiPlayer(e.target.value)}
            options={[{ value: '', label: t('common.selectPlayer') }, ...players.map((p) => ({ value: p.id, label: p.full_name }))]}
          />
          <Select
            label={t('players.lessonsCount')}
            value={aiLessons}
            onChange={(e) => setAiLessons(e.target.value)}
            options={[
              { value: '5', label: `5 ${t('players.lessons')}` },
              { value: '10', label: `10 ${t('players.lessons')}` },
              { value: '20', label: `20 ${t('players.lessons')}` },
            ]}
          />

          {aiResults && (
            <div className="space-y-2">
              <h4 className="text-sm font-semibold flex items-center gap-2 text-primary-600"><CheckCircle className="w-4 h-4" /> {t('players.aiPlanningResult')} ({aiResults.length})</h4>
              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {aiResults.map((r, i) => (
                  <div key={i} className="p-2.5 rounded-lg bg-[var(--color-surface-secondary)] text-sm space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{r.date}</span>
                      <span>{r.time} - {r.endTime}</span>
                      <span className="text-[var(--color-text-secondary)]">{r.coach}</span>
                    </div>
                    <p className="text-xs text-[var(--color-text-tertiary)]">{r.club}{r.courtName ? ` • ${r.courtName}` : ''} • {r.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setAutoScheduleOpen(false); setAiResults(null) }}>{t('common.cancel')}</Button>
            {aiResults ? (
              <Button
                disabled={createBooking.isPending || aiResults.length === 0}
                onClick={async () => {
                  const player = players.find((p) => p.id === aiPlayer)
                  let createdCount = 0
                  for (const r of aiResults) {
                    try {
                      await createBooking.mutateAsync({
                        user_id: aiPlayer,
                        coach_id: r.coachId,
                        club_id: r.clubId,
                        court_id: r.courtId || undefined,
                        date: r.isoDate,
                        start_time: r.time,
                        end_time: r.endTime,
                        duration: r.duration || 60,
                        status: 'confirmed',
                        notes: 'AI automatische planning',
                      })
                      createdCount++
                    } catch {
                      /* skip conflicting slot */
                    }
                  }
                  setAutoScheduleOpen(false)
                  setAiResults(null)
                  toast.success(`${createdCount} ${t('players.lessonsScheduled')} ${player?.full_name || t('common.player')}`)
                  navigate('/calendar')
                }}
              >
                <CheckCircle className="w-4 h-4" /> {t('players.confirmSchedule')}
              </Button>
            ) : (
              <Button
                disabled={generateSchedule.isPending || !aiPlayer || coaches.length === 0 || clubs.length === 0}
                onClick={async () => {
                  const count = parseInt(aiLessons, 10) || 5
                  try {
                    const res = await generateSchedule.mutateAsync({
                      period: count > 10 ? 'month' : 'twoweeks',
                      club_id: 'all',
                      coach_id: 'all',
                      player_id: aiPlayer,
                      time_slot: 'any',
                      duration: 60,
                      max_per_day: 2,
                      focus: 'balanced',
                    })
                    setAiResults(res.proposals.slice(0, count))
                  } catch (err: any) {
                    toast.error(err.message)
                  }
                }}
              >
                {generateSchedule.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {generateSchedule.isPending ? t('players.aiAnalyzing') : t('players.startPlanning')}
              </Button>
            )}
          </div>
        </div>
      </Dialog>
    </div>
  )
}
