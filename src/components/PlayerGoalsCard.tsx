import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, CheckCircle2, Plus, Target, Trash2 } from 'lucide-react'
import { usePlayerGoalMutations, usePlayerGoals } from '../hooks/useApiData'
import { useToast } from '../contexts/ToastContext'
import { formatDate } from '../lib/utils'
import type { GoalCategory } from '../types'
import { Badge, Button, Dialog, Input, Select, Textarea } from './ui'

interface PlayerGoalsCardProps {
  playerId: string
  canManage?: boolean
  title?: string
}

const CATEGORY_VARIANT: Record<GoalCategory, 'info' | 'warning' | 'success' | 'default'> = {
  technique: 'info',
  tactics: 'warning',
  fitness: 'success',
  mental: 'default',
  matchplay: 'success',
}

export function PlayerGoalsCard({
  playerId,
  canManage = false,
  title,
}: PlayerGoalsCardProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const displayTitle = title ?? t('goals.title')
  const { data: goals = [] } = usePlayerGoals(playerId)
  const { createGoal, updateGoal, deleteGoal } = usePlayerGoalMutations(playerId)

  const [modalOpen, setModalOpen] = useState(false)
  const [goalTitle, setGoalTitle] = useState('')
  const [goalCategory, setGoalCategory] = useState<GoalCategory>('technique')
  const [goalTargetDate, setGoalTargetDate] = useState('')
  const [goalProgress, setGoalProgress] = useState('0')
  const [goalNotes, setGoalNotes] = useState('')

  const activeCount = goals.filter((g) => g.status === 'active').length
  const completedCount = goals.filter((g) => g.status === 'completed').length

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Target className="w-5 h-5 text-primary-600" />
          <div>
            <h2 className="text-lg font-semibold">{displayTitle}</h2>
            <p className="text-xs text-[var(--color-text-tertiary)]">
              {activeCount} {t('goals.active')} • {completedCount} {t('goals.completed')}
            </p>
          </div>
        </div>
        {canManage && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setGoalTitle('')
              setGoalCategory('technique')
              setGoalTargetDate('')
              setGoalProgress('0')
              setGoalNotes('')
              setModalOpen(true)
            }}
          >
            <Plus className="w-3.5 h-3.5" /> {t('goals.newGoal')}
          </Button>
        )}
      </div>

      {goals.length === 0 ? (
        <p className="text-sm text-[var(--color-text-tertiary)]">
          {t('goals.noGoals')}
        </p>
      ) : (
        <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
          {goals.map((g) => {
            const catVariant = CATEGORY_VARIANT[g.category] || 'info'
            const catLabel = t(`goals.categories.${g.category}`, { defaultValue: g.category })
            const done = g.status === 'completed'
            return (
              <div
                key={g.id}
                className={`p-3.5 rounded-lg border transition-colors ${
                  done
                    ? 'bg-primary-50/50 dark:bg-primary-900/10 border-primary-200 dark:border-primary-800/50'
                    : 'bg-[var(--color-surface-secondary)] border-[var(--color-border)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <Badge variant={catVariant}>{catLabel}</Badge>
                      {done && (
                        <Badge variant="success">
                          <CheckCircle2 className="w-3 h-3 mr-1" /> {t('goals.achieved')}
                        </Badge>
                      )}
                      {g.target_date && (
                        <span className="text-[11px] text-[var(--color-text-tertiary)]">
                          {t('goals.targetDate')}: {formatDate(g.target_date)}
                        </span>
                      )}
                    </div>
                    <p className={`text-sm font-medium ${done ? 'line-through text-[var(--color-text-secondary)]' : ''}`}>
                      {g.title}
                    </p>
                    {g.notes && (
                      <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">{g.notes}</p>
                    )}
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      title="Doel verwijderen"
                      onClick={async () => {
                        try {
                          await deleteGoal.mutateAsync(g.id)
                          toast.success(t('goals.deleteConfirm'))
                        } catch (err: any) {
                          toast.error(err.message)
                        }
                      }}
                      className="text-red-500 hover:text-red-600 p-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Progress Bar + Quick Controls */}
                <div className="flex items-center gap-3">
                  <div className="flex-1 bg-[var(--color-surface-tertiary)] rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-2 rounded-full transition-all ${done ? 'bg-primary-500' : 'bg-primary-600'}`}
                      style={{ width: `${Math.min(100, Math.max(0, g.progress))}%` }}
                    />
                  </div>
                  <span className="text-xs font-semibold w-9 text-right">{g.progress}%</span>
                  {!done && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={updateGoal.isPending}
                        onClick={async () => {
                          try {
                            await updateGoal.mutateAsync({
                              goalId: g.id,
                              data: { progress: Math.min(100, g.progress + 25) },
                            })
                          } catch (err: any) {
                            toast.error(err.message)
                          }
                        }}
                        className="px-2 py-0.5 text-[11px] font-medium rounded border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-tertiary)]"
                      >
                        +25%
                      </button>
                      <button
                        type="button"
                        title="Markeer als behaald"
                        disabled={updateGoal.isPending}
                        onClick={async () => {
                          try {
                            await updateGoal.mutateAsync({
                              goalId: g.id,
                              data: { progress: 100, status: 'completed' },
                            })
                            toast.success(t('goals.achievedToast'))
                          } catch (err: any) {
                            toast.error(err.message)
                          }
                        }}
                        className="p-1 rounded bg-primary-600 text-white hover:bg-primary-700"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {canManage && (
        <Dialog open={modalOpen} onClose={() => setModalOpen(false)} title={t('goals.newGoal')} size="sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                await createGoal.mutateAsync({
                  title: goalTitle,
                  category: goalCategory,
                  target_date: goalTargetDate || undefined,
                  progress: parseInt(goalProgress, 10) || 0,
                  notes: goalNotes || undefined,
                })
                setModalOpen(false)
                toast.success(t('goals.savedToast'))
              } catch (err: any) {
                toast.error(err.message)
              }
            }}
            className="space-y-4"
          >
            <Input
              label={t('goals.goalLabel')}
              placeholder={t('goals.goalPlaceholder')}
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              required
            />
            <div className="grid grid-cols-2 gap-3">
              <Select
                label={t('goals.categoryLabel')}
                value={goalCategory}
                onChange={(e) => setGoalCategory(e.target.value as GoalCategory)}
                options={[
                  { value: 'technique', label: t('goals.categories.technique') },
                  { value: 'tactics', label: t('goals.categories.tactics') },
                  { value: 'fitness', label: t('goals.categories.fitness') },
                  { value: 'mental', label: t('goals.categories.mental') },
                  { value: 'matchplay', label: t('goals.categories.matchplay') },
                ]}
              />
              <Input
                label={t('goals.startProgress')}
                type="number"
                min="0"
                max="100"
                value={goalProgress}
                onChange={(e) => setGoalProgress(e.target.value)}
              />
            </div>
            <Input
              label={t('goals.targetDate')}
              type="date"
              value={goalTargetDate}
              onChange={(e) => setGoalTargetDate(e.target.value)}
            />
            <Textarea
              label={t('goals.coachNotes')}
              placeholder={t('goals.coachNotesPlaceholder')}
              value={goalNotes}
              onChange={(e) => setGoalNotes(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={createGoal.isPending}>
                {t('common.save')}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
