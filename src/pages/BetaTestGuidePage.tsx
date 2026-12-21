import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { Badge } from '../components/ui'
import { useBetaFeedback, useSaveBetaFeedback } from '../hooks/useApiData'
import { CheckCircle, Circle, AlertTriangle, Lightbulb, Users, CreditCard, Calendar, MessageSquare, BarChart3, Shield, Smartphone, Star, Bug, Send, Trash2 } from 'lucide-react'

interface TestStep {
  id: string
  title: string
  description: string
  icon: React.ReactNode
  accounts: string[]
}

const TEST_STEPS: TestStep[] = [
  {
    id: 'auth',
    title: 'Inloggen & Registratie',
    description: 'Test het inloggen met de demo accounts. Probeer ook het wachtwoord-vergeten proces en registratie.',
    icon: <Shield className="w-5 h-5" />,
    accounts: ['manager@cic.nl', 'coach@cic.nl', 'speler@cic.nl', 'owner@cic.nl'],
  },
  {
    id: 'dashboard',
    title: 'Dashboard',
    description: 'Controleer of het dashboard correct laadt voor elke rol. Trainee ziet onboarding, coach ziet planning, manager ziet stats.',
    icon: <BarChart3 className="w-5 h-5" />,
    accounts: ['Alle accounts'],
  },
  {
    id: 'players',
    title: 'Spelersbeheer',
    description: 'Bekijk de spelerslijst, open een spelersprofiel, test het uitnodigen van een speler en het toewijzen van een pakket.',
    icon: <Users className="w-5 h-5" />,
    accounts: ['manager@cic.nl', 'coach@cic.nl'],
  },
  {
    id: 'calendar',
    title: 'Kalender & Boekingen',
    description: 'Navigeer door dag/week/maand weergaves. Maak een boeking aan. Test de AI planner functie.',
    icon: <Calendar className="w-5 h-5" />,
    accounts: ['Alle accounts'],
  },
  {
    id: 'billing',
    title: 'Facturatie & Betaling',
    description: 'Bekijk facturen, SEPA mandaten, coach uitbetalingen. Test het genereren van facturen.',
    icon: <CreditCard className="w-5 h-5" />,
    accounts: ['manager@cic.nl', 'owner@cic.nl'],
  },
  {
    id: 'chat',
    title: 'Chat & QR Check-in',
    description: 'Open een conversatie, stuur een bericht. Genereer een QR code voor check-in. Bekijk groepen (als coach/manager).',
    icon: <MessageSquare className="w-5 h-5" />,
    accounts: ['Alle accounts'],
  },
  {
    id: 'mobile',
    title: 'Mobiele Responsiviteit',
    description: 'Test alle pagina\'s op mobiel formaat (Chrome DevTools → Toggle device toolbar). Let op navigatie, tabellen en formulieren.',
    icon: <Smartphone className="w-5 h-5" />,
    accounts: ['Alle accounts'],
  },
  {
    id: 'dark',
    title: 'Donkere Modus',
    description: 'Schakel donkere modus in via Instellingen of het navigatiemenu. Controleer of alle elementen goed leesbaar zijn.',
    icon: <Star className="w-5 h-5" />,
    accounts: ['Alle accounts'],
  },
]

