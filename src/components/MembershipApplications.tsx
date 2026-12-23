import { useTranslation } from 'react-i18next'
import { Check, X, Crown } from 'lucide-react'
import { Button, Badge } from './ui'
import { useToast } from '../contexts/ToastContext'
import { useMembershipApplications, useMembershipMutations } from '../hooks/useApiData'
import { formatDate, getVipBgColor, vipLabel } from '../lib/utils'

/** Aanmeldingen voor het Maéro-lidmaatschap (via de website). Goedkeuren zet het niveau op het account. */
export function MembershipApplications() {
  const { t } = useTranslation()
  const toast = useToast()
  const { data: apps = [] } = useMembershipApplications()
  const decide = useMembershipMutations()
  if (apps.length === 0) return null
  const pending = apps.filter((a) => a.status === 'pending')
  const done = apps.filter((a) => a.status !== 'pending').slice(0, 5)

  const act = async (id: string, action: 'approve' | 'reject') => {
    try {
      const res = await decide.mutateAsync({ id, action })
      toast.success(
        action === 'reject'
          ? t('membership.rejected')
          : res.applied
            ? t('membership.approvedApplied')
            : t('membership.approvedWaiting'),
      )
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
      <div className="flex items-center gap-2 mb-1">
        <Crown className="w-4 h-4 text-primary-500" />
        <h2 className="font-semibold">{t('membership.title')}</h2>
        {pending.length > 0 && <Badge variant="info">{pending.length}</Badge>}
      </div>
      <p className="text-xs text-[var(--color-text-tertiary)] mb-4">{t('membership.hint')}</p>
      <div className="space-y-2">
        {[...pending, ...done].map((a) => (
          <div key={a.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-[var(--color-surface-secondary)] text-sm">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium">{a.full_name}</span>
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${getVipBgColor(a.tier)}`}>{vipLabel(a.tier)}</span>
              </div>
              <p className="text-xs text-[var(--color-text-tertiary)]">
                {a.email} · {formatDate(a.created_at)} · {a.account_id ? t('membership.hasAccount') : t('membership.noAccount')}
              </p>
            </div>
            {a.status === 'pending' ? (
              <div className="flex gap-2 shrink-0">
                <Button size="sm" onClick={() => act(a.id, 'approve')} disabled={decide.isPending}><Check className="w-4 h-4" /> {t('membership.approve')}</Button>
                <Button size="sm" variant="ghost" onClick={() => act(a.id, 'reject')} disabled={decide.isPending}><X className="w-4 h-4" /> {t('membership.reject')}</Button>
              </div>
            ) : (
              <Badge variant={a.status === 'approved' ? 'success' : 'default'}>
                {a.status === 'approved' ? (a.user_id ? t('membership.statusActive') : t('membership.statusWaiting')) : t('membership.statusRejected')}
              </Badge>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
