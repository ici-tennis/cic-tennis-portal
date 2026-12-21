import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, MapPin, Send } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { Button, Input, Select, Textarea } from '../components/ui'

interface PublicClub {
  id: string
  name: string
  location: string
}

const WEEK_DAYS = ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo']

export default function TrialRequestPage() {
  const { t } = useTranslation()
  const { session } = useAuth()
  const [clubs, setClubs] = useState<PublicClub[]>([])
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [clubId, setClubId] = useState('')
  const [level, setLevel] = useState('beginner')
  const [preferredDays, setPreferredDays] = useState<string[]>(['Di', 'Do'])
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/public/clubs')
      .then((r) => (r.ok ? r.json() : []))
      .then((list: PublicClub[]) => {
        setClubs(list)
        if (list.length > 0) setClubId(list[0].id)
      })
      .catch(() => {})
  }, [])

  const toggleDay = (d: string) => {
    setPreferredDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await fetch('/api/public/trial-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          email,
          phone,
          club_id: clubId || undefined,
          experience_level: level,
          preferred_days: preferredDays,
          notes,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || 'Aanvraag versturen mislukt')
      }
      setSubmitted(true)
    } catch (err: any) {
      setError(err.message || 'Er ging iets mis')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[var(--color-surface-secondary)] py-10 px-4 flex flex-col items-center justify-center">
      <div className="w-full max-w-xl space-y-5">
        <div className="flex items-center justify-between">
          <Link
            to={session ? '/' : '/auth'}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-text-secondary)] hover:text-primary-600"
          >
            <ArrowLeft className="w-4 h-4" /> {session ? t('trials.backPortal') : t('trials.backLogin')}
          </Link>
          <span className="text-sm font-bold text-primary-700 dark:text-primary-400">CIC Tennis Academy</span>
        </div>

        <div className="bg-[var(--color-surface)] rounded-2xl border border-[var(--color-border)] shadow-sm overflow-hidden">
          <div className="bg-gradient-to-r from-primary-600 to-primary-700 px-6 py-7 text-white">
            <h1 className="text-2xl font-bold">{t('trials.pageTitle')}</h1>
            <p className="text-primary-100 text-sm mt-1">
              {t('trials.pageSubtitle')}
            </p>
          </div>

          {submitted ? (
            <div className="p-8 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-600">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-bold">{t('trials.thankYou')}, {fullName.split(' ')[0]}!</h2>
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('trials.sentNote')} ({email})
              </p>
              <div className="pt-2">
                <Link to={session ? '/' : '/auth'}>
                  <Button>{session ? t('trials.backPortal') : t('trials.backLogin')}</Button>
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-sm">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label={t('settings.fullName')}
                  placeholder="Sophie van Dijk"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
                <Input
                  label={t('settings.email')}
                  type="email"
                  placeholder="sophie@voorbeeld.nl"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label={t('settings.phone')}
                  type="tel"
                  placeholder="+31 6 12345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <Select
                  label={t('trials.levelLabel')}
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  options={[
                    { value: 'beginner', label: 'Beginner (KNLTB 8-9)' },
                    { value: 'intermediate', label: 'Intermediate (KNLTB 6-7)' },
                    { value: 'advanced', label: 'Advanced (KNLTB 4-5)' },
                    { value: 'competition', label: 'Competition (KNLTB 1-3)' },
                  ]}
                />
              </div>

              {clubs.length > 0 && (
                <div>
                  <Select
                    label={t('trials.clubLabel')}
                    value={clubId}
                    onChange={(e) => setClubId(e.target.value)}
                    options={clubs.map((c) => ({
                      value: c.id,
                      label: `${c.name} — ${c.location}`,
                    }))}
                  />
                  <p className="text-[11px] text-[var(--color-text-tertiary)] mt-1 flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> {t('trials.clubHint')}
                  </p>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium mb-1.5">{t('trials.daysLabel')}</label>
                <div className="flex flex-wrap gap-2">
                  {WEEK_DAYS.map((d) => {
                    const active = preferredDays.includes(d)
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => toggleDay(d)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-primary-600 text-white border-primary-600'
                            : 'border-[var(--color-border)] bg-[var(--color-surface-secondary)] hover:border-primary-400'
                        }`}
                      >
                        {d}
                      </button>
                    )
                  })}
                </div>
              </div>

              <Textarea
                label={t('trials.notesLabel')}
                placeholder={t('trials.notesPlaceholder')}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
              />

              <div className="pt-2 flex justify-end">
                <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
                  <Send className="w-4 h-4" /> {submitting ? t('trials.submitting') : t('trials.submitButton')}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
