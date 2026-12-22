import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { isStaff, isManager, formatCurrency, formatTime } from '../lib/utils'
import { StatsCard } from '../components/StatsCard'
import { VIPBadge } from '../components/VIPBadge'
import { RatingProgressionCard } from '../components/RatingProgressionCard'
import { PlayerGoalsCard } from '../components/PlayerGoalsCard'
import { SkillRadarCard } from '../components/SkillRadarCard'
import { VideoFeedbackCard } from '../components/VideoFeedbackCard'
import { PlayerAchievementsCard } from '../components/PlayerAchievementsCard'
import { Badge, Button, Dialog, Input, Select, Textarea } from '../components/ui'
import {
  CalendarDays, CheckCircle, Clock, Users, BarChart3,
  Calendar, CreditCard, GraduationCap, Package, ArrowRight,
  ShoppingCart, BookOpen, Star, Megaphone, Plus, Trash2, Copy, Rocket,
} from 'lucide-react'
import { format } from 'date-fns'
import {
  useAnnouncementMutations,
  useAnnouncements,
  useBookings,
  useClubs,
  useFamily,
  usePackages,
  usePlayerRatings,
  useUserPackages,
  useUsers,
} from '../hooks/useApiData'

export default function DashboardPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { data: bookings = [] } = useBookings()
  const { data: userPackages = [] } = useUserPackages()
  const { data: allPackages = [] } = usePackages()
  const { data: clubs = [] } = useClubs()
  const { data: users = [] } = useUsers()
  const { data: announcements = [] } = useAnnouncements()
  const { createAnnouncement, deleteAnnouncement } = useAnnouncementMutations()
  const { data: myRatingHistory = [] } = usePlayerRatings(
    user && !isStaff(user.role) ? user.id : undefined,
  )
  const { data: familyData } = useFamily(Boolean(user && !isStaff(user.role)))

  const [annOpen, setAnnOpen] = useState(false)
  const [annTitle, setAnnTitle] = useState('')
  const [annBody, setAnnBody] = useState('')
  const [annPriority, setAnnPriority] = useState<'info' | 'warning' | 'urgent'>('info')
  const [annClubId, setAnnClubId] = useState('')
  const [annBroadcast, setAnnBroadcast] = useState(false)

  if (!user) return null

  const staff = isStaff(user.role)
  const manager = isManager(user.role)

  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const myBookings = staff ? bookings : bookings.filter((b) => b.user_id === user.id)
  const myActivePackages = userPackages.filter((up) => up.user_id === user.id && up.active)

  const todayBookings = bookings.filter((b) => b.date === todayStr)
  const displaySchedule = todayBookings.length > 0 ? todayBookings : bookings.slice(0, 6)

  const confirmedCount = bookings.filter((b) => b.status === 'confirmed').length
  const pendingCount = bookings.filter((b) => b.status === 'pending').length
  const completedCount = bookings.filter((b) => b.status === 'completed').length
  const nonCancelled = bookings.filter((b) => b.status !== 'cancelled')
  const completionRate =
    nonCancelled.length > 0 ? Math.round((completedCount / nonCancelled.length) * 100) : 0

  const upcomingMyBookings = myBookings.filter(
    (b) => b.status !== 'completed' && b.status !== 'cancelled',
  )

  return (
    <div className="space-y-6">
      {/* Hero Section */}
      <div className="relative overflow-hidden bg-gradient-to-br from-primary-600 via-primary-700 to-primary-900 rounded-2xl p-6 lg:p-8 text-white shadow-sm">
        <svg viewBox="0 0 320 180" className="pointer-events-none absolute right-0 top-0 h-full w-auto text-white/[0.08]" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="20" y="10" width="280" height="160" rx="4" />
          <line x1="160" y1="10" x2="160" y2="170" />
          <line x1="65" y1="10" x2="65" y2="170" />
          <line x1="255" y1="10" x2="255" y2="170" />
          <line x1="65" y1="90" x2="255" y2="90" />
        </svg>
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-bold mb-1.5">
              {t('dashboard.welcome')}, {user.full_name.split(' ')[0]}!
            </h1>
            <p className="text-primary-100 text-sm lg:text-base">{t('dashboard.heroSubtitle')}</p>
            <div className="flex flex-wrap items-center gap-2.5 mt-4">
              <VIPBadge tier={user.vip_tier} size="md" />
              {staff && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-sm border border-white/15 text-xs font-semibold">
                  <Star className="w-3.5 h-3.5" />
                  {user.role === 'coach' ? 'Coach' : user.role === 'manager' ? 'Manager' : 'Owner'}
                </span>
              )}
            </div>
          </div>
          <Button
            variant="secondary"
            onClick={() => navigate('/calendar')}
            className="bg-white text-primary-700 hover:bg-primary-50 border-0 shadow-sm shrink-0 self-start sm:self-center"
          >
            <Calendar className="w-4 h-4" /> {t('onboardingSetup.bookLessonBtn')}
          </Button>
        </div>
      </div>

      {/* Quick-Start Onboarding Guide (Shown for Managers/Owners until initial setup completes) */}
      {manager && (clubs.length === 0 || allPackages.length === 0 || bookings.length === 0) && (
        <div className="bg-[var(--color-surface)] rounded-2xl border border-primary-200 dark:border-primary-800/60 p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-50 dark:bg-primary-500/15 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0">
                <Rocket className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold">{t('onboardingSetup.title')}</h2>
                <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">{t('onboardingSetup.subtitle')}</p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const url = `${window.location.origin}/proefles`
                navigator.clipboard?.writeText(url)
                toast.success(`${t('onboardingSetup.copiedToast')} (${url})`)
              }}
            >
              <Copy className="w-3.5 h-3.5" /> {t('onboardingSetup.copyTrialLink')}
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { title: t('onboardingSetup.step1Title'), desc: t('onboardingSetup.step1Desc'), done: clubs.length > 0, to: '/clubs' },
              { title: t('onboardingSetup.step2Title'), desc: t('onboardingSetup.step2Desc'), done: users.length > 1, to: '/users' },
              { title: t('onboardingSetup.step3Title'), desc: t('onboardingSetup.step3Desc'), done: allPackages.length > 0, to: '/courses' },
              { title: t('onboardingSetup.step4Title'), desc: t('onboardingSetup.step4Desc'), done: bookings.length > 0, to: '/calendar' },
            ].map((s) => (
              <button
                key={s.to}
                type="button"
                onClick={() => navigate(s.to)}
                className={`text-left p-4 rounded-xl border transition-all hover:shadow-sm ${
                  s.done
                    ? 'border-primary-200 dark:border-primary-800/50 bg-primary-50/50 dark:bg-primary-900/10'
                    : 'border-[var(--color-border)] bg-[var(--color-surface-secondary)] hover:border-primary-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-bold">{s.title}</span>
                  {s.done ? (
                    <CheckCircle className="w-4 h-4 text-primary-600 shrink-0" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--color-text-tertiary)] shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">{s.desc}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Announcements Banner */}
      {(announcements.length > 0 || manager) && (
        <div className="space-y-2.5">
          {manager && (
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--color-text-secondary)] flex items-center gap-1.5">
                <Megaphone className="w-4 h-4 text-primary-600" /> {t('announcements.title')}
              </h2>
              <Button size="sm" variant="outline" onClick={() => setAnnOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> {t('announcements.newAnnouncement')}
              </Button>
            </div>
          )}
          {announcements.map((a) => {
            const style =
              a.priority === 'urgent'
                ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
                : a.priority === 'warning'
                  ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  : 'bg-primary-50/70 dark:bg-primary-900/20 border-primary-200 dark:border-primary-800 text-[var(--color-text-primary)]'
            return (
              <div key={a.id} className={`rounded-xl border px-4 py-3 flex items-start justify-between gap-3 ${style}`}>
                <div className="flex items-start gap-2.5 min-w-0">
                  <Megaphone className="w-4 h-4 mt-0.5 shrink-0 opacity-80" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm">{a.title}</span>
                      {a.club_name && <Badge variant="default">{a.club_name}</Badge>}
                    </div>
                    <p className="text-xs opacity-85 mt-0.5">{a.body}</p>
                  </div>
                </div>
                {manager && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteAnnouncement.mutateAsync(a.id)
                      toast.success(t('announcements.deletedToast'))
                    }}
                    className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                    title={t('common.delete')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Trainee Dashboard */}
      {!staff && (
        <>
          {/* Onboarding Steps */}
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
            <h2 className="text-lg font-semibold mb-4">{t('dashboard.onboarding.title')}</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { step: 1, label: t('dashboard.onboarding.step1'), icon: ShoppingCart, done: myActivePackages.length > 0 },
                { step: 2, label: t('dashboard.onboarding.step2'), icon: Calendar, done: myBookings.length > 0 },
                { step: 3, label: t('dashboard.onboarding.step3'), icon: GraduationCap, done: myBookings.some((b) => b.status === 'completed') },
              ].map((s) => (
                <div key={s.step} className={`flex items-center gap-3 p-4 rounded-xl border ${s.done ? 'border-primary-200 bg-primary-50 dark:border-primary-800 dark:bg-primary-900/10' : 'border-[var(--color-border)]'}`}>
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${s.done ? 'bg-primary-500 text-white' : 'bg-[var(--color-surface-tertiary)]'}`}>
                    {s.done ? <CheckCircle className="w-5 h-5" /> : <s.icon className="w-5 h-5" />}
                  </div>
                  <div>
                    <p className="text-xs text-[var(--color-text-tertiary)]">{t('common.step')} {s.step}</p>
                    <p className="text-sm font-medium">{s.label}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Lesson Credits */}
          {myActivePackages.map((up) => (
            <div key={up.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold">{t('dashboard.lessonsCredit')}</h3>
                <Badge variant="success">{up.package?.name}</Badge>
              </div>
              <div className="flex items-end gap-2 mb-3">
                <span className="text-3xl font-bold text-primary-600">{up.lessons_remaining}</span>
                <span className="text-sm text-[var(--color-text-secondary)] mb-1">/ {up.lessons_total} {t('dashboard.lessonsRemaining')}</span>
              </div>
                <div className="w-full bg-[var(--color-surface-tertiary)] rounded-full h-3">
                <div
                  className="bg-primary-500 h-3 rounded-full transition-all"
                  style={{ width: `${up.lessons_total > 0 ? (up.lessons_remaining / up.lessons_total) * 100 : 0}%` }}
                />
              </div>
            </div>
          ))}

          {/* Player Self-View Rating Progression & Development Goals */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <RatingProgressionCard
              title={t('ratingCard.myTitle')}
              knltbRating={user.knltb_rating}
              cicRating={user.cic_rating}
              history={myRatingHistory}
            />
            <PlayerGoalsCard playerId={user.id} title={t('goals.myTitle')} />
          </div>

          <SkillRadarCard playerId={user.id} title={t('skills.myTitle')} />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <PlayerAchievementsCard playerId={user.id} title={t('achievements.myTitle')} />
            <VideoFeedbackCard playerId={user.id} title={t('videos.myTitle')} />
          </div>

          {/* Linked Family / Youth Members */}
          {familyData && familyData.children.length > 0 && (
            <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <Users className="w-5 h-5 text-primary-600" />
                    {t('family.title')}
                  </h2>
                  <p className="text-sm text-[var(--color-text-secondary)]">{t('family.subtitle')}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {familyData.children.map((child) => (
                  <div key={child.id} className="p-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-secondary)] flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-sm">{child.full_name}</p>
                      <p className="text-xs text-[var(--color-text-tertiary)]">{child.email}</p>
                      <div className="flex items-center gap-3 mt-1.5 text-xs text-[var(--color-text-secondary)]">
                        {child.knltb_rating && <span>KNLTB: {child.knltb_rating}</span>}
                        {child.cic_rating && <span>CIC: {child.cic_rating}</span>}
                      </div>
                    </div>
                    <Badge variant="info">{t('family.childRole')}</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Available Packages */}
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
            <h2 className="text-lg font-semibold mb-4">{t('dashboard.availablePackages')}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {allPackages.filter((p) => p.active).slice(0, 3).map((pkg) => (
                <div key={pkg.id} className="border border-[var(--color-border)] rounded-xl p-5 hover:shadow-md transition-shadow">
                  <h3 className="font-semibold mb-2">{pkg.name}</h3>
                  <p className="text-2xl font-bold text-primary-600 mb-3">{formatCurrency(pkg.price)}</p>
                  <div className="space-y-1.5 text-sm text-[var(--color-text-secondary)] mb-4">
                    {pkg.weeks ? (
                      <p className="flex items-center gap-2"><BookOpen className="w-4 h-4" />{pkg.weeks} weken</p>
                    ) : pkg.lessons > 0 ? (
                      <p className="flex items-center gap-2"><BookOpen className="w-4 h-4" />{pkg.lessons} lessen</p>
                    ) : null}
                    {pkg.lesson_duration > 0 && (
                      <p className="flex items-center gap-2"><Clock className="w-4 h-4" />{String(Math.round((pkg.lesson_duration / 60) * 100) / 100).replace('.', ',')} uur per les</p>
                    )}
                  </div>
                  <Button size="sm" className="w-full" onClick={() => navigate('/courses')}>
                    {t('dashboard.buyNow')} <ArrowRight className="w-4 h-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          {/* Upcoming Lessons */}
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
            <h2 className="text-lg font-semibold mb-4">{t('dashboard.upcomingLessons')}</h2>
            {upcomingMyBookings.length === 0 ? (
              <p className="text-sm text-[var(--color-text-tertiary)]">{t('dashboard.noUpcomingLessons')}</p>
            ) : (
              <div className="space-y-3">
                {upcomingMyBookings.map((b) => (
                  <div key={b.id} className="flex items-center justify-between p-4 rounded-xl bg-[var(--color-surface-secondary)]">
                    <div className="flex items-center gap-4">
                      <div className="text-center">
                        <p className="text-xs text-[var(--color-text-tertiary)]">{new Date(b.date).toLocaleDateString('nl-NL', { weekday: 'short' })}</p>
                        <p className="text-lg font-bold">{new Date(b.date).getDate()}</p>
                      </div>
                      <div>
                        <p className="font-medium text-sm">{formatTime(b.start_time)} - {formatTime(b.end_time)}</p>
                        <p className="text-xs text-[var(--color-text-secondary)]">{b.coach?.full_name} • {b.club?.name}</p>
                      </div>
                    </div>
                    <Badge variant={b.status === 'confirmed' ? 'success' : 'warning'}>
                      {b.status === 'confirmed' ? t('dashboard.confirmed') : t('dashboard.pending')}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Staff Dashboard */}
      {staff && (
        <>
          {/* Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatsCard title={t('dashboard.sessionsToday')} value={todayBookings.length} icon={<CalendarDays className="w-5 h-5" />} />
            <StatsCard title={t('dashboard.confirmed')} value={confirmedCount} icon={<CheckCircle className="w-5 h-5" />} variant="success" />
            <StatsCard title={t('dashboard.pending')} value={pendingCount} icon={<Clock className="w-5 h-5" />} variant="warning" />
            <StatsCard title={t('dashboard.completed')} value={completedCount} icon={<Package className="w-5 h-5" />} variant="info" />
          </div>

          {/* Schedule */}
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
            <h2 className="text-lg font-semibold mb-4">{t('dashboard.todaySchedule')}</h2>
            {displaySchedule.length === 0 ? (
              <p className="text-sm text-[var(--color-text-tertiary)]">{t('dashboard.noUpcomingLessons')}</p>
            ) : (
              <div className="space-y-3">
                {displaySchedule.map((b) => (
                  <div key={b.id} onClick={() => navigate('/calendar')} className="flex items-center justify-between p-4 rounded-xl bg-[var(--color-surface-secondary)] hover:shadow-sm transition-shadow cursor-pointer">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-lg bg-primary-100 dark:bg-primary-900/20 flex items-center justify-center text-primary-600 font-semibold text-sm">
                        {formatTime(b.start_time)}
                      </div>
                      <div>
                        <p className="font-medium text-sm">{b.user?.full_name}</p>
                        <p className="text-xs text-[var(--color-text-secondary)]">
                          {b.date} • {formatTime(b.start_time)} - {formatTime(b.end_time)} • {b.club?.name}
                        </p>
                        {b.notes && <p className="text-xs text-[var(--color-text-tertiary)] mt-0.5">{b.notes}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-[var(--color-text-tertiary)]">{b.coach?.full_name}</span>
                      <Badge variant={b.status === 'confirmed' ? 'success' : b.status === 'pending' ? 'warning' : b.status === 'completed' ? 'info' : 'danger'}>
                        {b.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Actions */}
          {manager && (
            <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
              <h2 className="text-lg font-semibold mb-4">{t('dashboard.quickActions')}</h2>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                {[
                  { label: t('dashboard.openCalendar'), icon: Calendar, path: '/calendar', color: 'text-blue-600' },
                  { label: t('dashboard.viewEarnings'), icon: CreditCard, path: '/billing', color: 'text-primary-600' },
                  { label: t('dashboard.managePlayers'), icon: Users, path: '/players', color: 'text-purple-600' },
                  { label: t('dashboard.manageCoaches'), icon: GraduationCap, path: '/coaches', color: 'text-orange-600' },
                  { label: t('dashboard.viewReports'), icon: BarChart3, path: '/reports', color: 'text-pink-600' },
                ].map((action) => (
                  <button
                    key={action.path}
                    onClick={() => navigate(action.path)}
                    className="flex flex-col items-center gap-2 p-4 rounded-xl border border-[var(--color-border)] hover:shadow-md transition-all hover:-translate-y-0.5"
                  >
                    <action.icon className={`w-6 h-6 ${action.color}`} />
                    <span className="text-xs font-medium text-center">{action.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Performance Overview */}
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
            <h2 className="text-lg font-semibold mb-4">{t('dashboard.performance')}</h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[{
                  label: t('dashboard.lessonsThisWeek'),
                  value: bookings.length,
                  color: 'text-blue-600', bg: 'bg-blue-50 dark:bg-blue-900/20',
                }, {
                  label: t('dashboard.completed'),
                  value: `${completionRate}%`,
                  color: 'text-primary-600', bg: 'bg-primary-50 dark:bg-primary-900/20',
                }, {
                  label: t('dashboard.cancellations'),
                  value: bookings.filter((b) => b.status === 'cancelled').length,
                  color: 'text-red-600', bg: 'bg-red-50 dark:bg-red-900/20',
                }, {
                  label: t('dashboard.revenueThisMonth'),
                  value: formatCurrency(nonCancelled.reduce((acc, b) => acc + (b.club?.hourly_rate ?? 25) * (b.duration / 60), 0)),
                  color: 'text-purple-600', bg: 'bg-purple-50 dark:bg-purple-900/20',
                },
              ].map((stat) => (
                <div key={stat.label} className={`p-4 rounded-xl ${stat.bg}`}>
                  <p className="text-xs text-[var(--color-text-secondary)] mb-1">{stat.label}</p>
                  <p className={`text-xl font-bold ${stat.color}`}>{stat.value}</p>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Manager Announcement Composer */}
      <Dialog open={annOpen} onClose={() => setAnnOpen(false)} title={t('announcements.newAnnouncement')} size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await createAnnouncement.mutateAsync({
                title: annTitle.trim(),
                body: annBody.trim(),
                priority: annPriority,
                club_id: annClubId || undefined,
                broadcast: annBroadcast,
              })
              setAnnOpen(false)
              setAnnTitle('')
              setAnnBody('')
              setAnnPriority('info')
              setAnnClubId('')
              setAnnBroadcast(false)
              toast.success(t('announcements.savedToast'))
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Input label={t('announcements.titleLabel')} value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} required />
          <Textarea label={t('announcements.bodyLabel')} value={annBody} onChange={(e) => setAnnBody(e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label={t('announcements.priorityLabel')}
              value={annPriority}
              onChange={(e) => setAnnPriority(e.target.value as 'info' | 'warning' | 'urgent')}
              options={[
                { value: 'info', label: t('announcements.priorityInfo') },
                { value: 'warning', label: t('announcements.priorityWarning') },
                { value: 'urgent', label: t('announcements.priorityUrgent') },
              ]}
            />
            <Select
              label={t('ladder.club')}
              value={annClubId}
              onChange={(e) => setAnnClubId(e.target.value)}
              options={[
                { value: '', label: t('announcements.allClubs') },
                ...clubs.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
            <input type="checkbox" checked={annBroadcast} onChange={(e) => setAnnBroadcast(e.target.checked)} className="rounded" />
            {t('announcements.broadcastLabel')}
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAnnOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={createAnnouncement.isPending}>{t('common.save')}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
