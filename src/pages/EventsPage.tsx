import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { isManager, formatCurrency, formatDate } from '../lib/utils'
import { Dialog, Button, Input, Select, Textarea, Badge } from '../components/ui'
import { Search, Plus, Edit2, Trash2, Trophy, Users, Calendar, MapPin, CreditCard, Eye, Settings, Check } from 'lucide-react'
import {
  useClubs,
  useEventMutations,
  useEvents,
  useRegisteredEvents,
  useTournamentMatches,
  useTournamentMutations,
  useWaitlistEvents,
  type TournamentMatchRow,
} from '../hooks/useApiData'
import type { Event, EventType, EventStatus } from '../types'

const typeIcons: Record<EventType, typeof Trophy> = {
  tournament: Trophy,
  masterclass: Users,
  clinic: Users,
  social: Calendar,
}
const typeColors: Record<EventType, string> = {
  tournament: 'bg-purple-100 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400',
  masterclass: 'bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400',
  clinic: 'bg-primary-100 text-primary-700 dark:bg-primary-900/20 dark:text-primary-400',
  social: 'bg-orange-100 text-orange-700 dark:bg-orange-900/20 dark:text-orange-400',
}
const statusVariant: Record<EventStatus, 'default' | 'success' | 'warning' | 'danger' | 'info'> = {
  draft: 'default',
  open: 'success',
  restricted: 'warning',
  full: 'danger',
  in_progress: 'info',
  completed: 'info',
  cancelled: 'danger',
}

