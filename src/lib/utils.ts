import { clsx, type ClassValue } from 'clsx'

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs)
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('nl-NL', {
    style: 'currency',
    currency: 'EUR',
  }).format(amount)
}

export function formatDate(date: string | Date): string {
  return new Intl.DateTimeFormat('nl-NL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(date))
}

export function formatTime(time: string | Date): string {
  if (time instanceof Date) {
    return time.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
  }
  return time.slice(0, 5)
}

export function formatDateTime(date: string | Date): string {
  return new Intl.DateTimeFormat('nl-NL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date))
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

export function isStaff(role: string): boolean {
  return ['coach', 'manager', 'owner'].includes(role)
}

/** Maéro-lidmaatschap: Priority (instap) → Gold → Platinum. */
export const VIP_TIERS = [
  { value: 'priority', label: 'Priority' },
  { value: 'gold', label: 'Gold' },
  { value: 'platinum', label: 'Platinum' },
] as const

export function vipLabel(tier?: string | null): string {
  return VIP_TIERS.find((v) => v.value === tier)?.label ?? (tier || '')
}

export function isManager(role: string): boolean {
  return ['manager', 'owner'].includes(role)
}

export function getVipColor(tier: string): string {
  switch (tier) {
    case 'platinum': return 'text-slate-500'
    case 'gold': return 'text-amber-500'
    case 'priority': return 'text-stone-600'
    default: return 'text-gray-400'
  }
}

export function getVipBgColor(tier: string): string {
  switch (tier) {
    case 'platinum': return 'bg-slate-200 text-slate-800 dark:bg-slate-700/40 dark:text-slate-200'
    case 'gold': return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400'
    case 'priority': return 'bg-stone-100 text-stone-700 dark:bg-stone-800/30 dark:text-stone-300'
    default: return 'bg-gray-100 text-gray-600 dark:bg-gray-800/30 dark:text-gray-400'
  }
}

export function getStatusColor(status: string): string {
  switch (status) {
    case 'confirmed': return 'bg-primary-100 text-primary-800 dark:bg-primary-900/30 dark:text-primary-400'
    case 'pending': return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400'
    case 'completed': return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400'
    case 'cancelled': return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400'
    default: return 'bg-gray-100 text-gray-600'
  }
}
