import { useState } from 'react'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { Button, Input } from '../components/ui'
import { Loader2, CheckCircle, Eye, EyeOff } from 'lucide-react'

export default function ResetPasswordPage() {
  const { t } = useTranslation()
  const { confirmResetPassword } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''

  const [password, setPassword] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPass, setShowConfirmPass] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!token) {
      setError('Ongeldige of ontbrekende reset-token. Vraag een nieuwe reset-link aan.')
      return
    }
    if (password !== confirmPass) {
      setError(t('auth.passwordsDoNotMatch'))
      return
    }

    setLoading(true)
    const result = await confirmResetPassword(token, password)
    if (result.error) {
      setError(result.error)
    } else {
      setSuccess(true)
      setTimeout(() => navigate('/auth'), 2000)
    }
    setLoading(false)
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--color-surface-secondary)]">
      <div className="w-full max-w-md bg-[var(--color-surface)] rounded-2xl p-8 border border-[var(--color-border)] shadow-sm">
        <div className="flex items-center gap-3 mb-6 justify-center">
          <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center">
            <span className="text-white font-bold text-lg">CIC</span>
          </div>
          <h1 className="text-xl font-bold">Tennis Portal</h1>
        </div>

        {success ? (
          <div className="text-center py-8">
            <CheckCircle className="w-16 h-16 mx-auto text-primary-500 mb-4" />
            <h2 className="text-xl font-bold mb-2">{t('auth.passwordChanged')}</h2>
            <p className="text-sm text-[var(--color-text-secondary)]">Je wordt doorgestuurd...</p>
          </div>
        ) : (
          <>
            <h2 className="text-2xl font-bold mb-2">{t('auth.resetPassword')}</h2>
            <p className="text-sm text-[var(--color-text-secondary)] mb-6">{t('auth.enterNewPassword')}</p>

            {!token && (
              <div className="mb-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-sm">
                Geen reset-token gevonden in de URL. Vraag eerst een reset-link aan op de inlogpagina.
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="relative">
                <Input
                  label={t('auth.newPassword')}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
              <div className="relative">
                <Input
                  label={t('auth.confirmPassword')}
                  type={showConfirmPass ? 'text' : 'password'}
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  className="pr-10"
                  required
                  minLength={6}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPass((prev) => !prev)}
                  aria-label={showConfirmPass ? 'Wachtwoord verbergen' : 'Wachtwoord tonen'}
                  className="absolute right-3 top-9 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors"
                >
                  {showConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <Button type="submit" className="w-full" size="lg" disabled={loading || !token}>
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {t('auth.resetPassword')}
              </Button>
            </form>

            <div className="text-center mt-4">
              <Link to="/auth" className="text-sm text-primary-600 hover:text-primary-700 font-medium">
                {t('auth.backToLogin')}
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