export default function EventsPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const { data: events = [] } = useEvents()
  const { data: registeredEventIds = [] } = useRegisteredEvents()
  const { data: waitlistEventIds = [] } = useWaitlistEvents()
  const { data: clubs = [] } = useClubs()
  const {
    createEvent,
    updateEvent,
    deleteEvent,
    registerEvent,
    unregisterEvent,
    joinWaitlist,
    leaveWaitlist,
  } = useEventMutations()

  const registeredEvents = new Set(registeredEventIds)
  const waitlistEvents = new Set(waitlistEventIds)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [eventDialogOpen, setEventDialogOpen] = useState(false)
  const [tournamentEvent, setTournamentEvent] = useState<Event | null>(null)
  const [scoringMatch, setScoringMatch] = useState<TournamentMatchRow | null>(null)
  const [score1, setScore1] = useState('6')
  const [score2, setScore2] = useState('4')

  const { data: matches = [] } = useTournamentMatches(tournamentEvent?.id)
  const { generateBracket, scoreMatch } = useTournamentMutations(tournamentEvent?.id)

  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newType, setNewType] = useState<EventType>('tournament')
  const [newDate, setNewDate] = useState('')
  const [newStartTime, setNewStartTime] = useState('09:00')
  const [newEndTime, setNewEndTime] = useState('18:00')
  const [newLocation, setNewLocation] = useState('')
  const [newClubId, setNewClubId] = useState('')
  const [newCapacity, setNewCapacity] = useState('64')
  const [newPrice, setNewPrice] = useState('35')
  const [newDiscount, setNewDiscount] = useState('15')
  const [newDivisions, setNewDivisions] = useState('')
  const [newJunior, setNewJunior] = useState(false)
  const [newVip, setNewVip] = useState(false)
  const [editingEvent, setEditingEvent] = useState<Event | null>(null)
  const [deleteConfirmEvent, setDeleteConfirmEvent] = useState<string | null>(null)
  const [detailsEventId, setDetailsEventId] = useState<string | null>(null)
  const manager = user ? isManager(user.role) : false

  const filtered = events.filter((e) => {
    const matchSearch = e.title.toLowerCase().includes(search.toLowerCase())
    const matchType = typeFilter === 'all' || e.event_type === typeFilter
    return matchSearch && matchType
  })

  const resetForm = () => {
    setEditingEvent(null)
    setNewTitle('')
    setNewDesc('')
    setNewType('tournament')
    setNewDate('')
    setNewStartTime('09:00')
    setNewEndTime('18:00')
    setNewLocation('')
    setNewClubId('')
    setNewCapacity('64')
    setNewPrice('35')
    setNewDiscount('15')
    setNewDivisions('')
    setNewJunior(false)
    setNewVip(false)
  }

  const rounds = Array.from(new Set(matches.map((m) => m.round))).sort((a, b) => a - b)
  const maxRound = rounds.length > 0 ? rounds[rounds.length - 1] : 0

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{t('events.title')}</h1>
        {manager && (
          <Button onClick={() => { resetForm(); setEventDialogOpen(true) }} size="sm">
            <Plus className="w-4 h-4" /> {t('events.createEvent')}
          </Button>
        )}
      </div>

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
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          options={[
            { value: 'all', label: t('common.all') },
            { value: 'tournament', label: t('events.tournament') },
            { value: 'masterclass', label: t('events.masterclass') },
            { value: 'clinic', label: t('events.clinic') },
            { value: 'social', label: t('events.social') },
          ]}
          className="w-40"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="text-center py-12 text-[var(--color-text-tertiary)]">{t('events.noEvents')}</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((event) => {
            const Icon = typeIcons[event.event_type]
            return (
              <div key={event.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden hover:shadow-md transition-shadow">
                <div className="p-5">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${typeColors[event.event_type]}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-semibold">{event.title}</h3>
                        <div className="flex items-center gap-2 mt-0.5">
                          <Badge variant={statusVariant[event.status]}>{t(`events.statuses.${event.status}`)}</Badge>
                          {waitlistEvents.has(event.id) && <Badge variant="warning">Op wachtlijst</Badge>}
                          {event.vip_only && <Badge variant="warning">VIP</Badge>}
                          {event.junior_only && <Badge variant="info">Junior</Badge>}
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-sm text-[var(--color-text-secondary)] mb-4 line-clamp-2">{event.description}</p>

                  <div className="grid grid-cols-2 gap-2 text-sm mb-4">
                    <span className="flex items-center gap-1.5 text-[var(--color-text-secondary)]"><Calendar className="w-4 h-4" />{formatDate(event.date)}</span>
                    <span className="flex items-center gap-1.5 text-[var(--color-text-secondary)]"><MapPin className="w-4 h-4" />{event.location}</span>
                    <span className="flex items-center gap-1.5 text-[var(--color-text-secondary)]"><Users className="w-4 h-4" />{event.registered_count}/{event.capacity}</span>
                    <span className="flex items-center gap-1.5 text-[var(--color-text-secondary)]"><CreditCard className="w-4 h-4" />{formatCurrency(event.ticket_price)}</span>
                  </div>

                  <div className="w-full bg-[var(--color-surface-tertiary)] rounded-full h-2 mb-4">
                    <div
                      className={`h-2 rounded-full ${event.capacity > 0 && event.registered_count >= event.capacity ? 'bg-red-500' : 'bg-primary-500'}`}
                      style={{ width: `${event.capacity > 0 ? Math.min((event.registered_count / event.capacity) * 100, 100) : 0}%` }}
                    />
                  </div>

                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1" onClick={() => setDetailsEventId(event.id)}>
                      <Eye className="w-4 h-4" /> {t('events.viewDetails')}
                    </Button>
                    {event.status !== 'completed' && event.status !== 'cancelled' && (
                      registeredEvents.has(event.id) ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          onClick={async () => {
                            try {
                              await unregisterEvent.mutateAsync(event.id)
                              toast.success(`${t('events.unregistered')} ${event.title}`)
                            } catch (err: any) {
                              toast.error(err.message)
                            }
                          }}
                        >
                          {t('events.unregister')}
                        </Button>
                      ) : event.status !== 'full' ? (
                        <Button
                          size="sm"
                          className="flex-1"
                          onClick={async () => {
                            try {
                              await registerEvent.mutateAsync({ id: event.id })
                              toast.success(`${t('events.registered')} ${event.title}`)
                            } catch (err: any) {
                              toast.error(err.message)
                            }
                          }}
                        >
                          {t('events.register')}
                        </Button>
                      ) : waitlistEvents.has(event.id) ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          onClick={async () => {
                            try {
                              await leaveWaitlist.mutateAsync(event.id)
                              toast.success(`Uitgeschreven van wachtlijst (${event.title})`)
                            } catch (err: any) {
                              toast.error(err.message)
                            }
                          }}
                        >
                          Wachtlijst verlaten
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="flex-1"
                          onClick={async () => {
                            try {
                              const res = await joinWaitlist.mutateAsync(event.id)
                              toast.success(`Op wachtlijst geplaatst (#${res.position}) voor ${event.title}`)
                            } catch (err: any) {
                              toast.error(err.message)
                            }
                          }}
                        >
                          Op wachtlijst
                        </Button>
                      )
                    )}
                    {manager && event.event_type === 'tournament' && (
                      <Button variant="ghost" size="sm" onClick={() => { setTournamentEvent(event); setScoringMatch(null) }}>
                        <Settings className="w-4 h-4" />
                      </Button>
                    )}
                    {manager && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingEvent(event)
                            setNewTitle(event.title)
                            setNewDesc(event.description)
                            setNewType(event.event_type)
                            setNewDate(event.date)
                            setNewStartTime(event.start_time)
                            setNewEndTime(event.end_time)
                            setNewLocation(event.location)
                            setNewClubId(event.club_id || '')
                            setNewCapacity(String(event.capacity))
                            setNewPrice(String(event.ticket_price))
                            setNewDiscount(String(event.member_discount))
                            setNewDivisions(event.divisions.join(', '))
                            setNewJunior(event.junior_only)
                            setNewVip(event.vip_only)
                            setEventDialogOpen(true)
                          }}
                        >
                          <Edit2 className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="sm" className="text-red-500" onClick={() => setDeleteConfirmEvent(event.id)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Event Create/Edit Dialog */}
      <Dialog open={eventDialogOpen} onClose={() => { setEventDialogOpen(false); resetForm() }} title={editingEvent ? t('events.editEvent') : t('events.createEvent')} size="lg">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const divArr = newDivisions ? newDivisions.split(',').map((d) => d.trim()).filter(Boolean) : []
            const payload: Partial<Event> = {
              title: newTitle,
              description: newDesc,
              event_type: newType,
              date: newDate,
              start_time: newStartTime,
              end_time: newEndTime,
              location: newLocation,
              club_id: newClubId || undefined,
              capacity: parseInt(newCapacity, 10) || 64,
              ticket_price: parseFloat(newPrice) || 0,
              member_discount: parseFloat(newDiscount) || 0,
              divisions: divArr,
              junior_only: newJunior,
              vip_only: newVip,
            }
            try {
              if (editingEvent) {
                await updateEvent.mutateAsync({ id: editingEvent.id, data: payload })
                toast.success(`${t('events.eventUpdated')} "${newTitle}"`)
              } else {
                await createEvent.mutateAsync({ ...payload, status: 'open', registered_count: 0 })
                toast.success(`${t('events.eventCreated')} "${newTitle}"`)
              }
              setEventDialogOpen(false)
              resetForm()
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Input label={t('events.eventTitle')} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} required />
          <Textarea label={t('common.description')} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
          <div className="grid grid-cols-2 gap-4">
            <Select label="Type" value={newType} onChange={(e) => setNewType(e.target.value as EventType)} options={[{ value: 'tournament', label: t('events.tournament') }, { value: 'masterclass', label: t('events.masterclass') }, { value: 'clinic', label: t('events.clinic') }, { value: 'social', label: t('events.social') }]} />
            <Input label={t('common.date')} type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label={t('events.startTime')} type="time" value={newStartTime} onChange={(e) => setNewStartTime(e.target.value)} required />
            <Input label={t('events.endTime')} type="time" value={newEndTime} onChange={(e) => setNewEndTime(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select
              label={t('courses.club', 'Club')}
              value={newClubId}
              onChange={(e) => {
                setNewClubId(e.target.value)
                const club = clubs.find((c) => c.id === e.target.value)
                if (club && !newLocation) setNewLocation(club.name)
              }}
              options={[{ value: '', label: t('common.selectClub') }, ...clubs.map((c) => ({ value: c.id, label: c.name }))]}
            />
            <Input label={t('events.location')} value={newLocation} onChange={(e) => setNewLocation(e.target.value)} required />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <Input label={t('events.capacity')} type="number" value={newCapacity} onChange={(e) => setNewCapacity(e.target.value)} required />
            <Input label={`${t('events.ticketPrice')} (€)`} type="number" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} required />
            <Input label={`${t('events.memberDiscount')} (%)`} type="number" value={newDiscount} onChange={(e) => setNewDiscount(e.target.value)} />
          </div>
          <Input label={`${t('events.divisions')} (komma-gescheiden)`} placeholder="A, B, C" value={newDivisions} onChange={(e) => setNewDivisions(e.target.value)} />
          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="rounded" checked={newJunior} onChange={(e) => setNewJunior(e.target.checked)} /> {t('events.juniorOnly')}</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="rounded" checked={newVip} onChange={(e) => setNewVip(e.target.checked)} /> {t('events.vipOnly')}</label>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => { setEventDialogOpen(false); resetForm() }}>{t('common.cancel')}</Button>
            <Button type="submit">{editingEvent ? t('common.update') : t('common.save')}</Button>
          </div>
        </form>
      </Dialog>

      {/* Event Details Dialog */}
      <Dialog open={!!detailsEventId} onClose={() => setDetailsEventId(null)} title={events.find((e) => e.id === detailsEventId)?.title || ''} size="lg">
        {(() => {
          const ev = events.find((e) => e.id === detailsEventId)
          return ev ? (
            <div className="space-y-4">
              <p className="text-sm text-[var(--color-text-secondary)]">{ev.description}</p>
              <div className="grid grid-cols-2 gap-4">
                <div><p className="text-xs text-[var(--color-text-tertiary)]">Datum</p><p className="text-sm font-medium">{formatDate(ev.date)}</p></div>
                <div><p className="text-xs text-[var(--color-text-tertiary)]">Tijd</p><p className="text-sm font-medium">{ev.start_time} - {ev.end_time}</p></div>
                <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('events.location')}</p><p className="text-sm font-medium">{ev.location}</p></div>
                <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('events.capacity')}</p><p className="text-sm font-medium">{ev.registered_count}/{ev.capacity}</p></div>
                <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('events.ticketPriceLabel')}</p><p className="text-sm font-medium">{formatCurrency(ev.ticket_price)}</p></div>
                <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('events.memberDiscountLabel')}</p><p className="text-sm font-medium">{ev.member_discount}%</p></div>
              </div>
              {ev.divisions.length > 0 && (
                <div>
                  <p className="text-xs text-[var(--color-text-tertiary)] mb-1">{t('events.divisionsLabel')}</p>
                  <div className="flex gap-1">{ev.divisions.map((d) => <Badge key={d}>{d}</Badge>)}</div>
                </div>
              )}
            </div>
          ) : null
        })()}
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteConfirmEvent} onClose={() => setDeleteConfirmEvent(null)} title={t('events.deleteEvent')} size="sm">
        <p className="text-sm text-[var(--color-text-secondary)] mb-4">{t('events.deleteEventConfirm')}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteConfirmEvent(null)}>{t('common.cancel')}</Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (!deleteConfirmEvent) return
              try {
                await deleteEvent.mutateAsync(deleteConfirmEvent)
                setDeleteConfirmEvent(null)
                toast.success(t('events.eventDeleted'))
              } catch (err: any) {
                toast.error(err.message)
              }
            }}
          >
            {t('common.delete')}
          </Button>
        </div>
      </Dialog>

      {/* Tournament Management Dialog */}
      <Dialog
        open={!!tournamentEvent}
        onClose={() => { setTournamentEvent(null); setScoringMatch(null) }}
        title={`${t('events.manageTournament')} - ${tournamentEvent?.title}`}
        size="xl"
      >
        <div className="space-y-5">
          <div className="flex flex-wrap gap-3">
            <Button
              size="sm"
              disabled={generateBracket.isPending}
              onClick={async () => {
                if (!tournamentEvent) return
                try {
                  const res = await generateBracket.mutateAsync(tournamentEvent.id)
                  setTournamentEvent(res.event)
                  toast.success(`${t('events.bracketGeneratedFor')} ${res.matches.length} wedstrijden!`)
                } catch (err: any) {
                  toast.error(err.message)
                }
              }}
            >
              <Trophy className="w-4 h-4" /> {t('events.generateBracket')}
            </Button>
          </div>

          {scoringMatch && tournamentEvent && (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                try {
                  const res = await scoreMatch.mutateAsync({
                    eventId: tournamentEvent.id,
                    matchId: scoringMatch.id,
                    player1_score: parseInt(score1, 10) || 0,
                    player2_score: parseInt(score2, 10) || 0,
                  })
                  setTournamentEvent(res.event)
                  setScoringMatch(null)
                  const cicSummary =
                    res.rating_updates && res.rating_updates.length > 0
                      ? ` (CIC: ${res.rating_updates.map((u) => `${u.full_name.split(' ')[0]} ${u.delta >= 0 ? '+' : ''}${u.delta.toFixed(2)}`).join(', ')})`
                      : ''
                  toast.success(`Uitslag opgeslagen: ${res.match.winner_name} wint!${cicSummary}`)
                } catch (err: any) {
                  toast.error(err.message)
                }
              }}
              className="p-4 rounded-xl bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 space-y-3"
            >
              <p className="text-sm font-semibold">
                Uitslag invoeren: {scoringMatch.player1_name} vs {scoringMatch.player2_name}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label={scoringMatch.player1_name || 'Speler 1'}
                  type="number"
                  min="0"
                  value={score1}
                  onChange={(e) => setScore1(e.target.value)}
                  required
                />
                <Input
                  label={scoringMatch.player2_name || 'Speler 2'}
                  type="number"
                  min="0"
                  value={score2}
                  onChange={(e) => setScore2(e.target.value)}
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setScoringMatch(null)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" size="sm" disabled={scoreMatch.isPending}>
                  <Check className="w-4 h-4" /> {t('common.save')}
                </Button>
              </div>
            </form>
          )}

          <div className="border border-[var(--color-border)] rounded-xl p-6 overflow-x-auto">
            {matches.length === 0 ? (
              <div className="text-center py-6">
                <Trophy className="w-12 h-12 mx-auto text-[var(--color-text-tertiary)] mb-3" />
                <h3 className="font-semibold mb-1">{t('events.tournamentBracket')}</h3>
                <p className="text-sm text-[var(--color-text-secondary)]">{t('events.generateBracketHint')}</p>
              </div>
            ) : (
              <div className="flex gap-8 min-w-max">
                {rounds.map((r) => {
                  const roundMatches = matches.filter((m) => m.round === r)
                  const roundLabel =
                    r === maxRound
                      ? 'Finale'
                      : r === maxRound - 1 && maxRound > 2
                        ? 'Halve finale'
                        : `${t('events.round')} ${r}`
                  return (
                    <div key={r} className="space-y-4 min-w-[200px]">
                      <p className="text-xs font-semibold text-[var(--color-text-tertiary)] uppercase">{roundLabel}</p>
                      <div className="space-y-4">
                        {roundMatches.map((m) => {
                          const canScore =
                            Boolean(m.player1_name && m.player2_name && m.player2_name !== 'BYE')
                          return (
                            <button
                              key={m.id}
                              type="button"
                              disabled={!canScore}
                              onClick={() => {
                                setScoringMatch(m)
                                setScore1(String(m.player1_score ?? 6))
                                setScore2(String(m.player2_score ?? 4))
                              }}
                              className={`w-full text-left rounded-lg p-3 text-xs border transition-colors ${
                                m.winner_name
                                  ? 'bg-primary-50 dark:bg-primary-900/10 border-primary-300 dark:border-primary-800'
                                  : canScore
                                    ? 'bg-[var(--color-surface-secondary)] border-[var(--color-border)] hover:border-primary-500 cursor-pointer'
                                    : 'bg-[var(--color-surface-secondary)] border-[var(--color-border)] opacity-70'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className={m.winner_name && m.winner_name === m.player1_name ? 'font-bold text-primary-700 dark:text-primary-400' : 'font-medium'}>
                                  {m.player1_name || 'TBD'}
                                </span>
                                {m.player1_score !== null && <span className="font-bold">{m.player1_score}</span>}
                              </div>
                              <div className="flex items-center justify-between mt-1">
                                <span className={m.winner_name && m.winner_name === m.player2_name ? 'font-bold text-primary-700 dark:text-primary-400' : 'text-[var(--color-text-secondary)]'}>
                                  {m.player2_name || 'TBD'}
                                </span>
                                {m.player2_score !== null && <span className="font-bold">{m.player2_score}</span>}
                              </div>
                              {canScore && !m.winner_name && (
                                <p className="text-[10px] text-primary-600 mt-1.5">Klik om uitslag in te voeren</p>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </Dialog>
    </div>
  )
}
