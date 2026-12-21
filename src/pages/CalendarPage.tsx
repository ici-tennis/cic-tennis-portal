import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { isManager, isStaff, formatTime, formatCurrency, formatDate } from '../lib/utils'
import { Dialog, Button, Input, Select, Textarea, Badge } from '../components/ui'
import {
  Plus, Sparkles, ChevronLeft, ChevronRight, Clock, CheckCircle,
  Loader2, Pencil, X, CloudRain, Users, UserPlus, MessageSquare, Download, Dumbbell, MapPin, Trash2,
} from 'lucide-react'
import { apiDownload } from '../services/api'
import {
  format, addDays, startOfWeek, endOfWeek, addWeeks, subWeeks,
  startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isToday, addMonths, subMonths,
} from 'date-fns'
import { nl } from 'date-fns/locale'
import {
  useBookings,
  useBookingMutations,
  useClubs,
  useCourtRentalMutations,
  useCourtRentals,
  useCourts,
  useDrills,
  useGenerateSchedule,
  useUsers,
  type ScheduleProposal,
} from '../hooks/useApiData'
import type { Booking, BookingStatus } from '../types'

const TIME_SLOTS = Array.from({ length: 13 }, (_, i) => {
  const h = 8 + i
  return `${h.toString().padStart(2, '0')}:00`
})

type ViewMode = 'day' | 'week' | 'month'

const ATTENDANCE_LABELS: Record<string, string> = {
  present: 'Aanwezig',
  late: 'Te laat',
  no_show: 'No-show',
  rain_cancelled: 'Regen geannuleerd',
}

