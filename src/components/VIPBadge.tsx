import { cn, getVipBgColor, vipLabel } from '../lib/utils'
import { Crown } from 'lucide-react'
import type { VIPTier } from '../types'

interface VIPBadgeProps {
  tier: VIPTier
  size?: 'sm' | 'md' | 'lg'
}

export function VIPBadge({ tier, size = 'sm' }: VIPBadgeProps) {
  if (tier === 'standard') return null

  const sizeClasses = {
    sm: 'text-xs px-2 py-0.5',
    md: 'text-sm px-2.5 py-1',
    lg: 'text-base px-3 py-1.5',
  }

  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full font-semibold', sizeClasses[size], getVipBgColor(tier))}>
      <Crown className={cn(size === 'sm' ? 'w-3 h-3' : size === 'md' ? 'w-4 h-4' : 'w-5 h-5')} />
      {vipLabel(tier)}
    </span>
  )
}
