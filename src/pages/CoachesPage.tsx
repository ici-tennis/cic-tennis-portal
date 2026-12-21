import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { isManager, isStaff } from '../lib/utils'
import { VIPBadge } from '../components/VIPBadge'
import { Dialog, Button, Input, Select, Textarea, Badge } from '../components/ui'
import { DaySelector } from '../components/DaySelector'
import { Search, UserPlus, Mail, Star, Clock, Link2, Calendar, Loader2, Dumbbell, Plus, Trash2 } from 'lucide-react'
import {
  useClubs,
  useCoachAvailability,
  useCoachAvailabilityMutation,
  useDrillMutations,
  useDrills,
  useUserMutations,
  useUsers,
} from '../hooks/useApiData'
import type { User } from '../types'

export default function CoachesPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const { data: users = [] } = useUsers()
  const { data: clubs = [] } = useClubs()
  const { data: coachAvailability = {} } = useCoachAvailability()
  const { data: drills = [] } = useDrills()
  const { createUser, connectCoach } = useUserMutations()
  const { createDrill, deleteDrill } = useDrillMutations()
  const saveAvailability = useCoachAvailabilityMutation()

  const coaches = users.filter((u) => u.role === 'coach')
  const manager = user ? isManager(user.role) : false
  const staff = user ? isStaff(user.role) : false

  const [search, setSearch] = useState('')
  const [inviteOpen, setInviteOpen] = useState(false)
  const [availabilityOpen, setAvailabilityOpen] = useState(false)
  const [drillOpen, setDrillOpen] = useState(false)
  const [drillTitle, setDrillTitle] = useState('')
  const [drillCategory, setDrillCategory] = useState('Groundstrokes')
  const [drillDuration, setDrillDuration] = useState('20')
  const [drillLevel, setDrillLevel] = useState('all')
  const [drillDesc, setDrillDesc] = useState('')
  const [selectedCoach, setSelectedCoach] = useState<User | null>(null)
  const [inviteEmail, setInviteEmail] = useState('')
  const [availDays, setAvailDays] = useState<string[]>(['Ma', 'Wo', 'Vr'])
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('17:00')
  const [connectingId, setConnectingId] = useState<string | null>(null)

  const filtered = coaches.filter(
    (c) =>
      c.full_name.toLowerCase().includes(search.toLowerCase()) ||
      c.email.toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t('coaches.title')}</h1>
          <p className="text-sm text-[var(--color-text-secondary)]">{t('coaches.subtitle')}</p>
        </div>
        {manager && (
          <Button onClick={() => setInviteOpen(true)} size="sm">
            <UserPlus className="w-4 h-4" /> {t('coaches.inviteCoach')}
          </Button>
        )}
      </div>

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

      {filtered.length === 0 ? (
        <p className="text-center py-12 text-[var(--color-text-tertiary)]">{t('coaches.noCoaches')}</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((coach) => {
            const canEditCoach = manager || user?.id === coach.id
            return (
              <div key={coach.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-primary-100 dark:bg-primary-900/20 flex items-center justify-center font-semibold text-primary-700 dark:text-primary-400">
                      {coach.full_name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                    </div>
                    <div>
                      <p className="font-semibold text-sm">{coach.full_name}</p>
                      <p className="text-xs text-[var(--color-text-tertiary)]">{coach.email}</p>
                    </div>
                  </div>
                  <VIPBadge tier={coach.vip_tier} />
                </div>

                <div className="space-y-2 mb-4">
                  <div className="flex gap-3">
                    {coach.knltb_rating && (
                      <span className="text-xs flex items-center gap-1"><Star className="w-3.5 h-3.5 text-yellow-500" /> KNLTB: {coach.knltb_rating}</span>
                    )}
                    {coach.cic_rating && (
                      <span className="text-xs flex items-center gap-1"><Star className="w-3.5 h-3.5 text-primary-500" /> CIC: {coach.cic_rating}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={coach.stripe_connect_id ? 'success' : 'warning'}>
                      <Link2 className="w-3 h-3 mr-1" />
                      {coach.stripe_connect_id ? t('coaches.stripeConnected') : t('coaches.notConnected')}
                    </Badge>
                  </div>
                </div>

                <div className="flex gap-2">
                  {canEditCoach && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => {
                        setSelectedCoach(coach)
                        const saved = coachAvailability[coach.id]
                        if (saved) {
                          setAvailDays(saved.days)
                          setStartTime(saved.start)
                          setEndTime(saved.end)
                        } else {
                          setAvailDays(['Ma', 'Wo', 'Vr'])
                          setStartTime('09:00')
                          setEndTime('17:00')
                        }
                        setAvailabilityOpen(true)
                      }}
                    >
                      <Clock className="w-4 h-4" /> {t('coaches.manageAvailability')}
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => navigate('/calendar')}>
                    <Calendar className="w-4 h-4" />
                  </Button>
                </div>

                {!coach.stripe_connect_id && canEditCoach && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full mt-2"
                    disabled={connectingId === coach.id}
                    onClick={async () => {
                      setConnectingId(coach.id)
                      try {
                        const result = await connectCoach.mutateAsync(coach.id)
                        toast.success(`${t('coaches.stripeLinked')} ${coach.full_name} (${result.stripe_connect_id.slice(0, 12)}...)`)
                      } catch (err: any) {
                        toast.error(err.message)
                      } finally {
                        setConnectingId(null)
                      }
                    }}
                  >
                    {connectingId === coach.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />} {t('coaches.connectPayments')}
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Drill & Lesson Plan Library */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Dumbbell className="w-5 h-5 text-primary-600" />
              {t('drills.title')}
            </h2>
            <p className="text-sm text-[var(--color-text-secondary)]">{t('drills.subtitle')}</p>
          </div>
          {staff && (
            <Button size="sm" onClick={() => setDrillOpen(true)}>
              <Plus className="w-4 h-4" /> {t('drills.newDrill')}
            </Button>
          )}
        </div>
        {drills.length === 0 ? (
          <p className="text-sm text-[var(--color-text-tertiary)] py-4">{t('drills.empty')}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {drills.map((drill) => (
              <div key={drill.id} className="p-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-secondary)] flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">{drill.title}</span>
                    <Badge variant="info">{drill.category}</Badge>
                    <Badge variant="default">{drill.duration_minutes} min</Badge>
                    <Badge variant="default">{drill.level}</Badge>
                  </div>
                  <p className="text-xs text-[var(--color-text-secondary)]">{drill.description}</p>
                </div>
                {staff && (
                  <button
                    onClick={async () => {
                      try {
                        await deleteDrill.mutateAsync(drill.id)
                        toast.success(t('drills.deletedToast'))
                      } catch (err: any) {
                        toast.error(err.message)
                      }
                    }}
                    className="p-1.5 rounded-lg text-[var(--color-text-tertiary)] hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
                    title={t('common.delete')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Drill Dialog */}
      <Dialog open={drillOpen} onClose={() => setDrillOpen(false)} title={t('drills.newDrill')}>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await createDrill.mutateAsync({
                title: drillTitle.trim(),
                category: drillCategory,
                duration_minutes: parseInt(drillDuration, 10) || 20,
                level: drillLevel,
                description: drillDesc.trim(),
              })
              setDrillOpen(false)
              setDrillTitle('')
              setDrillDesc('')
              toast.success(t('drills.savedToast'))
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Input label={t('drills.name')} value={drillTitle} onChange={(e) => setDrillTitle(e.target.value)} required />
          <div className="grid grid-cols-3 gap-3">
            <Select
              label={t('drills.category')}
              value={drillCategory}
              onChange={(e) => setDrillCategory(e.target.value)}
              options={[
                { value: 'Groundstrokes', label: 'Groundstrokes' },
                { value: 'Serve & Return', label: 'Serve & Return' },
                { value: 'Net Play', label: 'Net Play' },
                { value: 'Footwork', label: 'Footwork' },
                { value: 'Tactics', label: 'Tactics' },
              ]}
            />
            <Input label={t('drills.duration')} type="number" min="5" max="120" value={drillDuration} onChange={(e) => setDrillDuration(e.target.value)} required />
            <Select
              label={t('drills.level')}
              value={drillLevel}
              onChange={(e) => setDrillLevel(e.target.value)}
              options={[
                { value: 'all', label: 'All' },
                { value: 'beginner', label: 'Beginner' },
                { value: 'intermediate', label: 'Intermediate' },
                { value: 'advanced', label: 'Advanced' },
              ]}
            />
          </div>
          <Textarea label={t('drills.description')} value={drillDesc} onChange={(e) => setDrillDesc(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setDrillOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={createDrill.isPending}>{t('common.save')}</Button>
          </div>
        </form>
      </Dialog>

      {/* Invite Coach Dialog */}
      <Dialog open={inviteOpen} onClose={() => setInviteOpen(false)} title={t('coaches.inviteCoach')}>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (coaches.some((c) => c.email?.toLowerCase() === inviteEmail.toLowerCase())) {
              toast.error(t('coaches.duplicateEmail'))
              return
            }
            try {
              await createUser.mutateAsync({
                email: inviteEmail,
                full_name: inviteEmail.split('@')[0],
                role: 'coach',
                vip_tier: 'standard',
                club_ids: clubs[0] ? [clubs[0].id] : [],
              })
              setInviteOpen(false)
              toast.success(`${t('coaches.inviteSent')} ${inviteEmail}`)
              setInviteEmail('')
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Input label={t('common.email')} type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="coach@email.nl" required />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setInviteOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={createUser.isPending}><Mail className="w-4 h-4" /> {t('coaches.sendInvite')}</Button>
          </div>
        </form>
      </Dialog>

      {/* Availability Manager Dialog */}
      <Dialog open={availabilityOpen} onClose={() => setAvailabilityOpen(false)} title={`${t('coaches.manageAvailability')} - ${selectedCoach?.full_name}`} size="lg">
        <div className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-2">{t('coaches.availableDays')}</label>
            <DaySelector selected={availDays} onChange={setAvailDays} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label={t('coaches.startTime')} type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            <Input label={t('coaches.endTime')} type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
          </div>
          <div className="p-4 rounded-lg bg-[var(--color-surface-secondary)]">
            <h4 className="text-sm font-medium mb-2">{t('coaches.currentAvailability')}</h4>
            <div className="space-y-2">
              {availDays.map((day) => (
                <div key={day} className="flex items-center justify-between text-sm">
                  <span className="font-medium">{day}</span>
                  <span className="text-[var(--color-text-secondary)]">{startTime} - {endTime}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAvailabilityOpen(false)}>{t('common.cancel')}</Button>
            <Button
              disabled={saveAvailability.isPending}
              onClick={async () => {
                if (startTime >= endTime) {
                  toast.error(t('coaches.invalidTimeRange'))
                  return
                }
                if (selectedCoach) {
                  try {
                    await saveAvailability.mutateAsync({
                      coachId: selectedCoach.id,
                      data: { days: availDays, start: startTime, end: endTime },
                    })
                    setAvailabilityOpen(false)
                    toast.success(`${t('coaches.availabilitySaved')} ${selectedCoach.full_name}`)
                  } catch (err: any) {
                    toast.error(err.message)
                  }
                }
              }}
            >
              {t('common.save')}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