export default function CalendarPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const { data: bookings = [] } = useBookings()
  const { data: clubs = [] } = useClubs()
  const { data: users = [] } = useUsers()
  const { data: drills = [] } = useDrills()
  const { data: courtRentals = [] } = useCourtRentals()
  const { createBooking, updateBooking, joinGroupBooking, weatherCancel } = useBookingMutations()
  const { createCourtRental, cancelCourtRental } = useCourtRentalMutations()
  const generateSchedule = useGenerateSchedule()

  const [view, setView] = useState<ViewMode>('week')
  const [currentDate, setCurrentDate] = useState(() => new Date())
  const [clubFilter, setClubFilter] = useState('all')
  const [bookingOpen, setBookingOpen] = useState(false)
  const [schedulerOpen, setSchedulerOpen] = useState(false)
  const [weatherOpen, setWeatherOpen] = useState(false)

  const [aiResults, setAiResults] = useState<ScheduleProposal[] | null>(null)
  const [aiPeriod, setAiPeriod] = useState('week')
  const [aiClub, setAiClub] = useState('all')
  const [aiCoach, setAiCoach] = useState('all')
  const [aiTimeSlot, setAiTimeSlot] = useState('any')
  const [aiDuration, setAiDuration] = useState('60')
  const [aiMaxPerDay, setAiMaxPerDay] = useState('3')
  const [aiFocus, setAiFocus] = useState('balanced')
  const [aiPlayers, setAiPlayers] = useState('all')
  const [aiNotes, setAiNotes] = useState('')

  const [bookPlayer, setBookPlayer] = useState('')
  const [bookDate, setBookDate] = useState(() => format(addDays(new Date(), 1), 'yyyy-MM-dd'))
  const [bookTime, setBookTime] = useState('10:00')
  const [bookDuration, setBookDuration] = useState('60')
  const [bookCoach, setBookCoach] = useState('')
  const [bookClub, setBookClub] = useState('')
  const [bookCourt, setBookCourt] = useState('')
  const [bookLessonType, setBookLessonType] = useState<'private' | 'group'>('private')
  const [bookMaxParticipants, setBookMaxParticipants] = useState('4')
  const [bookGroupPlayers, setBookGroupPlayers] = useState<string[]>([])
  const [bookRepeatWeeks, setBookRepeatWeeks] = useState('1')
  const [bookDrillId, setBookDrillId] = useState('')
  const [bookNotes, setBookNotes] = useState('')

  const [rentalOpen, setRentalOpen] = useState(false)
  const [rentalClub, setRentalClub] = useState('')
  const [rentalCourt, setRentalCourt] = useState('')
  const [rentalDate, setRentalDate] = useState(() => format(addDays(new Date(), 1), 'yyyy-MM-dd'))
  const [rentalTime, setRentalTime] = useState('14:00')
  const [rentalDuration, setRentalDuration] = useState('60')
  const [rentalNotes, setRentalNotes] = useState('')

  const [weatherClub, setWeatherClub] = useState('')
  const [weatherDate, setWeatherDate] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [weatherOutdoorOnly, setWeatherOutdoorOnly] = useState(true)
  const [weatherReason, setWeatherReason] = useState('Regen / onbespeelbare buitenbanen')

  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null)
  const [editMode, setEditMode] = useState(false)
  const [editDate, setEditDate] = useState('')
  const [editTime, setEditTime] = useState('')
  const [editDuration, setEditDuration] = useState('60')
  const [editCoach, setEditCoach] = useState('')
  const [editClub, setEditClub] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [detailAttendance, setDetailAttendance] = useState('')
  const [detailCoachNotes, setDetailCoachNotes] = useState('')

  const coaches = users.filter((u) => u.role === 'coach')
  const trainees = users.filter((u) => u.role === 'trainee')
  const userClubIds = user?.club_ids ?? []
  const isOwner = user?.role === 'owner'
  const manager = user ? isManager(user.role) : false
  const staff = user ? isStaff(user.role) : false

  const visibleClubs = isOwner || userClubIds.length === 0
    ? clubs
    : clubs.filter((c) => userClubIds.includes(c.id))
  const clubOptions = visibleClubs.map((c) => ({ value: c.id, label: c.name }))
  const coachOptions = coaches.map((c) => ({ value: c.id, label: c.full_name }))

  const activeBookClubId = bookClub || visibleClubs[0]?.id || ''
  const { data: clubCourts = [] } = useCourts(activeBookClubId || undefined)
  const activeRentalClubId = rentalClub || visibleClubs[0]?.id || ''
  const { data: rentalCourts = [] } = useCourts(activeRentalClubId || undefined)
  const selectedRentalClubObj = clubs.find((c) => c.id === activeRentalClubId)
  const rentalHour = parseInt(rentalTime.split(':')[0] || '14', 10) || 14
  const estimatedRentalPrice =
    Math.round(
      ((rentalHour >= 18
        ? (selectedRentalClubObj?.evening_rate ?? 35)
        : (selectedRentalClubObj?.hourly_rate ?? 25)) *
        ((parseInt(rentalDuration, 10) || 60) / 60)) *
        100,
    ) / 100

  const computeEndTime = (start: string, durMinutes: number) => {
    const [startH, startM] = start.split(':').map(Number)
    const totalMin = startH * 60 + startM + durMinutes
    return `${Math.floor(totalMin / 60).toString().padStart(2, '0')}:${(totalMin % 60).toString().padStart(2, '0')}`
  }

  const openBookingDetail = (b: Booking) => {
    setSelectedBooking(b)
    setEditMode(false)
    setConfirmCancel(false)
    setDetailAttendance(b.attendance || '')
    setDetailCoachNotes(b.coach_notes || '')
  }

  const openEdit = (b: Booking) => {
    setEditDate(b.date)
    setEditTime(b.start_time)
    setEditDuration(String(b.duration))
    setEditCoach(b.coach_id)
    setEditClub(b.club_id)
    setEditNotes(b.notes || '')
    setEditMode(true)
  }

  const saveEdit = async () => {
    if (!selectedBooking) return
    const dur = parseInt(editDuration, 10) || 60
    const endTime = computeEndTime(editTime, dur)
    try {
      await updateBooking.mutateAsync({
        id: selectedBooking.id,
        data: {
          date: editDate,
          start_time: editTime,
          end_time: endTime,
          duration: dur,
          coach_id: editCoach,
          club_id: editClub,
          notes: editNotes,
        },
      })
      setEditMode(false)
      setSelectedBooking(null)
      toast.success(t('calendar.bookingUpdated'))
    } catch (err: any) {
      toast.error(err.message || 'Bijwerken mislukt')
    }
  }

  const filteredBookings = bookings.filter((b) => {
    if (!isOwner && userClubIds.length > 0 && !userClubIds.includes(b.club_id)) return false
    return clubFilter === 'all' || b.club_id === clubFilter
  })

  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 })
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

  const monthStart = startOfMonth(currentDate)
  const monthEnd = endOfMonth(currentDate)
  const monthDays = eachDayOfInterval({
    start: startOfWeek(monthStart, { weekStartsOn: 1 }),
    end: endOfWeek(monthEnd, { weekStartsOn: 1 }),
  })

  const getBookingsForDate = (date: string) => filteredBookings.filter((b) => b.date === date)

  const navigate = (dir: number) => {
    if (view === 'day') setCurrentDate((d) => addDays(d, dir))
    else if (view === 'week') setCurrentDate((d) => (dir > 0 ? addWeeks(d, 1) : subWeeks(d, 1)))
    else setCurrentDate((d) => (dir > 0 ? addMonths(d, 1) : subMonths(d, 1)))
  }

  const statusBg = (status: BookingStatus) => {
    switch (status) {
      case 'confirmed': return 'bg-primary-600'
      case 'pending': return 'bg-amber-500'
      case 'completed': return 'bg-primary-600'
      case 'cancelled': return 'bg-red-500'
    }
  }

  const canModifySelected =
    selectedBooking &&
    (selectedBooking.status === 'pending' || selectedBooking.status === 'confirmed') &&
    (manager || selectedBooking.user_id === user?.id || selectedBooking.coach_id === user?.id)

  const canConfirmSelected =
    selectedBooking &&
    selectedBooking.status === 'pending' &&
    (manager || (user?.role === 'coach' && selectedBooking.coach_id === user.id))

  const canCompleteSelected =
    selectedBooking &&
    selectedBooking.status === 'confirmed' &&
    (manager || (user?.role === 'coach' && selectedBooking.coach_id === user.id))

  const canCoachFeedback =
    selectedBooking &&
    (manager || (user?.role === 'coach' && selectedBooking.coach_id === user.id))

  const canJoinGroup =
    selectedBooking &&
    user?.role === 'trainee' &&
    selectedBooking.lesson_type === 'group' &&
    selectedBooking.status !== 'cancelled' &&
    selectedBooking.user_id !== user.id &&
    !(selectedBooking.participants || []).some((p) => p.user_id === user.id) &&
    (selectedBooking.participants?.length || 1) < (selectedBooking.max_participants || 4)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t('calendar.title')}</h1>
          <p className="text-sm text-[var(--color-text-secondary)]">{t('calendar.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              if (!bookCoach && coaches.length > 0) setBookCoach(coaches[0].id)
              if (!bookClub && visibleClubs.length > 0) setBookClub(visibleClubs[0].id)
              setBookCourt('')
              setBookLessonType('private')
              setBookRepeatWeeks('1')
              setBookGroupPlayers([])
              setBookingOpen(true)
            }}
            size="sm"
          >
            <Plus className="w-4 h-4" /> {t('calendar.bookLesson')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (!rentalClub && visibleClubs.length > 0) setRentalClub(visibleClubs[0].id)
              setRentalCourt('')
              setRentalNotes('')
              setRentalOpen(true)
            }}
          >
            <MapPin className="w-4 h-4" /> {t('courtRental.bookBtn')}
          </Button>
          {staff && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!weatherClub && visibleClubs.length > 0) setWeatherClub(visibleClubs[0].id)
                setWeatherOpen(true)
              }}
            >
              <CloudRain className="w-4 h-4" /> Regen annulering
            </Button>
          )}
          {manager && (
            <Button variant="secondary" onClick={() => setSchedulerOpen(true)} size="sm">
              <Sparkles className="w-4 h-4" /> {t('calendar.aiScheduler')}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              try {
                await apiDownload('/bookings/export.ics', 'cic-tennis-agenda.ics')
                toast.success('Agenda geëxporteerd (.ics)')
              } catch (err: any) {
                toast.error(err.message)
              }
            }}
          >
            <Download className="w-4 h-4" /> Exporteer .ics
          </Button>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate(-1)} className="p-1.5 rounded-lg hover:bg-[var(--color-surface-secondary)]">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-sm font-medium min-w-[160px] text-center">
            {view === 'day' && format(currentDate, 'EEEE d MMMM yyyy', { locale: nl })}
            {view === 'week' && `${format(weekDays[0], 'd MMM', { locale: nl })} - ${format(weekDays[6], 'd MMM yyyy', { locale: nl })}`}
            {view === 'month' && format(currentDate, 'MMMM yyyy', { locale: nl })}
          </span>
          <button onClick={() => navigate(1)} className="p-1.5 rounded-lg hover:bg-[var(--color-surface-secondary)]">
            <ChevronRight className="w-5 h-5" />
          </button>
          <button onClick={() => setCurrentDate(new Date())} className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--color-surface-secondary)] hover:bg-[var(--color-surface-tertiary)] transition-colors">
            {t('calendar.today')}
          </button>
        </div>

        <div className="flex gap-1 bg-[var(--color-surface-secondary)] rounded-lg p-1">
          {(['day', 'week', 'month'] as ViewMode[]).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${view === v ? 'bg-[var(--color-surface)] shadow-sm' : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'}`}>
              {t(`calendar.${v}`)}
            </button>
          ))}
        </div>

        <Select
          value={clubFilter}
          onChange={(e) => setClubFilter(e.target.value)}
          options={[
            { value: 'all', label: t('calendar.filterByClub') },
            ...clubOptions,
          ]}
          className="sm:ml-auto"
        />
      </div>

      {/* Week View */}
      {view === 'week' && (
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-x-auto">
          <div className="min-w-[700px]">
            <div className="grid grid-cols-8 border-b border-[var(--color-border)]">
              <div className="p-3 text-xs font-medium text-[var(--color-text-tertiary)]"></div>
              {weekDays.map((day) => (
                <div key={day.toISOString()} className={`p-3 text-center border-l border-[var(--color-border)] ${isToday(day) ? 'bg-primary-50 dark:bg-primary-900/10' : ''}`}>
                  <p className="text-xs text-[var(--color-text-tertiary)]">{format(day, 'EEE', { locale: nl })}</p>
                  <p className={`text-lg font-semibold ${isToday(day) ? 'text-primary-600' : ''}`}>{format(day, 'd')}</p>
                </div>
              ))}
            </div>
            <div className="max-h-[500px] overflow-y-auto">
              {TIME_SLOTS.map((time) => (
                <div key={time} className="grid grid-cols-8 border-b border-[var(--color-border)] last:border-0">
                  <div className="p-2 text-xs text-[var(--color-text-tertiary)] text-right pr-3">{time}</div>
                  {weekDays.map((day) => {
                    const dateStr = format(day, 'yyyy-MM-dd')
                    const dayBookings = getBookingsForDate(dateStr).filter(
                      (b) => b.start_time.slice(0, 2) === time.slice(0, 2),
                    )
                    return (
                      <div key={day.toISOString()} className="border-l border-[var(--color-border)] p-1 min-h-[48px]">
                        {dayBookings.map((b) => (
                          <div key={b.id} onClick={() => openBookingDetail(b)} className={`${statusBg(b.status)} text-white rounded-md p-1.5 text-[10px] mb-1 cursor-pointer hover:opacity-90`}>
                            <div className="flex items-center justify-between gap-1">
                              <p className="font-medium truncate">
                                {b.lesson_type === 'group' ? `Groep (${b.participants?.length || 1}/${b.max_participants || 4})` : b.user?.full_name}
                              </p>
                              {b.lesson_type === 'group' && <Users className="w-3 h-3 shrink-0" />}
                            </div>
                            <p className="opacity-85 truncate">
                              {formatTime(b.start_time)}-{formatTime(b.end_time)}{b.court_name ? ` • ${b.court_name}` : ''}
                            </p>
                          </div>
                        ))}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Day View */}
      {view === 'day' && (
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden">
          {TIME_SLOTS.map((time) => {
            const dateStr = format(currentDate, 'yyyy-MM-dd')
            const slotBookings = getBookingsForDate(dateStr).filter(
              (b) => b.start_time.slice(0, 2) === time.slice(0, 2),
            )
            return (
              <div key={time} className="flex border-b border-[var(--color-border)] last:border-0">
                <div className="w-20 p-3 text-sm text-[var(--color-text-tertiary)] text-right border-r border-[var(--color-border)] flex-shrink-0">{time}</div>
                <div className="flex-1 p-2 min-h-[56px]">
                  {slotBookings.map((b) => (
                    <div key={b.id} onClick={() => openBookingDetail(b)} className={`${statusBg(b.status)} text-white rounded-lg p-3 mb-1 cursor-pointer hover:opacity-90`}>
                      <div className="flex items-center justify-between">
                        <p className="font-medium text-sm">
                          {b.lesson_type === 'group'
                            ? `Groepsles (${b.participants?.length || 1}/${b.max_participants || 4})`
                            : b.user?.full_name}
                        </p>
                        <Badge variant={b.status === 'confirmed' ? 'success' : b.status === 'pending' ? 'warning' : 'info'}>{b.status}</Badge>
                      </div>
                      <p className="text-xs opacity-85 mt-1">
                        {b.coach?.full_name} • {b.club?.name}{b.court_name ? ` (${b.court_name})` : ''} • {formatTime(b.start_time)}-{formatTime(b.end_time)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Month View */}
      {view === 'month' && (
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[var(--color-border)]">
            {['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo'].map((d) => (
              <div key={d} className="p-3 text-center text-xs font-medium text-[var(--color-text-tertiary)]">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthDays.map((day) => {
              const dateStr = format(day, 'yyyy-MM-dd')
              const count = getBookingsForDate(dateStr).length
              return (
                <div key={day.toISOString()} onClick={() => { if (isSameMonth(day, currentDate)) { setCurrentDate(day); setView('day') } }} className={`p-2 min-h-[80px] border-b border-r border-[var(--color-border)] ${!isSameMonth(day, currentDate) ? 'opacity-30' : 'cursor-pointer hover:bg-[var(--color-surface-secondary)]'} ${isToday(day) ? 'bg-primary-50 dark:bg-primary-900/10' : ''}`}>
                  <p className={`text-sm font-medium mb-1 ${isToday(day) ? 'text-primary-600' : ''}`}>{format(day, 'd')}</p>
                  {count > 0 && (
                    <div className="bg-primary-100 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400 rounded px-1.5 py-0.5 text-[10px] font-medium">
                      {count} {count === 1 ? t('calendar.booking') : t('calendar.bookings')}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Direct Court Rentals List */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <MapPin className="w-4 h-4 text-primary-600" /> {t('courtRental.upcomingTitle')}
          </h2>
        </div>
        {courtRentals.filter((r) => r.status === 'confirmed').length === 0 ? (
          <p className="text-sm text-[var(--color-text-tertiary)]">{t('courtRental.empty')}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {courtRentals
              .filter((r) => r.status === 'confirmed')
              .map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded-lg bg-[var(--color-surface-secondary)] border border-[var(--color-border)] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {r.club_name} — {r.court_name}
                    </p>
                    <p className="text-xs text-[var(--color-text-secondary)]">
                      {formatDate(r.date)} • {formatTime(r.start_time)}–{formatTime(r.end_time)} ({formatCurrency(r.price)})
                    </p>
                    {r.user_name && (
                      <p className="text-xs text-[var(--color-text-tertiary)] mt-0.5">{r.user_name}</p>
                    )}
                    {r.notes && (
                      <p className="text-xs text-[var(--color-text-secondary)] mt-1">{r.notes}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await cancelCourtRental.mutateAsync(r.id)
                      toast.success(t('courtRental.cancelledToast'))
                    }}
                    className="p-1.5 rounded-lg text-[var(--color-text-tertiary)] hover:text-red-500"
                    title={t('common.cancel')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Direct Court Rental Dialog */}
      <Dialog open={rentalOpen} onClose={() => setRentalOpen(false)} title={t('courtRental.modalTitle')} size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const cid = rentalClub || visibleClubs[0]?.id || ''
            const ctid = rentalCourt || rentalCourts.find((ct) => ct.status === 'active')?.id || ''
            if (!cid || !ctid) {
              toast.error('Selecteer een club en een baan')
              return
            }
            try {
              await createCourtRental.mutateAsync({
                club_id: cid,
                court_id: ctid,
                date: rentalDate,
                start_time: rentalTime,
                duration: parseInt(rentalDuration, 10) || 60,
                notes: rentalNotes.trim() || undefined,
              })
              setRentalOpen(false)
              toast.success(t('courtRental.bookedToast'))
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Select
            label={t('calendar.bookingForm.club')}
            value={activeRentalClubId}
            onChange={(e) => {
              setRentalClub(e.target.value)
              setRentalCourt('')
            }}
            options={clubOptions}
          />
          <Select
            label={t('courtRental.courtLabel')}
            value={rentalCourt || rentalCourts.find((ct) => ct.status === 'active')?.id || ''}
            onChange={(e) => setRentalCourt(e.target.value)}
            options={rentalCourts.map((ct) => ({
              value: ct.id,
              label: `${ct.name} (${ct.indoor ? 'Indoor' : 'Outdoor'} • ${ct.surface})${ct.status !== 'active' ? ' — Onderhoud' : ''}`,
            }))}
          />
          <Input
            label={t('calendar.bookingForm.date')}
            type="date"
            value={rentalDate}
            onChange={(e) => setRentalDate(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t('calendar.bookingForm.startTime')}
              type="time"
              value={rentalTime}
              onChange={(e) => setRentalTime(e.target.value)}
              required
            />
            <Select
              label={t('calendar.bookingForm.duration')}
              value={rentalDuration}
              onChange={(e) => setRentalDuration(e.target.value)}
              options={[
                { value: '60', label: '60 min' },
                { value: '90', label: '90 min' },
                { value: '120', label: '120 min' },
              ]}
            />
          </div>
          <div className="p-3 rounded-lg bg-[var(--color-surface-secondary)] flex items-center justify-between text-sm">
            <span className="text-[var(--color-text-secondary)]">{t('courtRental.estimatedPrice')}</span>
            <strong className="text-primary-600">{formatCurrency(estimatedRentalPrice)}</strong>
          </div>
          <Textarea
            label={t('calendar.bookingForm.notes')}
            placeholder={t('calendar.notesPlaceholder')}
            value={rentalNotes}
            onChange={(e) => setRentalNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRentalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={createCourtRental.isPending}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Booking Form Dialog */}
      <Dialog open={bookingOpen} onClose={() => setBookingOpen(false)} title={t('calendar.bookingForm.title')} size="lg">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const coachId = bookCoach || coaches[0]?.id || ''
            const clubId = bookClub || visibleClubs[0]?.id || ''
            if (!coachId || !clubId) {
              toast.error('Selecteer een coach en een club')
              return
            }
            const dur = parseInt(bookDuration, 10) || 60
            const endTime = computeEndTime(bookTime, dur)
            try {
              const res = await createBooking.mutateAsync({
                user_id: manager && bookPlayer ? bookPlayer : user!.id,
                coach_id: coachId,
                club_id: clubId,
                court_id: bookCourt || undefined,
                date: bookDate,
                start_time: bookTime,
                end_time: endTime,
                duration: dur,
                lesson_type: staff ? bookLessonType : 'private',
                max_participants: bookLessonType === 'group' ? parseInt(bookMaxParticipants, 10) || 4 : 1,
                participant_ids: bookLessonType === 'group' ? bookGroupPlayers : undefined,
                repeat_weeks: staff ? parseInt(bookRepeatWeeks, 10) || 1 : 1,
                drill_template_id: bookDrillId || undefined,
                notes: bookNotes,
              })
              setBookingOpen(false)
              setBookNotes('')
              setBookDrillId('')
              const createdCount = res.created_count || 1
              toast.success(
                createdCount > 1
                  ? `${createdCount} wekelijkse lessen ingepland vanaf ${bookDate}`
                  : `${t('calendar.lessonBooked')} ${bookDate} ${t('calendar.at')} ${bookTime}`,
              )
            } catch (err: any) {
              toast.error(err.message || 'Boeking kon niet worden aangemaakt')
            }
          }}
          className="space-y-4"
        >
          {staff && (
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Type les"
                value={bookLessonType}
                onChange={(e) => setBookLessonType(e.target.value as 'private' | 'group')}
                options={[
                  { value: 'private', label: 'Privéles' },
                  { value: 'group', label: 'Groepsles' },
                ]}
              />
              <Select
                label="Herhaal wekelijks"
                value={bookRepeatWeeks}
                onChange={(e) => setBookRepeatWeeks(e.target.value)}
                options={[
                  { value: '1', label: 'Eenmalig' },
                  { value: '4', label: '4 weken' },
                  { value: '8', label: '8 weken' },
                  { value: '10', label: '10 weken' },
                ]}
              />
            </div>
          )}

          {manager && bookLessonType === 'private' && trainees.length > 0 && (
            <Select
              label={t('calendar.player')}
              value={bookPlayer}
              onChange={(e) => setBookPlayer(e.target.value)}
              options={[
                { value: '', label: user?.full_name || t('common.selectPlayer') },
                ...trainees.map((p) => ({ value: p.id, label: p.full_name })),
              ]}
            />
          )}

          {staff && bookLessonType === 'group' && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Max. deelnemers"
                  type="number"
                  min="2"
                  max="12"
                  value={bookMaxParticipants}
                  onChange={(e) => setBookMaxParticipants(e.target.value)}
                />
              </div>
              <label className="block text-sm font-medium text-[var(--color-text-secondary)]">
                Deelnemers ({bookGroupPlayers.length} geselecteerd)
              </label>
              <div className="max-h-32 overflow-y-auto border border-[var(--color-border)] rounded-lg p-2 space-y-1">
                {trainees.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm py-0.5 cursor-pointer">
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={bookGroupPlayers.includes(p.id)}
                      onChange={(e) =>
                        setBookGroupPlayers((prev) =>
                          e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id),
                        )
                      }
                    />
                    {p.full_name}
                  </label>
                ))}
              </div>
            </div>
          )}

          <Input label={t('calendar.bookingForm.date')} type="date" value={bookDate} onChange={(e) => setBookDate(e.target.value)} required />
          <div className="grid grid-cols-2 gap-4">
            <Input label={t('calendar.bookingForm.startTime')} type="time" value={bookTime} onChange={(e) => setBookTime(e.target.value)} required />
            <Select label={t('calendar.bookingForm.duration')} value={bookDuration} onChange={(e) => setBookDuration(e.target.value)} options={[{ value: '60', label: '60 min' }, { value: '90', label: '90 min' }, { value: '120', label: '120 min' }]} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select label={t('calendar.bookingForm.coach')} value={bookCoach} onChange={(e) => setBookCoach(e.target.value)} options={[{ value: '', label: t('common.selectCoach') }, ...coachOptions]} />
            <Select
              label={t('calendar.bookingForm.club')}
              value={bookClub}
              onChange={(e) => { setBookClub(e.target.value); setBookCourt('') }}
              options={[{ value: '', label: t('common.selectClub') }, ...clubOptions]}
            />
          </div>
          {clubCourts.length > 0 && (
            <Select
              label="Baan (optioneel)"
              value={bookCourt}
              onChange={(e) => setBookCourt(e.target.value)}
              options={[
                { value: '', label: 'Automatisch toewijzen' },
                ...clubCourts.map((ct) => ({
                  value: ct.id,
                  label: `${ct.name} (${ct.indoor ? 'Indoor' : 'Outdoor'} • ${ct.surface})${ct.status === 'maintenance' ? ' — Onderhoud' : ''}`,
                })),
              ]}
            />
          )}
          {staff && drills.length > 0 && (
            <Select
              label={t('drills.attachDrill')}
              value={bookDrillId}
              onChange={(e) => setBookDrillId(e.target.value)}
              options={[
                { value: '', label: t('drills.noDrill') },
                ...drills.map((d) => ({
                  value: d.id,
                  label: `${d.title} (${d.duration_minutes} min • ${d.category})`,
                })),
              ]}
            />
          )}
          <Textarea label={t('calendar.bookingForm.notes')} value={bookNotes} onChange={(e) => setBookNotes(e.target.value)} placeholder={t('calendar.notesPlaceholder')} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setBookingOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={createBooking.isPending}>
              {createBooking.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />} {t('calendar.bookingForm.submit')}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Rain / Weather Bulk Cancel Dialog */}
      <Dialog open={weatherOpen} onClose={() => setWeatherOpen(false)} title="Weer / Regen Annulering" size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const targetClub = weatherClub || visibleClubs[0]?.id || ''
            if (!targetClub) return
            try {
              const res = await weatherCancel.mutateAsync({
                club_id: targetClub,
                date: weatherDate,
                outdoor_only: weatherOutdoorOnly,
                reason: weatherReason,
              })
              setWeatherOpen(false)
              toast.success(
                `${res.cancelled_count} lessen geannuleerd, ${res.restored_credits} lestegoed(en) teruggestort.`,
              )
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <p className="text-xs text-[var(--color-text-secondary)]">
            Annuleert alle getroffen buitenlessen op de gekozen datum en stort automatisch lescredits terug.
          </p>
          <Select label={t('calendar.bookingForm.club')} value={weatherClub} onChange={(e) => setWeatherClub(e.target.value)} options={clubOptions} />
          <Input label={t('common.date')} type="date" value={weatherDate} onChange={(e) => setWeatherDate(e.target.value)} required />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="rounded" checked={weatherOutdoorOnly} onChange={(e) => setWeatherOutdoorOnly(e.target.checked)} />
            Alleen buitenbanen (indoor banen blijven doorgaan)
          </label>
          <Input label="Reden" value={weatherReason} onChange={(e) => setWeatherReason(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setWeatherOpen(false)}>{t('common.cancel')}</Button>
            <Button variant="danger" type="submit" disabled={weatherCancel.isPending}>
              <CloudRain className="w-4 h-4" /> Annuleer lessen
            </Button>
          </div>
        </form>
      </Dialog>

      {/* AI Scheduler Dialog */}
      <Dialog open={schedulerOpen} onClose={() => { setSchedulerOpen(false); setAiResults(null) }} title={t('calendar.aiScheduler')} size="lg">
        <div className="space-y-4">
          <div className="p-4 rounded-lg bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800">
            <p className="text-sm text-primary-700 dark:text-primary-400 flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              {t('calendar.aiDescription')}
            </p>
          </div>

          {!aiResults && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <Select label={t('calendar.period')} value={aiPeriod} onChange={(e) => setAiPeriod(e.target.value)} options={[{ value: 'week', label: t('calendar.thisWeek') }, { value: 'month', label: t('calendar.thisMonth') }, { value: 'custom', label: t('calendar.custom') }]} />
                <Select label={t('calendar.bookingForm.club')} value={aiClub} onChange={(e) => setAiClub(e.target.value)} options={[{ value: 'all', label: t('calendar.allClubs') }, ...clubOptions]} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Select label={t('calendar.aiPreferredCoach')} value={aiCoach} onChange={(e) => setAiCoach(e.target.value)} options={[{ value: 'all', label: t('calendar.aiAnyCoach') }, ...coachOptions]} />
                <Select label={t('calendar.aiTimeSlot')} value={aiTimeSlot} onChange={(e) => setAiTimeSlot(e.target.value)} options={[{ value: 'any', label: t('calendar.aiAnyTime') }, { value: 'morning', label: t('calendar.aiMorning') }, { value: 'afternoon', label: t('calendar.aiAfternoon') }, { value: 'evening', label: t('calendar.aiEvening') }]} />
              </div>
              <div className="grid grid-cols-3 gap-4">
                <Select label={t('calendar.aiDuration')} value={aiDuration} onChange={(e) => setAiDuration(e.target.value)} options={[{ value: '60', label: '60 min' }, { value: '90', label: '90 min' }, { value: '120', label: '120 min' }]} />
                <Select label={t('calendar.aiMaxPerDay')} value={aiMaxPerDay} onChange={(e) => setAiMaxPerDay(e.target.value)} options={[{ value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4' }, { value: '5', label: '5' }]} />
                <Select label={t('calendar.aiFocus')} value={aiFocus} onChange={(e) => setAiFocus(e.target.value)} options={[{ value: 'balanced', label: t('calendar.aiFocusBalanced') }, { value: 'intensive', label: t('calendar.aiFocusIntensive') }, { value: 'spread', label: t('calendar.aiFocusSpread') }]} />
              </div>
              <Select
                label={t('calendar.aiSelectedPlayers')}
                value={aiPlayers}
                onChange={(e) => setAiPlayers(e.target.value)}
                options={[{ value: 'all', label: t('calendar.aiAllPlayers') }, ...trainees.map((p) => ({ value: p.id, label: p.full_name }))]}
              />
              <Textarea label={t('calendar.aiNotes')} value={aiNotes} onChange={(e) => setAiNotes(e.target.value)} placeholder={t('calendar.aiNotesPlaceholder')} rows={2} />
            </>
          )}

          {aiResults && (
            <div className="space-y-2">
              <h4 className="text-sm font-semibold flex items-center gap-2 text-primary-600"><CheckCircle className="w-4 h-4" /> {t('calendar.aiPlanningResult')} ({aiResults.length})</h4>
              {aiResults.length === 0 ? (
                <p className="text-sm text-[var(--color-text-tertiary)]">Geen conflictvrije tijdsloten gevonden binnen deze selectie.</p>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1.5">
                  {aiResults.map((r, i) => (
                    <div key={i} className="p-2.5 rounded-lg bg-[var(--color-surface-secondary)] text-sm space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{r.player}</span>
                        <span>{r.date} • {r.time} - {r.endTime}</span>
                        <span className="text-[var(--color-text-secondary)]">{r.coach}</span>
                        <span className="text-xs text-[var(--color-text-tertiary)]">{r.club}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[var(--color-text-tertiary)]">
                        {r.courtName && <Badge variant="info">{r.courtName}</Badge>}
                        <span>{r.reason}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setSchedulerOpen(false); setAiResults(null) }}>{t('common.cancel')}</Button>
            {aiResults ? (
              <>
                <Button variant="outline" onClick={() => setAiResults(null)}><Sparkles className="w-4 h-4" /> {t('calendar.generateSchedule')}</Button>
                <Button
                  disabled={createBooking.isPending || aiResults.length === 0}
                  onClick={async () => {
                    const dur = parseInt(aiDuration, 10) || 60
                    let createdCount = 0
                    let skippedCount = 0
                    for (const r of aiResults) {
                      try {
                        await createBooking.mutateAsync({
                          user_id: r.playerId,
                          coach_id: r.coachId,
                          club_id: r.clubId,
                          court_id: r.courtId || undefined,
                          date: r.isoDate,
                          start_time: r.time,
                          end_time: r.endTime || computeEndTime(r.time, dur),
                          duration: r.duration || dur,
                          status: 'confirmed',
                          notes: aiNotes || t('calendar.aiScheduledNote'),
                        })
                        createdCount++
                      } catch {
                        skippedCount++
                      }
                    }
                    setSchedulerOpen(false)
                    setAiResults(null)
                    if (createdCount > 0) {
                      toast.success(`${createdCount} ${t('calendar.lessonsScheduled')}${skippedCount ? ` (${skippedCount} overgeslagen wegens conflict)` : ''}`)
                    } else {
                      toast.warning('Alle gegenereerde tijdsloten waren al bezet.')
                    }
                  }}
                >
                  <CheckCircle className="w-4 h-4" /> {t('calendar.confirmSchedule')}
                </Button>
              </>
            ) : (
              <Button
                disabled={generateSchedule.isPending || trainees.length === 0 || coaches.length === 0 || visibleClubs.length === 0}
                onClick={async () => {
                  try {
                    const res = await generateSchedule.mutateAsync({
                      period: aiPeriod,
                      club_id: aiClub,
                      coach_id: aiCoach,
                      player_id: aiPlayers,
                      time_slot: aiTimeSlot,
                      duration: parseInt(aiDuration, 10) || 60,
                      max_per_day: parseInt(aiMaxPerDay, 10) || 3,
                      focus: aiFocus,
                    })
                    setAiResults(res.proposals)
                  } catch (err: any) {
                    toast.error(err.message)
                  }
                }}
              >
                {generateSchedule.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {generateSchedule.isPending ? t('calendar.aiAnalyzing') : t('calendar.generateSchedule')}
              </Button>
            )}
          </div>
        </div>
      </Dialog>

      {/* Booking Detail Dialog */}
      <Dialog open={!!selectedBooking} onClose={() => { setSelectedBooking(null); setEditMode(false); setConfirmCancel(false) }} title={editMode ? t('calendar.editBooking') : t('calendar.bookingDetails')}>
        {selectedBooking && !editMode && !confirmCancel && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge variant={selectedBooking.lesson_type === 'group' ? 'info' : 'default'}>
                {selectedBooking.lesson_type === 'group'
                  ? `Groepsles (${selectedBooking.participants?.length || 1}/${selectedBooking.max_participants || 4})`
                  : 'Privéles'}
              </Badge>
              {selectedBooking.court_name && (
                <Badge variant="default">
                  {selectedBooking.court_name} ({selectedBooking.court_indoor ? 'Indoor' : 'Outdoor'})
                </Badge>
              )}
              {selectedBooking.attendance && (
                <Badge variant={selectedBooking.attendance === 'present' ? 'success' : 'warning'}>
                  {ATTENDANCE_LABELS[selectedBooking.attendance] || selectedBooking.attendance}
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('calendar.player')}</p><p className="text-sm font-medium">{selectedBooking.user?.full_name}</p></div>
              <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('calendar.bookingForm.coach')}</p><p className="text-sm font-medium">{selectedBooking.coach?.full_name}</p></div>
              <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('common.date')}</p><p className="text-sm font-medium">{selectedBooking.date}</p></div>
              <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('common.time')}</p><p className="text-sm font-medium">{formatTime(selectedBooking.start_time)} - {formatTime(selectedBooking.end_time)}</p></div>
              <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('calendar.bookingForm.club')}</p><p className="text-sm font-medium">{selectedBooking.club?.name}</p></div>
              <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('common.status')}</p><Badge variant={selectedBooking.status === 'confirmed' ? 'success' : selectedBooking.status === 'pending' ? 'warning' : selectedBooking.status === 'cancelled' ? 'danger' : 'info'}>{selectedBooking.status}</Badge></div>
            </div>

            {selectedBooking.participants && selectedBooking.participants.length > 0 && (
              <div>
                <p className="text-xs text-[var(--color-text-tertiary)] mb-1">Deelnemers</p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedBooking.participants.map((p) => (
                    <Badge key={p.user_id} variant="default">{p.full_name}</Badge>
                  ))}
                </div>
              </div>
            )}

            {selectedBooking.drill_title && (
              <div className="p-3 rounded-lg bg-[var(--color-surface-secondary)] border border-[var(--color-border)]">
                <p className="text-xs font-semibold text-primary-600 flex items-center gap-1.5 mb-1">
                  <Dumbbell className="w-3.5 h-3.5" /> {t('drills.attachedPlan')}: {selectedBooking.drill_title}
                </p>
                {selectedBooking.drill_description && (
                  <p className="text-sm text-[var(--color-text-secondary)]">{selectedBooking.drill_description}</p>
                )}
              </div>
            )}

            {selectedBooking.notes && (
              <div><p className="text-xs text-[var(--color-text-tertiary)]">{t('calendar.notes')}</p><p className="text-sm">{selectedBooking.notes}</p></div>
            )}

            {selectedBooking.coach_notes && !canCoachFeedback && (
              <div className="p-3 rounded-lg bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800">
                <p className="text-xs font-semibold text-primary-700 dark:text-primary-400 flex items-center gap-1 mb-1">
                  <MessageSquare className="w-3.5 h-3.5" /> Coach feedback
                </p>
                <p className="text-sm">{selectedBooking.coach_notes}</p>
              </div>
            )}

            {canCoachFeedback && (
              <div className="border-t border-[var(--color-border)] pt-4 space-y-3">
                <Select
                  label="Aanwezigheid"
                  value={detailAttendance}
                  onChange={(e) => setDetailAttendance(e.target.value)}
                  options={[
                    { value: '', label: 'Selecteer aanwezigheid...' },
                    { value: 'present', label: 'Aanwezig' },
                    { value: 'late', label: 'Te laat' },
                    { value: 'no_show', label: 'No-show' },
                  ]}
                />
                <Textarea
                  label="Coach feedback / Lesnotitie"
                  value={detailCoachNotes}
                  onChange={(e) => setDetailCoachNotes(e.target.value)}
                  placeholder="Schrijf feedback voor de speler..."
                  rows={2}
                />
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      try {
                        const updated = await updateBooking.mutateAsync({
                          id: selectedBooking.id,
                          data: {
                            attendance: detailAttendance || undefined,
                            coach_notes: detailCoachNotes,
                          },
                        })
                        setSelectedBooking(updated)
                        toast.success('Lesfeedback & aanwezigheid opgeslagen')
                      } catch (err: any) {
                        toast.error(err.message)
                      }
                    }}
                  >
                    Feedback opslaan
                  </Button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              {canJoinGroup && (
                <Button
                  size="sm"
                  onClick={async () => {
                    try {
                      const updated = await joinGroupBooking.mutateAsync(selectedBooking.id)
                      setSelectedBooking(updated)
                      toast.success('Je neemt nu deel aan deze groepsles!')
                    } catch (err: any) {
                      toast.error(err.message)
                    }
                  }}
                >
                  <UserPlus className="w-4 h-4" /> Deelnemen aan groepsles
                </Button>
              )}
              {canConfirmSelected && (
                <Button
                  size="sm"
                  onClick={async () => {
                    try {
                      await updateBooking.mutateAsync({ id: selectedBooking.id, data: { status: 'confirmed' } })
                      setSelectedBooking(null)
                      toast.success(t('calendar.bookingConfirmed'))
                    } catch (err: any) {
                      toast.error(err.message)
                    }
                  }}
                >
                  <CheckCircle className="w-4 h-4" /> {t('common.confirm')}
                </Button>
              )}
              {canCompleteSelected && staff && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await updateBooking.mutateAsync({ id: selectedBooking.id, data: { status: 'completed', attendance: detailAttendance || 'present' } })
                      setSelectedBooking(null)
                      toast.success(t('dashboard.completed'))
                    } catch (err: any) {
                      toast.error(err.message)
                    }
                  }}
                >
                  <CheckCircle className="w-4 h-4" /> {t('dashboard.completed')}
                </Button>
              )}
              {canModifySelected && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => openEdit(selectedBooking)}><Pencil className="w-4 h-4" /> {t('calendar.editBooking')}</Button>
                  <Button variant="danger" size="sm" onClick={() => setConfirmCancel(true)}><X className="w-4 h-4" /> {t('calendar.cancelBooking')}</Button>
                </>
              )}
              <Button variant="outline" size="sm" onClick={() => setSelectedBooking(null)}>{t('common.close')}</Button>
            </div>
          </div>
        )}
        {selectedBooking && confirmCancel && !editMode && (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800">
              <p className="text-sm text-red-700 dark:text-red-400">{t('calendar.cancelConfirm')}</p>
              <p className="text-xs text-red-600/80 dark:text-red-400/80 mt-1">{selectedBooking.user?.full_name} — {selectedBooking.date} {formatTime(selectedBooking.start_time)}</p>
              {user?.role === 'trainee' && (
                <p className="text-xs text-red-600/80 dark:text-red-400/80 mt-2">
                  Let op: bij annulering minder dan 24 uur voor aanvang vervalt het lestegoed.
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmCancel(false)}>{t('common.back')}</Button>
              <Button
                variant="danger"
                size="sm"
                onClick={async () => {
                  try {
                    const res = await updateBooking.mutateAsync({ id: selectedBooking.id, data: { status: 'cancelled' } })
                    setConfirmCancel(false)
                    setSelectedBooking(null)
                    toast.success(
                      res.credit_restored
                        ? `${t('calendar.bookingCancelled')} (lestegoed teruggestort)`
                        : t('calendar.bookingCancelled'),
                    )
                  } catch (err: any) {
                    toast.error(err.message)
                  }
                }}
              >
                {t('calendar.confirmCancelBooking')}
              </Button>
            </div>
          </div>
        )}
        {selectedBooking && editMode && (
          <form onSubmit={(e) => { e.preventDefault(); saveEdit() }} className="space-y-4">
            <Input label={t('calendar.bookingForm.date')} type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} required />
            <div className="grid grid-cols-2 gap-4">
              <Input label={t('calendar.bookingForm.startTime')} type="time" value={editTime} onChange={(e) => setEditTime(e.target.value)} required />
              <Select label={t('calendar.bookingForm.duration')} value={editDuration} onChange={(e) => setEditDuration(e.target.value)} options={[{ value: '60', label: '60 min' }, { value: '90', label: '90 min' }, { value: '120', label: '120 min' }]} />
            </div>
            <Select label={t('calendar.bookingForm.coach')} value={editCoach} onChange={(e) => setEditCoach(e.target.value)} options={coachOptions} />
            <Select label={t('calendar.bookingForm.club')} value={editClub} onChange={(e) => setEditClub(e.target.value)} options={clubOptions} />
            <Textarea label={t('calendar.bookingForm.notes')} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} placeholder={t('calendar.notesPlaceholder')} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" type="button" onClick={() => setEditMode(false)}>{t('common.cancel')}</Button>
              <Button type="submit" disabled={updateBooking.isPending}><CheckCircle className="w-4 h-4" /> {t('calendar.saveChanges')}</Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  )
}
