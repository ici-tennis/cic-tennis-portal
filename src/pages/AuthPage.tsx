import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { Button, Input } from '../components/ui'
import { Loader2, Calendar, CreditCard, MessageSquare, BarChart3, Eye, EyeOff } from 'lucide-react'

type AuthMode = 'login' | 'register' | 'forgot'

export default function AuthPage() {
  const { t } = useTranslation()
  const { signIn, signUp, resetPassword } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState<AuthMode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [fullName, setFullName] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)

  const switchMode = (m: AuthMode) => {
    setMode(m)
    setError('')
    setSuccess('')
    setEmail('')
    setPassword('')
    setConfirmPass('')
    setFullName('')
    setShowPassword(false)
    setShowConfirmPassword(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      if (mode === 'login') {
        const result = await signIn(email, password)
        if (result.error) {
          setError(result.error)
        } else {
          navigate('/')
        }
      } else if (mode === 'register') {
        if (password !== confirmPass) {
          setError(t('auth.passwordsDoNotMatch'))
          setLoading(false)
          return
        }
        const result = await signUp(email, password, fullName)
        if (result.error) {
          setError(result.error)
        } else {
          navigate('/')
        }
      } else {
        const result = await resetPassword(email)
        if (result.error) {
          setError(result.error)
        } else {
          setSuccess(t('auth.resetLinkSent'))
          if (result.devResetToken) {
            navigate(`/reset-password?token=${result.devResetToken}`)
          }
        }
      }
    } catch {
      setError('Er is iets misgegaan')
    }
    setLoading(false)
  }

  return (
    <div className="min-h-screen flex">
      {/* Left: Branding */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-gradient-to-br from-primary-600 via-primary-700 to-primary-900 p-12 flex-col justify-between">
        {/* Subtle Decorative Court Lines */}
        <svg viewBox="0 0 400 600" className="pointer-events-none absolute -right-16 -bottom-12 w-[460px] h-[640px] text-white/[0.06]" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="20" y="20" width="360" height="560" rx="4" />
          <line x1="20" y1="300" x2="380" y2="300" />
          <line x1="70" y1="20" x2="70" y2="580" />
          <line x1="330" y1="20" x2="330" y2="580" />
          <line x1="70" y1="150" x2="330" y2="150" />
          <line x1="70" y1="450" x2="330" y2="450" />
          <line x1="200" y1="150" x2="200" y2="450" />
        </svg>
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-[#0d0c0a] flex items-center justify-center border border-primary-500/60 shadow-sm">
              <img src="/brand/gold-sign.png" alt="" className="w-[70%] h-[70%] object-contain" />
            </div>
            <div>
              <h1 className="text-white text-xl font-bold tracking-tight">CIC Tennis Portal</h1>
              <p className="text-primary-200 text-xs">Academy Management & Player Hub</p>
            </div>
          </div>
        </div>
        <div className="relative z-10">
          <h2 className="text-4xl font-bold text-white mb-4 leading-tight">
            {t('auth.heroTitle')}
          </h2>
          <p className="text-primary-100 text-lg max-w-md leading-relaxed">
            {t('auth.heroSubtitle')}
          </p>
        </div>
        <div className="relative z-10 grid grid-cols-2 gap-2.5 text-white/90 text-sm max-w-md">
          <span className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 backdrop-blur-sm border border-white/10"><Calendar className="w-4 h-4 text-primary-200" /> {t('nav.calendar')}</span>
          <span className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 backdrop-blur-sm border border-white/10"><CreditCard className="w-4 h-4 text-primary-200" /> {t('nav.billing')}</span>
          <span className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 backdrop-blur-sm border border-white/10"><MessageSquare className="w-4 h-4 text-primary-200" /> {t('nav.chat')}</span>
          <span className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 backdrop-blur-sm border border-white/10"><BarChart3 className="w-4 h-4 text-primary-200" /> {t('nav.reports')}</span>
        </div>
      </div>

      {/* Right: Auth Form */}
      <div className="relative flex-1 flex flex-col items-center justify-center p-6 sm:p-8 bg-[var(--color-surface-secondary)]">
        <div className="absolute top-4 right-4">
          <LanguageSwitcher />
        </div>

        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-3 mb-8 justify-center">
            <div className="w-10 h-10 rounded-lg bg-[#0d0c0a] flex items-center justify-center border border-primary-500/60 shadow-sm">
              <img src="/brand/gold-sign.png" alt="" className="w-[70%] h-[70%] object-contain" />
            </div>
            <h1 className="text-xl font-bold">Tennis Portal</h1>
          </div>

          <div className="bg-[var(--color-surface)] rounded-2xl p-8 border border-[var(--color-border)] shadow-xl shadow-slate-900/5 dark:shadow-black/30">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-[var(--color-text-primary)]">
                {mode === 'login' ? t('auth.welcomeBack') : mode === 'register' ? t('auth.createAccount') : t('auth.resetPassword')}
              </h2>
              <p className="text-sm text-[var(--color-text-secondary)] mt-1">
                {mode === 'login' ? t('auth.signInDescription') : mode === 'register' ? t('auth.signUpDescription') : t('auth.enterNewPassword')}
              </p>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-sm">
                {error}
              </div>
            )}
            {success && (
              <div className="mb-4 p-3 rounded-lg bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 text-primary-700 dark:text-primary-400 text-sm">
                {success}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <Input
                  label={t('auth.fullName')}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jan Jansen"
                  required
                />
              )}
              <Input
                label={t('auth.email')}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jan@voorbeeld.nl"
                required
              />
              {mode !== 'forgot' && (
                <div>
                  <div className="relative">
                    <Input
                      label={t('auth.password')}
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="pr-10"
                      required
                      minLength={6}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Wachtwoord verbergen' : 'Wachtwoord tonen'}
                      className="absolute right-3 top-9 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {mode === 'register' && password.length > 0 && (
                    <div className="mt-2">
                      <div className="flex gap-1 mb-1">
                        {[1, 2, 3, 4].map((level) => {
                          const strength = (password.length >= 6 ? 1 : 0) + (/[A-Z]/.test(password) ? 1 : 0) + (/[0-9]/.test(password) ? 1 : 0) + (/[^A-Za-z0-9]/.test(password) ? 1 : 0)
                          const colors = ['bg-red-500', 'bg-orange-500', 'bg-yellow-500', 'bg-primary-500']
                          return <div key={level} className={`h-1 flex-1 rounded-full ${level <= strength ? colors[strength - 1] : 'bg-gray-200 dark:bg-gray-700'}`} />
                        })}
                      </div>
                      <p className="text-xs text-[var(--color-text-tertiary)]">{t('auth.passwordRequirements')}</p>
                    </div>
                  )}
                </div>
              )}
              {mode === 'register' && (
                <div className="relative">
                  <Input
                    label={t('auth.confirmPassword')}
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    placeholder="••••••••"
                    className="pr-10"
                    required
                    minLength={6}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Wachtwoord verbergen' : 'Wachtwoord tonen'}
                    className="absolute right-3 top-9 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              )}

              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="text-sm text-primary-600 hover:text-primary-700"
                >
                  {t('auth.forgotPassword')}
                </button>
              )}

              <Button type="submit" className="w-full" size="lg" disabled={loading}>
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {mode === 'login' ? t('auth.login') : mode === 'register' ? t('auth.register') : t('auth.resetPassword')}
              </Button>
            </form>

            <div className="mt-6 text-center text-sm">
              {mode === 'login' ? (
                <p className="text-[var(--color-text-secondary)]">
                  {t('auth.noAccount')}{' '}
                  <button onClick={() => switchMode('register')} className="text-primary-600 font-medium hover:text-primary-700">
                    {t('auth.register')}
                  </button>
                </p>
              ) : (
                <p className="text-[var(--color-text-secondary)]">
                  {t('auth.hasAccount')}{' '}
                  <button onClick={() => switchMode('login')} className="text-primary-600 font-medium hover:text-primary-700">
                    {t('auth.login')}
                  </button>
                </p>
              )}
              <div className="pt-4 mt-4 border-t border-[var(--color-border)]">
                <Link
                  to="/proefles"
                  className="inline-flex w-full items-center justify-center px-4 py-2.5 rounded-xl bg-[var(--color-surface-secondary)] border border-[var(--color-border)] hover:border-primary-500 text-xs font-semibold text-primary-600 dark:text-primary-400 transition-colors"
                >
                  {t('trials.ctaLogin')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
