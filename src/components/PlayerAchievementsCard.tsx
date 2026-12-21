import { useTranslation } from 'react-i18next'
import { Award, Flame, Medal, Sparkles, Star, Target, Trophy } from 'lucide-react'
import { usePlayerAchievements } from '../hooks/useApiData'
import { Badge } from './ui'

interface PlayerAchievementsCardProps {
  playerId: string
  title?: string
}

const BADGE_ICONS: Record<string, typeof Trophy> = {
  first_lesson: Star,
  dedicated_player: Flame,
  ladder_winner: Medal,
  goal_crusher: Target,
  skill_tracked: Sparkles,
  court_regular: Trophy,
}

export function PlayerAchievementsCard({ playerId, title }: PlayerAchievementsCardProps) {
  const { t } = useTranslation()
  const { data } = usePlayerAchievements(playerId)
  const displayTitle = title ?? t('achievements.title')

  if (!data) return null

  const prevLevelXp = (data.level - 1) * 250
  const span = Math.max(1, data.next_level_xp - prevLevelXp)
  const pct = Math.min(100, Math.max(0, Math.round(((data.xp - prevLevelXp) / span) * 100)))
  const remainingXp = Math.max(0, data.next_level_xp - data.xp)

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-amber-500" />
          <h2 className="text-lg font-semibold">{displayTitle}</h2>
        </div>
        <Badge variant="success">
          {t('achievements.levelLabel')} {data.level} • {data.xp} XP
        </Badge>
      </div>

      {/* XP Bar */}
      <div>
        <div className="flex items-center justify-between text-xs text-[var(--color-text-secondary)] mb-1.5">
          <span>
            {data.xp} / {data.next_level_xp} XP
          </span>
          <span>
            {remainingXp} {t('achievements.xpToNext')}
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-[var(--color-surface-tertiary)] overflow-hidden">
          <div
            className="h-2.5 rounded-full bg-gradient-to-r from-amber-500 to-primary-500 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
        {[
          { label: t('achievements.lessonsDone'), value: data.completed_lessons },
          { label: t('achievements.ladderWins'), value: data.ladder_wins },
          { label: t('achievements.goalsDone'), value: data.goals_completed },
          { label: t('achievements.activeWeeks'), value: data.active_weeks },
        ].map((st) => (
          <div
            key={st.label}
            className="p-2.5 rounded-lg bg-[var(--color-surface-secondary)] border border-[var(--color-border)]"
          >
            <p className="text-lg font-bold text-primary-600">{st.value}</p>
            <p className="text-[11px] text-[var(--color-text-tertiary)]">{st.label}</p>
          </div>
        ))}
      </div>

      {/* Milestones Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {data.badges.map((b) => {
          const Icon = BADGE_ICONS[b.id] || Award
          return (
            <div
              key={b.id}
              className={`p-3 rounded-lg border flex items-center gap-2.5 transition-colors ${
                b.unlocked
                  ? 'border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-900/15'
                  : 'border-[var(--color-border)] bg-[var(--color-surface-secondary)] opacity-60'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  b.unlocked
                    ? 'bg-amber-500 text-white'
                    : 'bg-[var(--color-surface-tertiary)] text-[var(--color-text-tertiary)]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">
                  {t(`achievements.badges.${b.id}`)}
                </p>
                <p className="text-[10px] text-[var(--color-text-tertiary)]">
                  {b.unlocked ? t('achievements.unlocked') : `${b.progress} / ${b.target}`}
                </p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
