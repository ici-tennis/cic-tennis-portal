import { cn } from '../lib/utils'
import type { ReactNode } from 'react'

interface StatsCardProps {
  title: string
  value: string | number
  icon: ReactNode
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info'
  subtitle?: string
}

const iconVariantStyles = {
  default: 'bg-[var(--color-surface-secondary)] text-[var(--color-text-secondary)]',
  success: 'bg-primary-50 text-primary-600 dark:bg-primary-500/15 dark:text-primary-400',
  warning: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
  danger: 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400',
  info: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400',
}

export function StatsCard({ title, value, icon, variant = 'default', subtitle }: StatsCardProps) {
  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-xs transition-all hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-tertiary)] truncate">{title}</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--color-text-primary)]">{value}</p>
          {subtitle && <p className="mt-1 text-xs text-[var(--color-text-tertiary)]">{subtitle}</p>}
        </div>
        <div className={cn('p-2.5 rounded-xl shrink-0', iconVariantStyles[variant])}>
          {icon}
        </div>
      </div>
    </div>
  )
}
