import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Activity, Plus } from 'lucide-react'
import { useAddPlayerAssessment, usePlayerAssessments } from '../hooks/useApiData'
import { useToast } from '../contexts/ToastContext'
import { formatDate } from '../lib/utils'
import type { PlayerAssessment } from '../types'
import { Button, Dialog, Textarea } from './ui'

interface SkillRadarCardProps {
  playerId: string
  canManage?: boolean
  title?: string
}

type AxisKey = 'serve' | 'forehand' | 'backhand' | 'volley' | 'movement' | 'mental'

const AXES: AxisKey[] = ['serve', 'forehand', 'backhand', 'volley', 'movement', 'mental']
const CX = 150
const CY = 135
const RADIUS = 88

function polarPoint(axisIdx: number, value: number): [number, number] {
  const angle = -Math.PI / 2 + (axisIdx * 2 * Math.PI) / AXES.length
  const r = (Math.max(0, Math.min(10, value)) / 10) * RADIUS
  return [CX + r * Math.cos(angle), CY + r * Math.sin(angle)]
}

function polygonPoints(assessment: PlayerAssessment): string {
  return AXES.map((k, idx) => {
    const [x, y] = polarPoint(idx, Number(assessment[k]) || 0)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

function ringPoints(level: number): string {
  return AXES.map((_, idx) => {
    const [x, y] = polarPoint(idx, level)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

export function SkillRadarCard({ playerId, canManage = false, title }: SkillRadarCardProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const { data: assessments = [] } = usePlayerAssessments(playerId)
  const addAssessment = useAddPlayerAssessment(playerId)

  const displayTitle = title ?? t('skills.title')
  const latest = assessments.length > 0 ? assessments[assessments.length - 1] : null
  const previous = assessments.length >= 2 ? assessments[assessments.length - 2] : null

  const avgScore = latest
    ? Math.round(
        (AXES.reduce((acc, k) => acc + (Number(latest[k]) || 0), 0) / AXES.length) * 10,
      ) / 10
    : null

  const [modalOpen, setModalOpen] = useState(false)
  const [scores, setScores] = useState<Record<AxisKey, number>>({
    serve: 6,
    forehand: 6.5,
    backhand: 5.5,
    volley: 5.5,
    movement: 6.5,
    mental: 6.5,
  })
  const [summary, setSummary] = useState('')

  const openModal = () => {
    if (latest) {
      setScores({
        serve: Number(latest.serve),
        forehand: Number(latest.forehand),
        backhand: Number(latest.backhand),
        volley: Number(latest.volley),
        movement: Number(latest.movement),
        mental: Number(latest.mental),
      })
    }
    setSummary('')
    setModalOpen(true)
  }

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-primary-600" />
          <div>
            <h2 className="text-lg font-semibold">{displayTitle}</h2>
            {avgScore !== null && (
              <p className="text-xs text-[var(--color-text-tertiary)]">
                {t('skills.averageScore')}: <strong className="text-primary-600 dark:text-primary-400">{avgScore.toFixed(1)} / 10</strong>
              </p>
            )}
          </div>
        </div>
        {canManage && (
          <Button size="sm" variant="outline" onClick={openModal}>
            <Plus className="w-3.5 h-3.5" /> {t('skills.updateBtn')}
          </Button>
        )}
      </div>

      {!latest ? (
        <p className="text-sm text-[var(--color-text-tertiary)]">{t('skills.noData')}</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <div className="flex flex-col items-center">
            <svg viewBox="0 0 300 270" className="w-full max-w-[300px] h-auto" role="img" aria-label={displayTitle}>
              {[2, 4, 6, 8, 10].map((lvl) => (
                <polygon
                  key={lvl}
                  points={ringPoints(lvl)}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity={0.14}
                  strokeWidth="1"
                />
              ))}
              {AXES.map((key, idx) => {
                const [x2, y2] = polarPoint(idx, 10)
                const [lx, ly] = polarPoint(idx, 11.7)
                return (
                  <g key={key}>
                    <line
                      x1={CX}
                      y1={CY}
                      x2={x2}
                      y2={y2}
                      stroke="currentColor"
                      strokeOpacity={0.18}
                      strokeWidth="1"
                    />
                    <text
                      x={lx}
                      y={ly + 3}
                      textAnchor="middle"
                      className="text-[10px] font-medium fill-current opacity-80"
                    >
                      {t(`skills.${key}`)}
                    </text>
                  </g>
                )
              })}
              {previous && (
                <polygon
                  points={polygonPoints(previous)}
                  fill="#d97706"
                  fillOpacity={0.12}
                  stroke="#d97706"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
              )}
              <polygon
                points={polygonPoints(latest)}
                fill="#8c6f3b"
                fillOpacity={0.25}
                stroke="#8c6f3b"
                strokeWidth="2.2"
              />
              {AXES.map((key, idx) => {
                const [px, py] = polarPoint(idx, Number(latest[key]) || 0)
                return <circle key={key} cx={px} cy={py} r="3.2" fill="#8c6f3b" />
              })}
            </svg>
            <div className="flex items-center gap-4 text-[11px] text-[var(--color-text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 bg-primary-600/40 border border-primary-600 inline-block rounded-sm" />
                {t('skills.latestLabel')} ({formatDate(latest.recorded_at)})
              </span>
              {previous && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0 border-t-2 border-dashed border-amber-600 inline-block" />
                  {t('skills.previousLabel')}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            {AXES.map((key) => {
              const val = Number(latest[key]) || 0
              const prevVal = previous ? Number(previous[key]) : null
              const delta = prevVal !== null ? Math.round((val - prevVal) * 10) / 10 : null
              return (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{t(`skills.${key}`)}</span>
                    <span className="font-semibold">
                      {val.toFixed(1)}
                      {delta !== null && delta !== 0 && (
                        <span className={`ml-1.5 text-[11px] ${delta > 0 ? 'text-primary-600' : 'text-red-500'}`}>
                          ({delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[var(--color-surface-tertiary)] overflow-hidden">
                    <div
                      className="h-1.5 rounded-full bg-primary-600"
                      style={{ width: `${Math.min(100, val * 10)}%` }}
                    />
                  </div>
                </div>
              )
            })}
            {latest.summary && (
              <div className="mt-3 p-3 rounded-lg bg-[var(--color-surface-secondary)] text-xs">
                <p className="font-semibold text-[var(--color-text-secondary)] mb-0.5">
                  {t('skills.coachSummary')}
                  {latest.coach_name ? ` — ${latest.coach_name}` : ''}
                </p>
                <p className="text-[var(--color-text-primary)]">{latest.summary}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {canManage && (
        <Dialog open={modalOpen} onClose={() => setModalOpen(false)} title={t('skills.updateBtn')} size="sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                await addAssessment.mutateAsync({
                  ...scores,
                  summary: summary.trim() || undefined,
                })
                setModalOpen(false)
                toast.success(t('skills.savedToast'))
              } catch (err: any) {
                toast.error(err.message)
              }
            }}
            className="space-y-4"
          >
            {AXES.map((key) => (
              <div key={key}>
                <div className="flex items-center justify-between text-xs font-medium mb-1">
                  <span>{t(`skills.${key}`)}</span>
                  <span className="text-primary-600 font-bold">{scores[key].toFixed(1)} / 10</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="10"
                  step="0.5"
                  value={scores[key]}
                  onChange={(e) =>
                    setScores((prev) => ({ ...prev, [key]: parseFloat(e.target.value) }))
                  }
                  className="w-full accent-primary-600"
                />
              </div>
            ))}
            <Textarea
              label={t('skills.coachSummary')}
              placeholder={t('skills.summaryPlaceholder')}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={addAssessment.isPending}>
                {t('common.save')}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
