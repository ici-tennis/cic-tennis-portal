import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { useToast } from '../contexts/ToastContext'
import { Button, Input, Select, Badge } from '../components/ui'
import { VIPBadge } from '../components/VIPBadge'
import { DaySelector } from '../components/DaySelector'
import { getInitials, isManager, formatDateTime } from '../lib/utils'
import { apiDownload } from '../services/api'
import {
  useAdminBillingSettings,
  useAdminBillingProfiles,
  useUpdateBillingProfile,
  useAdminSystem,
  useRunBackup,
  useRunReminders,
  useSettingsMutation,
  useUpdateBillingSettings,
  useUsers,
  useUserSettings,
} from '../hooks/useApiData'
import type { BillingProfileAdmin } from '../hooks/useApiData'
import { User, Lock, Bell, Settings as SettingsIcon, Moon, Sun, Save, Camera, Eye, EyeOff, Clock, Server, Database, Download, Mail, CreditCard, ShieldCheck, Copy, Trash2 } from 'lucide-react'

type Tab = 'profile' | 'security' | 'notifications' | 'preferences' | 'billing' | 'system'

function parseJsonSetting<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export default function SettingsPage() {
  const { t } = useTranslation()
  const { user, updateUser, changePassword } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const toast = useToast()

  const { data: settings = {} } = useUserSettings()
  const { data: allUsers = [] } = useUsers()
  const saveSettings = useSettingsMutation()

  const coaches = allUsers.filter((u) => u.role === 'coach')

  const [tab, setTab] = useState<Tab>('profile')
  const isMgr = user ? isManager(user.role) : false
  const { data: adminSystem } = useAdminSystem(isMgr && tab === 'system')
  const { data: billingSettings } = useAdminBillingSettings(isMgr && tab === 'billing')
  const updateBillingSettings = useUpdateBillingSettings()
  const runReminders = useRunReminders()
  const runBackup = useRunBackup()
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)

  // Academy billing & gateway state
  const [paymentProvider, setPaymentProvider] = useState<'auto' | 'mollie' | 'stripe' | 'tikkie' | 'direct'>('auto')
  const [emailFrom, setEmailFrom] = useState('')
  const [mollieKeyInput, setMollieKeyInput] = useState('')
  const [stripeKeyInput, setStripeKeyInput] = useState('')
  const [resendKeyInput, setResendKeyInput] = useState('')
  const [tikkieKeyInput, setTikkieKeyInput] = useState('')
  const [tikkieTokenInput, setTikkieTokenInput] = useState('')
  const [tikkieSandbox, setTikkieSandbox] = useState(true)

  // Profile state
  const [fullName, setFullName] = useState(user?.full_name || '')
  const [email] = useState(user?.email || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [profilePhoto, setProfilePhoto] = useState<string | null>(user?.avatar_url || null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Security state
  const [currentPw, setCurrentPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')

  // Notification prefs
  const [notifEmail, setNotifEmail] = useState(true)
  const [notifPush, setNotifPush] = useState(true)
  const [notifBooking, setNotifBooking] = useState(true)
  const [notifReminder, setNotifReminder] = useState(true)
  const [notifChat, setNotifChat] = useState(true)
  const [notifMarketing, setNotifMarketing] = useState(false)

  // Trainee preferences
  const [prefDays, setPrefDays] = useState<string[]>(['Ma', 'Wo', 'Vr'])
  const [prefTimeStart, setPrefTimeStart] = useState('09:00')
  const [prefTimeEnd, setPrefTimeEnd] = useState('17:00')
  const [prefLevel, setPrefLevel] = useState('intermediate')
  const [prefCoach, setPrefCoach] = useState('')
  const [courtPref, setCourtPref] = useState('Geen voorkeur')

  // Availability
  const [availDays, setAvailDays] = useState<string[]>(['Ma', 'Di', 'Wo', 'Do', 'Vr'])
  const [availSlots, setAvailSlots] = useState<{ day: string; start: string; end: string }[]>([
    { day: 'Ma', start: '09:00', end: '17:00' },
    { day: 'Wo', start: '14:00', end: '20:00' },
    { day: 'Vr', start: '09:00', end: '12:00' },
  ])

  const [sessions, setSessions] = useState([
    { device: 'Huidige browser sessie', location: 'Actief', current: true },
  ])

  useEffect(() => {
    if (user) {
      setFullName(user.full_name)
      setPhone(user.phone || '')
      setProfilePhoto(user.avatar_url || null)
    }
  }, [user])

  useEffect(() => {
    if (Object.keys(settings).length === 0) return
    setNotifEmail(parseJsonSetting(settings.notif_email, true))
    setNotifPush(parseJsonSetting(settings.notif_push, true))
    setNotifBooking(parseJsonSetting(settings.notif_booking, true))
    setNotifReminder(parseJsonSetting(settings.notif_reminder, true))
    setNotifChat(parseJsonSetting(settings.notif_chat, true))
    setNotifMarketing(parseJsonSetting(settings.notif_marketing, false))
    if (settings.pref_days) setPrefDays(parseJsonSetting(settings.pref_days, ['Ma', 'Wo', 'Vr']))
    if (settings.pref_time_start) setPrefTimeStart(settings.pref_time_start)
    if (settings.pref_time_end) setPrefTimeEnd(settings.pref_time_end)
    if (settings.pref_level) setPrefLevel(settings.pref_level)
    if (settings.pref_coach !== undefined) setPrefCoach(settings.pref_coach)
    if (settings.court_pref) setCourtPref(settings.court_pref)
    if (settings.avail_days) setAvailDays(parseJsonSetting(settings.avail_days, ['Ma', 'Di', 'Wo', 'Do', 'Vr']))
    if (settings.avail_slots) {
      setAvailSlots(
        parseJsonSetting(settings.avail_slots, [
          { day: 'Ma', start: '09:00', end: '17:00' },
        ]),
      )
    }
    if (settings.user_phone && !user?.phone) {
      setPhone(settings.user_phone)
    }
  }, [settings, user?.phone])

  useEffect(() => {
    if (!billingSettings) return
    setPaymentProvider(billingSettings.payment_provider || 'auto')
    setTikkieSandbox(billingSettings.tikkie_sandbox ?? true)
    setEmailFrom(billingSettings.email_from || '')
  }, [billingSettings])

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'profile', label: t('settings.profile'), icon: <User className="w-4 h-4" /> },
    { id: 'security', label: t('settings.security'), icon: <Lock className="w-4 h-4" /> },
    { id: 'notifications', label: t('settings.notifications'), icon: <Bell className="w-4 h-4" /> },
    { id: 'preferences', label: t('settings.preferences'), icon: <SettingsIcon className="w-4 h-4" /> },
    ...(isMgr ? [{ id: 'billing' as Tab, label: t('billingSettings.tabTitle'), icon: <CreditCard className="w-4 h-4" /> }] : []),
    ...(isMgr ? [{ id: 'system' as Tab, label: 'Systeem & Ops', icon: <Server className="w-4 h-4" /> }] : []),
  ]

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('settings.title')}</h1>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Sidebar tabs */}
        <div className="lg:w-56 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
          {tabs.map((tb) => (
            <button
              key={tb.id}
              onClick={() => setTab(tb.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                tab === tb.id
                  ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-400'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]'
              }`}
            >
              {tb.icon} {tb.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Profile */}
          {tab === 'profile' && (
            <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 space-y-6">
              <h2 className="text-lg font-semibold">{t('settings.profile')}</h2>

              {/* Avatar */}
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-2xl font-bold text-primary-700 dark:text-primary-400 overflow-hidden">
                  {profilePhoto ? <img src={profilePhoto} alt="Profile" className="w-full h-full object-cover" /> : getInitials(user?.full_name || 'U')}
                </div>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      if (file.size > 2 * 1024 * 1024) {
                        toast.error(t('settings.photoTooLarge', 'Max 2MB'))
                        return
                      }
                      const reader = new FileReader()
                      reader.onload = async () => {
                        const dataUrl = reader.result as string
                        setProfilePhoto(dataUrl)
                        await updateUser({ avatar_url: dataUrl })
                        toast.success(t('settings.photoUpdated', 'Foto bijgewerkt'))
                      }
                      reader.readAsDataURL(file)
                    }}
                  />
                  <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}><Camera className="w-4 h-4" /> {t('settings.changePhoto')}</Button>
                  <p className="text-xs text-[var(--color-text-tertiary)] mt-1">{t('settings.photoFormat')}</p>
                </div>
              </div>

              {/* Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input label={t('settings.fullName')} value={fullName} onChange={(e) => setFullName(e.target.value)} />
                <Input label={t('settings.email')} value={email} disabled />
                <Input label={t('settings.phone')} value={phone} onChange={(e) => setPhone(e.target.value)} />
                <div>
                  <label className="block text-sm font-medium mb-1.5">{t('settings.role')}</label>
                  <div className="flex items-center gap-2 py-2">
                    <Badge variant="info">{user?.role || 'trainee'}</Badge>
                    <VIPBadge tier={user?.vip_tier || 'standard'} />
                  </div>
                </div>
              </div>

              {/* Theme */}
              <div className="border-t border-[var(--color-border)] pt-4">
                <h3 className="text-sm font-semibold mb-3">{t('settings.appearance')}</h3>
                <div className="flex items-center justify-between p-3 rounded-lg bg-[var(--color-surface-secondary)]">
                  <div className="flex items-center gap-2">
                    {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                    <span className="text-sm">{t('settings.darkMode')}</span>
                  </div>
                  <button
                    onClick={toggleTheme}
                    className={`w-11 h-6 rounded-full transition-colors relative ${
                      theme === 'dark' ? 'bg-primary-600' : 'bg-gray-300'
                    }`}
                  >
                    <span
                      className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                        theme === 'dark' ? 'left-6' : 'left-1'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  onClick={async () => {
                    await updateUser({ full_name: fullName, phone })
                    toast.success(t('settings.profileSaved'))
                  }}
                >
                  <Save className="w-4 h-4" /> {t('common.save')}
                </Button>
              </div>
            </div>
          )}

          {/* Security */}
          {tab === 'security' && (
            <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 space-y-6">
              <h2 className="text-lg font-semibold">{t('settings.security')}</h2>

              <div className="space-y-4">
                <h3 className="text-sm font-semibold">{t('settings.changePassword')}</h3>
                <div className="relative">
                  <Input
                    label={t('settings.currentPassword')}
                    type={showCurrentPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                  />
                  <button type="button" onClick={() => setShowCurrentPassword(!showCurrentPassword)} className="absolute right-3 top-9 text-[var(--color-text-tertiary)]">
                    {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="relative">
                  <Input
                    label={t('settings.newPassword')}
                    type={showNewPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                  />
                  <button type="button" onClick={() => setShowNewPassword(!showNewPassword)} className="absolute right-3 top-9 text-[var(--color-text-tertiary)]">
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <Input label={t('settings.confirmPassword')} type="password" placeholder="••••••••" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} />
              </div>

              <div className="border-t border-[var(--color-border)] pt-4 space-y-4">
                <h3 className="text-sm font-semibold">{t('settings.sessions')}</h3>
                <div className="space-y-2">
                  {sessions.map((s, i) => (
                    <div key={i} className="flex items-center justify-between p-3 rounded-lg bg-[var(--color-surface-secondary)]">
                      <div>
                        <p className="text-sm font-medium">{s.device}</p>
                        <p className="text-xs text-[var(--color-text-tertiary)]">{s.location}</p>
                      </div>
                      {s.current ? (
                        <Badge variant="success">{t('settings.currentSession')}</Badge>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => { setSessions((prev) => prev.filter((_, j) => j !== i)); toast.success(t('settings.sessionLoggedOut')) }}>{t('auth.logout')}</Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  onClick={async () => {
                    if (!currentPw || !newPw || !confirmPw) {
                      toast.error(t('settings.fillAllFields'))
                      return
                    }
                    if (newPw.length < 6) {
                      toast.error(t('settings.passwordMinLength'))
                      return
                    }
                    if (newPw !== confirmPw) {
                      toast.error(t('settings.passwordsNoMatch'))
                      return
                    }
                    const res = await changePassword(currentPw, newPw)
                    if (res.error) {
                      toast.error(res.error)
                      return
                    }
                    setCurrentPw('')
                    setNewPw('')
                    setConfirmPw('')
                    toast.success(t('settings.passwordUpdated'))
                  }}
                >
                  <Save className="w-4 h-4" /> {t('settings.updatePassword')}
                </Button>
              </div>
            </div>
          )}

          {/* Notifications */}
          {tab === 'notifications' && (
            <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 space-y-6">
              <h2 className="text-lg font-semibold">{t('settings.notifications')}</h2>

              <div className="space-y-3">
                {[
                  { label: t('settings.emailNotifications'), desc: 'Ontvang meldingen per e-mail', value: notifEmail, set: setNotifEmail },
                  { label: t('settings.pushNotifications'), desc: 'Ontvang push meldingen in de browser', value: notifPush, set: setNotifPush },
                  { label: t('settings.bookingConfirmations'), desc: 'Bevestigingen van boekingen en wijzigingen', value: notifBooking, set: setNotifBooking },
                  { label: t('settings.lessonReminders'), desc: 'Herinneringen 24 uur voor je les', value: notifReminder, set: setNotifReminder },
                  { label: t('settings.chatMessages'), desc: 'Melding bij nieuwe chatberichten', value: notifChat, set: setNotifChat },
                  { label: t('settings.marketing'), desc: 'Nieuws, aanbiedingen en evenementen', value: notifMarketing, set: setNotifMarketing },
                ].map((item, i) => (
                  <div key={i} className="flex items-center justify-between p-3 rounded-lg bg-[var(--color-surface-secondary)]">
                    <div>
                      <p className="text-sm font-medium">{item.label}</p>
                      <p className="text-xs text-[var(--color-text-tertiary)]">{item.desc}</p>
                    </div>
                    <button
                      onClick={() => item.set(!item.value)}
                      className={`w-11 h-6 rounded-full transition-colors relative ${
                        item.value ? 'bg-primary-600' : 'bg-gray-300'
                      }`}
                    >
                      <span
                        className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                          item.value ? 'left-6' : 'left-1'
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <Button
                  disabled={saveSettings.isPending}
                  onClick={async () => {
                    await saveSettings.mutateAsync({
                      notif_email: notifEmail,
                      notif_push: notifPush,
                      notif_booking: notifBooking,
                      notif_reminder: notifReminder,
                      notif_chat: notifChat,
                      notif_marketing: notifMarketing,
                    })
                    toast.success(t('settings.notificationsSaved'))
                  }}
                >
                  <Save className="w-4 h-4" /> {t('common.save')}
                </Button>
              </div>
            </div>
          )}

          {/* Trainee Preferences */}
          {tab === 'preferences' && (
            <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 space-y-6">
              <h2 className="text-lg font-semibold">{t('settings.preferences')}</h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2">{t('settings.preferredDays')}</label>
                  <DaySelector selected={prefDays} onChange={setPrefDays} />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <Input label={t('settings.preferredTimeStart')} type="time" value={prefTimeStart} onChange={(e) => setPrefTimeStart(e.target.value)} />
                  <Input label={t('settings.preferredTimeEnd')} type="time" value={prefTimeEnd} onChange={(e) => setPrefTimeEnd(e.target.value)} />
                </div>

                <Select
                  label={t('settings.level')}
                  value={prefLevel}
                  onChange={(e) => setPrefLevel(e.target.value)}
                  options={[
                    { value: 'beginner', label: 'Beginner' },
                    { value: 'intermediate', label: 'Gemiddeld' },
                    { value: 'advanced', label: 'Gevorderd' },
                    { value: 'competitive', label: 'Competitie' },
                  ]}
                />

                <Select
                  label={t('settings.preferredCoach')}
                  value={prefCoach}
                  onChange={(e) => setPrefCoach(e.target.value)}
                  options={[
                    { value: '', label: t('common.noPreference') },
                    ...coaches.map((c) => ({ value: c.full_name, label: c.full_name })),
                  ]}
                />

                <div>
                  <label className="block text-sm font-medium mb-1.5">{t('settings.courtPreference')}</label>
                  <div className="flex flex-wrap gap-2">
                    {[{ key: 'Gravel', label: 'Gravel' }, { key: 'Hardcourt', label: 'Hardcourt' }, { key: 'Indoor', label: 'Indoor' }, { key: 'Geen voorkeur', label: t('common.noPreference') }].map(({ key, label }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setCourtPref(key)}
                        className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${
                          courtPref === key
                            ? 'bg-primary-100 border-primary-400 text-primary-700 dark:bg-primary-900/30 dark:border-primary-600 dark:text-primary-400'
                            : 'border-[var(--color-border)] hover:bg-primary-50 hover:border-primary-300 dark:hover:bg-primary-900/20'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Availability */}
              <div className="border-t border-[var(--color-border)] pt-6 space-y-4">
                <h3 className="text-md font-semibold flex items-center gap-2"><Clock className="w-4 h-4 text-primary-600" /> {t('settings.myAvailability')}</h3>
                <p className="text-sm text-[var(--color-text-secondary)]">{t('settings.availabilityDescription')}</p>

                <div>
                  <label className="block text-sm font-medium mb-2">{t('settings.availableDays')}</label>
                  <DaySelector selected={availDays} onChange={setAvailDays} />
                </div>

                <div className="space-y-2">
                  <label className="block text-sm font-medium">{t('settings.timeSlotsPerDay')}</label>
                  {availSlots.map((slot, i) => (
                    <div key={i} className="flex items-center gap-3 p-3 rounded-lg bg-[var(--color-surface-secondary)]">
                      <span className="text-sm font-medium w-8">{slot.day}</span>
                      <input type="time" value={slot.start} onChange={(e) => { const s = [...availSlots]; s[i] = { ...s[i], start: e.target.value }; setAvailSlots(s) }} className="px-2 py-1 rounded border border-[var(--color-border)] bg-[var(--color-surface)] text-sm" />
                      <span className="text-sm text-[var(--color-text-tertiary)]">{t('common.to')}</span>
                      <input type="time" value={slot.end} onChange={(e) => { const s = [...availSlots]; s[i] = { ...s[i], end: e.target.value }; setAvailSlots(s) }} className="px-2 py-1 rounded border border-[var(--color-border)] bg-[var(--color-surface)] text-sm" />
                      <button type="button" onClick={() => setAvailSlots(availSlots.filter((_, j) => j !== i))} className="text-red-500 hover:text-red-600 text-sm ml-auto">✕</button>
                    </div>
                  ))}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const nextDay = availDays.find((d) => !availSlots.some((s) => s.day === d)) || availDays[0] || 'Ma'
                      setAvailSlots([...availSlots, { day: nextDay, start: '09:00', end: '17:00' }])
                    }}
                  >
                    + {t('settings.addTimeSlot')}
                  </Button>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  disabled={saveSettings.isPending}
                  onClick={async () => {
                    await saveSettings.mutateAsync({
                      pref_days: prefDays,
                      pref_time_start: prefTimeStart,
                      pref_time_end: prefTimeEnd,
                      pref_level: prefLevel,
                      pref_coach: prefCoach,
                      court_pref: courtPref,
                      avail_days: availDays,
                      avail_slots: availSlots,
                    })
                    toast.success(t('settings.preferencesSaved'))
                  }}
                >
                  <Save className="w-4 h-4" /> {t('common.save')}
                </Button>
              </div>
            </div>
          )}

          {/* Billing & Integrations (Managers / Owners) */}
          {tab === 'billing' && isMgr && <BillingProfilesSection />}
          {tab === 'billing' && isMgr && (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                try {
                  const saved = await updateBillingSettings.mutateAsync({
                    payment_provider: paymentProvider,
                    email_from: emailFrom,
                    ...(mollieKeyInput.trim() ? { mollie_api_key: mollieKeyInput.trim() } : {}),
                    ...(stripeKeyInput.trim() ? { stripe_secret_key: stripeKeyInput.trim() } : {}),
                    ...(resendKeyInput.trim() ? { resend_api_key: resendKeyInput.trim() } : {}),
                    ...(tikkieKeyInput.trim() ? { tikkie_api_key: tikkieKeyInput.trim() } : {}),
                    ...(tikkieTokenInput.trim() ? { tikkie_app_token: tikkieTokenInput.trim() } : {}),
                    tikkie_sandbox: tikkieSandbox,
                  })
                  setMollieKeyInput('')
                  setStripeKeyInput('')
                  setResendKeyInput('')
                  setTikkieKeyInput('')
                  setTikkieTokenInput('')
                  if (saved.tikkie_webhook_error) toast.error(saved.tikkie_webhook_error)
                  toast.success(t('billingSettings.savedToast'))
                } catch (err: any) {
                  toast.error(err.message)
                }
              }}
              className="space-y-6"
            >
              {/* Payment Gateway Keys */}
              <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <CreditCard className="w-5 h-5 text-primary-600" /> {t('billingSettings.gatewaySection')}
                  </h2>
                  {billingSettings && (
                    <Badge variant={billingSettings.active_payment_config.live ? 'success' : 'info'}>
                      {billingSettings.active_payment_config.live
                        ? `${billingSettings.active_payment_config.provider.toUpperCase()} Live`
                        : t('billing.directInvoicing')}
                    </Badge>
                  )}
                </div>

                <Select
                  label={t('billingSettings.providerMode')}
                  value={paymentProvider}
                  onChange={(e) => setPaymentProvider(e.target.value as 'auto' | 'mollie' | 'stripe' | 'tikkie' | 'direct')}
                  options={[
                    { value: 'auto', label: t('billingSettings.modeAuto') },
                    { value: 'mollie', label: t('billingSettings.modeMollie') },
                    { value: 'stripe', label: t('billingSettings.modeStripe') },
                    { value: 'tikkie', label: t('billingSettings.modeTikkie') },
                    { value: 'direct', label: t('billingSettings.modeDirect') },
                  ]}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--color-text-secondary)]">Mollie</span>
                      <Badge variant={billingSettings?.mollie_configured ? 'success' : 'default'}>
                        {billingSettings?.mollie_configured
                          ? `${t('billingSettings.configured')} (${billingSettings.mollie_masked})`
                          : t('billingSettings.notConfigured')}
                      </Badge>
                    </div>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      label={t('billingSettings.mollieKey')}
                      value={mollieKeyInput}
                      onChange={(e) => setMollieKeyInput(e.target.value)}
                      placeholder={billingSettings?.mollie_configured ? billingSettings.mollie_masked : 'live_...'}
                    />
                    {billingSettings?.mollie_configured && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateBillingSettings.mutateAsync({ clear_mollie_key: true })
                          toast.success(t('billingSettings.savedToast'))
                        }}
                        className="inline-flex items-center gap-1 text-xs text-red-500 hover:text-red-600"
                      >
                        <Trash2 className="w-3 h-3" /> {t('billingSettings.clearKey')}
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--color-text-secondary)]">Stripe</span>
                      <Badge variant={billingSettings?.stripe_configured ? 'success' : 'default'}>
                        {billingSettings?.stripe_configured
                          ? `${t('billingSettings.configured')} (${billingSettings.stripe_masked})`
                          : t('billingSettings.notConfigured')}
                      </Badge>
                    </div>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      label={t('billingSettings.stripeKey')}
                      value={stripeKeyInput}
                      onChange={(e) => setStripeKeyInput(e.target.value)}
                      placeholder={billingSettings?.stripe_configured ? billingSettings.stripe_masked : 'sk_live_...'}
                    />
                    {billingSettings?.stripe_configured && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateBillingSettings.mutateAsync({ clear_stripe_key: true })
                          toast.success(t('billingSettings.savedToast'))
                        }}
                        className="inline-flex items-center gap-1 text-xs text-red-500 hover:text-red-600"
                      >
                        <Trash2 className="w-3 h-3" /> {t('billingSettings.clearKey')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[var(--color-border)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2">
                    <span className="font-medium text-[var(--color-text-secondary)]">Tikkie (ABN AMRO)</span>
                    <div className="flex gap-2">
                      {billingSettings?.tikkie_configured && (
                        <Badge variant={billingSettings.tikkie_webhook_subscribed ? 'success' : 'warning'}>
                          {billingSettings.tikkie_webhook_subscribed
                            ? t('billingSettings.tikkieWebhookOk')
                            : t('billingSettings.tikkieWebhookMissing')}
                        </Badge>
                      )}
                      <Badge variant={billingSettings?.tikkie_configured ? 'success' : 'default'}>
                        {billingSettings?.tikkie_configured
                          ? `${t('billingSettings.configured')} (${billingSettings.tikkie_masked})`
                          : t('billingSettings.notConfigured')}
                      </Badge>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={tikkieSandbox}
                      onChange={(e) => setTikkieSandbox(e.target.checked)}
                    />
                    {t('billingSettings.tikkieSandbox')}
                  </label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Input
                      type="password"
                      autoComplete="new-password"
                      label={t('billingSettings.tikkieKey')}
                      value={tikkieKeyInput}
                      onChange={(e) => setTikkieKeyInput(e.target.value)}
                      placeholder={billingSettings?.tikkie_configured ? billingSettings.tikkie_masked : 'API key'}
                    />
                    {tikkieSandbox ? (
                      <p className="text-xs text-[var(--color-text-secondary)] self-end pb-2">
                        {t('billingSettings.tikkieSandboxToken')}
                      </p>
                    ) : (
                      <Input
                        type="password"
                      autoComplete="new-password"
                        label={t('billingSettings.tikkieAppToken')}
                        value={tikkieTokenInput}
                        onChange={(e) => setTikkieTokenInput(e.target.value)}
                        placeholder={billingSettings?.tikkie_app_token_configured ? '••••••••' : 'App token'}
                      />
                    )}
                  </div>
                  {billingSettings?.tikkie_configured && (
                    <button
                      type="button"
                      onClick={async () => {
                        await updateBillingSettings.mutateAsync({ clear_tikkie_key: true })
                        toast.success(t('billingSettings.savedToast'))
                      }}
                      className="inline-flex items-center gap-1 text-xs text-red-500 hover:text-red-600"
                    >
                      <Trash2 className="w-3 h-3" /> {t('billingSettings.clearKey')}
                    </button>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-[var(--color-surface-secondary)] border border-[var(--color-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                      {t('billingSettings.webhookLabel')}
                    </p>
                    <p className="text-xs font-mono truncate text-[var(--color-text-primary)]">
                      {`${window.location.origin}/api/payments/webhook`}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard?.writeText(`${window.location.origin}/api/payments/webhook`)
                      toast.success(t('billingSettings.webhookCopied'))
                    }}
                  >
                    <Copy className="w-3.5 h-3.5" /> Copy
                  </Button>
                </div>
              </div>

              {/* Email Delivery */}
              <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <Mail className="w-5 h-5 text-primary-600" /> {t('billingSettings.emailSection')}
                  </h2>
                  <Badge variant={billingSettings?.resend_configured ? 'success' : 'default'}>
                    {billingSettings?.resend_configured
                      ? `${t('billingSettings.configured')} (${billingSettings.resend_masked})`
                      : t('billingSettings.notConfigured')}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Input
                    label={t('billingSettings.emailFrom')}
                    value={emailFrom}
                    onChange={(e) => setEmailFrom(e.target.value)}
                    placeholder="CIC Tennis Portal <noreply@ain0music.com>"
                  />
                  <div className="space-y-2">
                    <Input
                      type="password"
                      autoComplete="new-password"
                      label={t('billingSettings.resendKey')}
                      value={resendKeyInput}
                      onChange={(e) => setResendKeyInput(e.target.value)}
                      placeholder={billingSettings?.resend_configured ? billingSettings.resend_masked : 're_...'}
                    />
                    {billingSettings?.resend_configured && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateBillingSettings.mutateAsync({ clear_resend_key: true })
                          toast.success(t('billingSettings.savedToast'))
                        }}
                        className="inline-flex items-center gap-1 text-xs text-red-500 hover:text-red-600"
                      >
                        <Trash2 className="w-3 h-3" /> {t('billingSettings.clearKey')}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={updateBillingSettings.isPending}>
                  <Save className="w-4 h-4" /> {t('common.save')}
                </Button>
              </div>
            </form>
          )}

          {/* System & Ops (Managers / Owners) */}
          {tab === 'system' && isMgr && (
            <div className="space-y-6">
              <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">Systeem & Operations</h2>
                    <p className="text-xs text-[var(--color-text-secondary)]">
                      Databasestatus, geautomatiseerde herinneringen, gatewaystatus en auditlogs
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={runReminders.isPending}
                      onClick={async () => {
                        try {
                          const res = await runReminders.mutateAsync()
                          toast.success(
                            `Herinneringen: ${res.lesson_reminders_sent} lessen, ${res.package_alerts_sent} pakketten, ${res.overdue_invoices_marked} facturen vervallen`,
                          )
                        } catch (err: any) {
                          toast.error(err.message)
                        }
                      }}
                    >
                      <Bell className="w-4 h-4" /> Herinneringen nu uitvoeren
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={runBackup.isPending}
                      onClick={async () => {
                        try {
                          const snap = await runBackup.mutateAsync()
                          toast.success(`${t('systemOps.snapshotSavedToast')} (${snap.filename})`)
                        } catch (err: any) {
                          toast.error(err.message)
                        }
                      }}
                    >
                      <Save className="w-4 h-4" /> {t('systemOps.saveSnapshot')}
                    </Button>
                    <Button
                      size="sm"
                      onClick={async () => {
                        try {
                          await apiDownload('/admin/backup', 'cic-tennis-backup.db')
                          toast.success('Database backup gedownload')
                        } catch (err: any) {
                          toast.error(err.message)
                        }
                      }}
                    >
                      <Download className="w-4 h-4" /> Database Backup (.db)
                    </Button>
                  </div>
                </div>

                {/* Stored Server Snapshots */}
                <div className="p-4 rounded-xl bg-[var(--color-surface-secondary)] border border-[var(--color-border)]">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)] mb-2">
                    {t('systemOps.recentSnapshots')}
                  </h4>
                  {(adminSystem?.backups ?? []).length === 0 ? (
                    <p className="text-xs text-[var(--color-text-tertiary)]">{t('systemOps.noSnapshots')}</p>
                  ) : (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {(adminSystem?.backups ?? []).map((snap) => (
                        <div key={snap.filename} className="flex items-center justify-between gap-2 text-xs py-1 border-b border-[var(--color-border)] last:border-0">
                          <span className="font-mono font-medium truncate">{snap.filename}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[var(--color-text-tertiary)]">
                              {(snap.size_bytes / 1024).toFixed(1)} KB • {formatDateTime(snap.created_at)}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await apiDownload(`/admin/backups/${snap.filename}`, snap.filename)
                                } catch (err: any) {
                                  toast.error(err.message)
                                }
                              }}
                              className="p-1 rounded hover:bg-[var(--color-surface-tertiary)] text-primary-600"
                              title={t('common.export')}
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Production Go-Live Readiness Checklist */}
                {adminSystem?.readiness && (
                  <div className="p-4 rounded-xl bg-[var(--color-surface-secondary)] border border-[var(--color-border)]">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)] mb-2 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-primary-600" /> {t('systemOps.readinessTitle')}
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {[
                        { label: t('systemOps.authSecret'), ok: adminSystem.readiness.auth_secret_set },
                        { label: t('systemOps.demoDisabled'), ok: adminSystem.readiness.demo_seeding_disabled },
                        { label: t('systemOps.liveEmail'), ok: adminSystem.readiness.email_live },
                        { label: t('systemOps.livePayments'), ok: adminSystem.readiness.payments_live },
                        { label: t('systemOps.httpsUrl'), ok: adminSystem.readiness.https_app_url },
                      ].map((chk) => (
                        <div key={chk.label} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-xs">
                          <span className="font-medium truncate">{chk.label}</span>
                          <Badge variant={chk.ok ? 'success' : 'warning'}>
                            {chk.ok ? t('systemOps.readinessOk') : t('systemOps.readinessWarn')}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Status Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-[var(--color-surface-secondary)] border border-[var(--color-border)]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-[var(--color-text-secondary)] flex items-center gap-1.5">
                        <Database className="w-4 h-4 text-primary-600" /> SQLite Database
                      </span>
                      <Badge variant="success">{adminSystem?.db.journal_mode?.toUpperCase() || 'WAL'}</Badge>
                    </div>
                    <p className="text-xl font-bold mt-1">
                      {adminSystem ? `${(adminSystem.db.size_bytes / 1024).toFixed(1)} KB` : '...'}
                    </p>
                    <p className="text-xs text-[var(--color-text-tertiary)] mt-1">
                      {adminSystem
                        ? `${adminSystem.db.tables.users || 0} gebruikers • ${adminSystem.db.tables.bookings || 0} lessen • ${adminSystem.db.tables.invoices || 0} facturen`
                        : 'Laden...'}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-[var(--color-surface-secondary)] border border-[var(--color-border)]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-[var(--color-text-secondary)] flex items-center gap-1.5">
                        <Mail className="w-4 h-4 text-blue-600" /> E-mail Gateway
                      </span>
                      <Badge variant={adminSystem?.email.live ? 'success' : 'warning'}>
                        {adminSystem?.email.live ? 'Resend Live' : 'Sandbox'}
                      </Badge>
                    </div>
                    <p className="text-xl font-bold mt-1 capitalize">
                      {adminSystem?.email.provider || '...'}
                    </p>
                    <p className="text-xs text-[var(--color-text-tertiary)] mt-1">
                      {adminSystem?.email.live ? 'RESEND_API_KEY actief' : 'Logs opgeslagen in email_logs'}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-[var(--color-surface-secondary)] border border-[var(--color-border)]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-[var(--color-text-secondary)] flex items-center gap-1.5">
                        <CreditCard className="w-4 h-4 text-primary-600" /> Betaalprovider
                      </span>
                      <Badge variant={adminSystem?.payments.live ? 'success' : 'warning'}>
                        {adminSystem?.payments.live ? 'Live' : 'Simulatie'}
                      </Badge>
                    </div>
                    <p className="text-xl font-bold mt-1 capitalize">
                      {adminSystem?.payments.provider || '...'}
                    </p>
                    <p className="text-xs text-[var(--color-text-tertiary)] mt-1">
                      Methoden: {adminSystem?.payments.supportedMethods.join(', ') || 'sepa, wero, ideal'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Recent Email & Audit Logs */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
                  <h3 className="text-sm font-semibold mb-3">E-mail Verzendlog (laatste 30)</h3>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {!adminSystem || adminSystem.recent_emails.length === 0 ? (
                      <p className="text-xs text-[var(--color-text-tertiary)]">Nog geen e-mails gelogd.</p>
                    ) : (
                      adminSystem.recent_emails.map((em) => (
                        <div key={em.id} className="p-2.5 rounded-lg bg-[var(--color-surface-secondary)] text-xs flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium truncate">{em.subject}</p>
                            <p className="text-[var(--color-text-secondary)] truncate">{em.recipient} • {em.provider}</p>
                          </div>
                          <Badge variant={em.status === 'sent' || em.status === 'logged' ? 'success' : 'warning'}>
                            {em.status}
                          </Badge>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
                  <h3 className="text-sm font-semibold mb-3">Audit Log (laatste 50)</h3>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {!adminSystem || adminSystem.recent_audits.length === 0 ? (
                      <p className="text-xs text-[var(--color-text-tertiary)]">Nog geen audit events geregistreerd.</p>
                    ) : (
                      adminSystem.recent_audits.map((au) => (
                        <div key={au.id} className="p-2.5 rounded-lg bg-[var(--color-surface-secondary)] text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-primary-600">{au.action}</span>
                            <span className="text-[11px] text-[var(--color-text-tertiary)]">{formatDateTime(au.created_at)}</span>
                          </div>
                          <p className="text-[var(--color-text-secondary)]">
                            {au.actor_name || 'System'}{au.details ? ` — ${au.details}` : ''}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// One card per company: its details appear on that company's invoices, its
// Incassant-ID and IBAN on its mandates and direct debit files.
function BillingProfilesSection() {
  const { t } = useTranslation()
  const { data: profiles = [] } = useAdminBillingProfiles()
  return (
    <div className="space-y-6 mb-6">
      {profiles.map((p) => (
        <BillingProfileCard key={p.id} profile={p} />
      ))}
      <p className="text-xs text-[var(--color-text-secondary)]">{t('billingSettings.profilesHint')}</p>
    </div>
  )
}

function BillingProfileCard({ profile }: { profile: BillingProfileAdmin }) {
  const { t } = useTranslation()
  const toast = useToast()
  const update = useUpdateBillingProfile()
  const [f, setF] = useState({ ...profile, vat_rate: String(profile.vat_rate), payment_term_days: String(profile.payment_term_days) })
  useEffect(() => {
    setF({ ...profile, vat_rate: String(profile.vat_rate), payment_term_days: String(profile.payment_term_days) })
  }, [profile])
  const field = (key: keyof typeof f, label: string, extra: Record<string, unknown> = {}) => (
    <Input label={label} value={String(f[key] ?? '')} onChange={(e) => setF({ ...f, [key]: e.target.value })} autoComplete="off" {...extra} />
  )
  return (
    <form
      className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          await update.mutateAsync({
            id: profile.id,
            data: {
              company_name: f.company_name,
              company_address: f.company_address,
              kvk_number: f.kvk_number,
              vat_number: f.vat_number,
              iban: f.iban,
              sepa_creditor_id: f.sepa_creditor_id,
              vat_rate: Number(f.vat_rate),
              invoice_footer: f.invoice_footer,
              invoice_prefix: f.invoice_prefix,
              payment_term_days: Number(f.payment_term_days),
              online_payments: Boolean(Number(f.online_payments)),
            },
          })
          toast.success(t('billingSettings.savedToast'))
        } catch (err: any) {
          toast.error(err.message)
        }
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{profile.label}</h2>
        <Badge variant={profile.iban && profile.company_name ? 'success' : 'warning'}>
          {profile.iban && profile.company_name ? t('billingSettings.configured') : t('billingSettings.notConfigured')}
        </Badge>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {field('company_name', t('billingSettings.companyName'))}
        {field('company_address', t('billingSettings.companyAddress'))}
        {field('kvk_number', t('billingSettings.kvkNumber'))}
        {field('vat_number', t('billingSettings.vatNumber'))}
        <Input label={t('billingSettings.iban')} value={f.iban} onChange={(e) => setF({ ...f, iban: e.target.value.toUpperCase() })} autoComplete="off" />
        <Input label={t('billingSettings.creditorId')} value={f.sepa_creditor_id} onChange={(e) => setF({ ...f, sepa_creditor_id: e.target.value.toUpperCase() })} autoComplete="off" />
        {field('vat_rate', t('billingSettings.vatRate'), { type: 'number', min: 0, max: 100, step: '0.1' })}
        {field('payment_term_days', t('billingSettings.paymentTerm'), { type: 'number', min: 0, max: 365 })}
        {field('invoice_prefix', t('billingSettings.invoicePrefix'))}
        <label className="flex items-center gap-2 text-sm self-end pb-2">
          <input
            type="checkbox"
            checked={Boolean(Number(f.online_payments))}
            onChange={(e) => setF({ ...f, online_payments: e.target.checked ? 1 : 0 })}
          />
          {t('billingSettings.onlinePayments')}
        </label>
      </div>
      {field('invoice_footer', t('billingSettings.invoiceFooter'))}
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={update.isPending}>
          <Save className="w-4 h-4" /> {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