export default function BetaTestGuidePage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const { data: feedbackList = [] } = useBetaFeedback()
  const saveFeedback = useSaveBetaFeedback()
  const [checkedSteps, setCheckedSteps] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('cic_beta_steps') || '[]') } catch { return [] }
  })
  const [feedback, setFeedback] = useState('')
  const toggleStep = (id: string) => setCheckedSteps(prev => {
    const next = prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    localStorage.setItem('cic_beta_steps', JSON.stringify(next))
    return next
  })

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold">{t('betaGuide.title')}</h1>
        <p className="text-[var(--color-text-secondary)] mt-1">{t('betaGuide.subtitle')}</p>
      </div>

      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-primary-600 to-primary-800 text-white rounded-xl p-6">
        <h2 className="text-xl font-bold mb-2">{t('betaGuide.welcomeTitle')} 🎾</h2>
        <p className="text-primary-100 text-sm">
          {t('betaGuide.welcomeText')}
        </p>
      </div>

      {/* Demo Accounts */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
        <h3 className="font-semibold mb-4 flex items-center gap-2">
          <Shield className="w-5 h-5 text-primary-600" /> {t('betaGuide.demoAccounts')}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { email: 'manager@cic.nl', role: 'Manager', desc: t('betaGuide.fullAccess') },
            { email: 'coach@cic.nl', role: 'Coach', desc: t('betaGuide.coachAccess') },
            { email: 'speler@cic.nl', role: 'Speler', desc: t('betaGuide.playerAccess') },
            { email: 'owner@cic.nl', role: 'Eigenaar', desc: t('betaGuide.ownerAccess') },
          ].map((acc) => (
            <div key={acc.email} className="p-3 rounded-lg bg-[var(--color-surface-secondary)] border border-[var(--color-border)]">
              <div className="flex items-center justify-between mb-1">
                <span className="font-mono text-sm font-medium">{acc.email}</span>
                <Badge variant="info">{acc.role}</Badge>
              </div>
              <p className="text-xs text-[var(--color-text-tertiary)]">{acc.desc}</p>
              <p className="text-xs text-[var(--color-text-tertiary)] mt-1">{t('betaGuide.password')}: <code className="bg-[var(--color-surface-tertiary)] px-1 rounded">demo123</code></p>
            </div>
          ))}
        </div>
      </div>

      {/* Test Steps */}
      <div className="space-y-4">
        <h3 className="font-semibold text-lg">{t('betaGuide.testSteps')}</h3>
        {TEST_STEPS.map((step, index) => (
          <div key={step.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-600 shrink-0">
                {step.icon}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <h4 className="font-semibold">{t('common.step')} {index + 1}: {step.title}</h4>
                </div>
                <p className="text-sm text-[var(--color-text-secondary)] mb-2">{step.description}</p>
                <div className="flex flex-wrap gap-1.5">
                  {step.accounts.map((acc) => (
                    <Badge key={acc} variant="default">{acc}</Badge>
                  ))}
                </div>
              </div>
              <button onClick={() => toggleStep(step.id)} className="shrink-0 mt-1">
                {checkedSteps.includes(step.id) ? <CheckCircle className="w-5 h-5 text-primary-500" /> : <Circle className="w-5 h-5 text-[var(--color-text-tertiary)]" />}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Known Issues */}
      <div className="bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-900/50 p-5">
        <h3 className="font-semibold mb-3 flex items-center gap-2 text-amber-800 dark:text-amber-400">
          <AlertTriangle className="w-5 h-5" /> {t('betaGuide.knownLimitations')}
        </h3>
        <ul className="text-sm text-amber-700 dark:text-amber-300 space-y-2">
          <li className="flex items-start gap-2">
            <span className="shrink-0 mt-0.5">•</span>
            <span>{t('betaGuide.limitation1')}</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="shrink-0 mt-0.5">•</span>
            <span>{t('betaGuide.limitation2')}</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="shrink-0 mt-0.5">•</span>
            <span>{t('betaGuide.limitation3')}</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="shrink-0 mt-0.5">•</span>
            <span>{t('betaGuide.limitation4')}</span>
          </li>
        </ul>
      </div>

      {/* Feedback */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
        <h3 className="font-semibold mb-3 flex items-center gap-2">
          <Bug className="w-5 h-5 text-red-500" /> {t('betaGuide.feedbackTitle')}
        </h3>
        <p className="text-sm text-[var(--color-text-secondary)] mb-4">
          {t('betaGuide.feedbackIntro')}
        </p>
        <ul className="text-sm text-[var(--color-text-secondary)] space-y-1 mb-4">
          <li>1. {t('betaGuide.feedbackItem1')}</li>
          <li>2. {t('betaGuide.feedbackItem2')}</li>
          <li>3. {t('betaGuide.feedbackItem3')}</li>
          <li>4. {t('betaGuide.feedbackItem4')}</li>
        </ul>
        <div className="flex gap-2">
          <textarea
            placeholder={t('betaGuide.feedbackPlaceholder')}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            rows={3}
            className="flex-1 px-4 py-2 rounded-lg bg-[var(--color-surface-secondary)] border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
          />
          <button onClick={async () => {
            if (feedback.trim()) {
              const entry = { text: feedback, user: user?.full_name || 'Anoniem', date: new Date().toISOString() }
              const updated = [...feedbackList, entry]
              try {
                await saveFeedback.mutateAsync(updated)
                toast.success(t('betaGuide.feedbackSent'))
                setFeedback('')
              } catch (err: any) {
                toast.error(err.message)
              }
            }
          }} className="px-4 py-2 rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition-colors flex items-center gap-2 text-sm font-medium self-end">
            <Send className="w-4 h-4" /> {t('betaGuide.sendFeedback')}
          </button>
        </div>
        {/* Submitted feedback */}
        {feedbackList.length > 0 && (
          <div className="mt-4 space-y-2">
            <h4 className="text-sm font-semibold">{t('betaGuide.submittedFeedback', 'Verzonden feedback')}</h4>
            {feedbackList.map((fb, i) => (
              <div key={i} className="p-3 rounded-lg bg-[var(--color-surface-secondary)] flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm">{fb.text}</p>
                  <p className="text-xs text-[var(--color-text-tertiary)] mt-1">{fb.user} — {new Date(fb.date).toLocaleString()}</p>
                </div>
                <button onClick={async () => {
                  const updated = feedbackList.filter((_, j) => j !== i)
                  await saveFeedback.mutateAsync(updated).catch(() => {})
                }} className="text-red-400 hover:text-red-600 shrink-0"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tips */}
      <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-200 dark:border-blue-900/50 p-5">
        <h3 className="font-semibold mb-3 flex items-center gap-2 text-blue-800 dark:text-blue-400">
          <Lightbulb className="w-5 h-5" /> Tips voor beta testers
        </h3>
        <ul className="text-sm text-blue-700 dark:text-blue-300 space-y-2">
          <li className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Log in met verschillende accounts om alle perspectieven te testen</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Test zowel op desktop als op mobiel</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Probeer de taal te wisselen tussen Nederlands en Engels</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Let op vertaalfouten of ontbrekende teksten</span>
          </li>
        </ul>
      </div>
    </div>
  )
}
