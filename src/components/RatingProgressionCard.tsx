import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TrendingDown, TrendingUp } from 'lucide-react'
import type { RatingEntry } from '../types'
import { formatDate } from '../lib/utils'
import { Button } from './ui'

type ChartMode = 'both' | 'knltb' | 'cic'

interface RatingProgressionCardProps {
  knltbRating?: number | null
  cicRating?: number | null
  history: RatingEntry[]
  onUpdateClick?: () => void
  title?: string
}

const SVG_W = 420
const SVG_H = 160
const PAD_LEFT = 36
const PAD_RIGHT = 36
const PAD_TOP = 20
const PAD_BOTTOM = 26
const PLOT_W = SVG_W - PAD_LEFT - PAD_RIGHT
const PLOT_H = SVG_H - PAD_TOP - PAD_BOTTOM

function toX(idx: number, len: number): number {
  if (len <= 1) return PAD_LEFT + PLOT_W / 2
  return PAD_LEFT + (idx / (len - 1)) * PLOT_W
}

function toCicY(val: number): number {
  const clamped = Math.max(1, Math.min(10, val))
  return PAD_TOP + ((10 - clamped) / 9) * PLOT_H
}

function toKnltbY(val: number): number {
  // KNLTB scale is inverted: 9 (beginner) at bottom, 1 (pro) at top so improvement climbs upward
  const clamped = Math.max(1, Math.min(9, val))
  return PAD_TOP + ((clamped - 1) / 8) * PLOT_H
}

function formatShortDate(dateStr: string): string {
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('nl-NL', { day: '2-digit', month: '2-digit' }).format(d)
}

export function RatingProgressionCard({
  knltbRating,
  cicRating,
  history,
  onUpdateClick,
  title,
}: RatingProgressionCardProps) {
  const { t } = useTranslation()
  const displayTitle = title ?? t('ratingCard.title')
  const [mode, setMode] = useState<ChartMode>('both')

  const latestEntry = history.length > 0 ? history[history.length - 1] : undefined
  const currentKnltb = latestEntry?.knltb_rating ?? knltbRating ?? null
  const currentCic = latestEntry?.cic_rating ?? cicRating ?? null

  const knltbSeries = history
    .map((entry, idx) => ({ entry, idx, val: entry.knltb_rating }))
    .filter((pt): pt is { entry: RatingEntry; idx: number; val: number } =>
      pt.val !== null && pt.val !== undefined,
    )

  const cicSeries = history
    .map((entry, idx) => ({ entry, idx, val: entry.cic_rating }))
    .filter((pt): pt is { entry: RatingEntry; idx: number; val: number } =>
      pt.val !== null && pt.val !== undefined,
    )

  const knltbDelta =
    knltbSeries.length >= 2
      ? Math.round((knltbSeries[knltbSeries.length - 1].val - knltbSeries[0].val) * 100) / 100
      : null

  const cicDelta =
    cicSeries.length >= 2
      ? Math.round((cicSeries[cicSeries.length - 1].val - cicSeries[0].val) * 100) / 100
      : null

  const showCic = mode !== 'knltb'
  const showKnltb = mode !== 'cic'
  const hasChartData = (showCic && cicSeries.length > 0) || (showKnltb && knltbSeries.length > 0)

  const knltbImproved = knltbDelta !== null && knltbDelta <= 0
  const cicImproved = cicDelta !== null && cicDelta >= 0

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-lg font-semibold">{displayTitle}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[var(--color-surface-secondary)] p-0.5 text-xs">
            {(
              [
                { id: 'both', label: t('ratingCard.both') },
                { id: 'knltb', label: 'KNLTB (9→1)' },
                { id: 'cic', label: 'CIC (1→10)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  mode === tab.id
                    ? 'bg-[var(--color-surface)] text-[var(--color-text-primary)] shadow-sm'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {onUpdateClick && (
            <Button size="sm" variant="outline" onClick={onUpdateClick}>
              <TrendingUp className="w-3.5 h-3.5" /> {t('ratingCard.updateRating')}
            </Button>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <div className="p-3 rounded-lg bg-[var(--color-surface-secondary)] border border-[var(--color-border)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--color-text-secondary)]">KNLTB Rating</span>
            {knltbDelta !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-semibold px-1.5 py-0.5 rounded ${
                  knltbImproved
                    ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-400'
                    : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                }`}
              >
                {knltbImproved ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                {knltbDelta > 0 ? `+${knltbDelta.toFixed(1)}` : knltbDelta.toFixed(1)}
              </span>
            )}
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">
            {currentKnltb !== null ? Number(currentKnltb).toFixed(1) : '-'}
          </p>
          <p className="text-[11px] text-[var(--color-text-tertiary)] mt-0.5">
            {t('ratingCard.knltbScaleHint')}
          </p>
        </div>

        <div className="p-3 rounded-lg bg-[var(--color-surface-secondary)] border border-[var(--color-border)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--color-text-secondary)]">CIC Rating</span>
            {cicDelta !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-semibold px-1.5 py-0.5 rounded ${
                  cicImproved
                    ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-400'
                    : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                }`}
              >
                {cicImproved ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                {cicDelta > 0 ? `+${cicDelta.toFixed(2)}` : cicDelta.toFixed(2)}
              </span>
            )}
          </div>
          <p className="text-2xl font-bold text-primary-600 dark:text-primary-400 mt-1">
            {currentCic !== null ? Number(currentCic).toFixed(2) : '-'}
          </p>
          <p className="text-[11px] text-[var(--color-text-tertiary)] mt-0.5">
            {t('ratingCard.cicScaleHint')}
          </p>
        </div>
      </div>

      {/* Dual-Series SVG Chart */}
      {history.length === 0 ? (
        <p className="text-sm text-[var(--color-text-tertiary)]">{t('ratingCard.noData')}</p>
      ) : (
        <div className="space-y-4">
          {hasChartData && (
            <div className="space-y-2">
              <svg
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                className="w-full h-44 bg-[var(--color-surface-secondary)] rounded-lg"
                role="img"
                aria-label={displayTitle}
              >
                {/* Horizontal reference grid */}
                {[0, 0.5, 1].map((frac) => {
                  const y = PAD_TOP + frac * PLOT_H
                  return (
                    <line
                      key={frac}
                      x1={PAD_LEFT}
                      y1={y}
                      x2={PAD_LEFT + PLOT_W}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity={0.12}
                      strokeDasharray="2 3"
                    />
                  )
                })}

                {/* Left Y-axis labels for CIC (10 top -> 1 bottom) */}
                {showCic && (
                  <g className="text-[9px] font-medium fill-primary-600 dark:fill-primary-400">
                    <text x={PAD_LEFT - 6} y={PAD_TOP + 3} textAnchor="end">10</text>
                    <text x={PAD_LEFT - 6} y={PAD_TOP + PLOT_H / 2 + 3} textAnchor="end">5.5</text>
                    <text x={PAD_LEFT - 6} y={PAD_TOP + PLOT_H + 3} textAnchor="end">1</text>
                  </g>
                )}

                {/* Right Y-axis labels for KNLTB (1 top -> 9 bottom) */}
                {showKnltb && (
                  <g className="text-[9px] font-medium fill-amber-600 dark:fill-amber-400">
                    <text x={SVG_W - PAD_RIGHT + 6} y={PAD_TOP + 3} textAnchor="start">1</text>
                    <text x={SVG_W - PAD_RIGHT + 6} y={PAD_TOP + PLOT_H / 2 + 3} textAnchor="start">5</text>
                    <text x={SVG_W - PAD_RIGHT + 6} y={PAD_TOP + PLOT_H + 3} textAnchor="start">9</text>
                  </g>
                )}

                {/* CIC Line + Points */}
                {showCic && cicSeries.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#8c6f3b"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={cicSeries
                      .map((pt) => `${toX(pt.idx, history.length)},${toCicY(pt.val)}`)
                      .join(' ')}
                  />
                )}
                {showCic &&
                  cicSeries.map((pt) => {
                    const cx = toX(pt.idx, history.length)
                    const cy = toCicY(pt.val)
                    return (
                      <g key={`cic-${pt.entry.id}`}>
                        <circle cx={cx} cy={cy} r="4" fill="#8c6f3b" />
                        <text
                          x={cx}
                          y={Math.max(11, cy - 8)}
                          textAnchor="middle"
                          className="text-[9px] font-semibold fill-primary-700 dark:fill-primary-300"
                        >
                          {Number(pt.val).toFixed(1)}
                        </text>
                      </g>
                    )
                  })}

                {/* KNLTB Line + Points (inverted axis) */}
                {showKnltb && knltbSeries.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#d97706"
                    strokeWidth="2.5"
                    strokeDasharray={mode === 'both' ? '5 3' : undefined}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={knltbSeries
                      .map((pt) => `${toX(pt.idx, history.length)},${toKnltbY(pt.val)}`)
                      .join(' ')}
                  />
                )}
                {showKnltb &&
                  knltbSeries.map((pt) => {
                    const cx = toX(pt.idx, history.length)
                    const cy = toKnltbY(pt.val)
                    const labelY = Math.min(PAD_TOP + PLOT_H + 2, cy + 14)
                    return (
                      <g key={`knltb-${pt.entry.id}`}>
                        <circle cx={cx} cy={cy} r="4" fill="#d97706" />
                        <text
                          x={cx}
                          y={labelY}
                          textAnchor="middle"
                          className="text-[9px] font-semibold fill-amber-700 dark:fill-amber-300"
                        >
                          {Number(pt.val).toFixed(1)}
                        </text>
                      </g>
                    )
                  })}

                {/* X-axis dates */}
                {history.map((entry, idx) => {
                  const shouldShow =
                    history.length <= 5 ||
                    idx === 0 ||
                    idx === history.length - 1 ||
                    idx === Math.floor(history.length / 2)
                  if (!shouldShow) return null
                  return (
                    <text
                      key={`date-${entry.id}`}
                      x={toX(idx, history.length)}
                      y={SVG_H - 6}
                      textAnchor="middle"
                      className="text-[9px] fill-current opacity-60"
                    >
                      {formatShortDate(entry.recorded_at)}
                    </text>
                  )
                })}
              </svg>

              {/* Legend */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--color-text-secondary)]">
                <div className="flex items-center gap-4">
                  {showCic && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-primary-600 inline-block rounded" />
                      CIC (1→10)
                    </span>
                  )}
                  {showKnltb && (
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-3 h-0.5 bg-amber-600 inline-block rounded"
                        style={mode === 'both' ? { borderTop: '2px dashed #d97706', background: 'transparent', height: 0 } : undefined}
                      />
                      KNLTB (9→1)
                    </span>
                  )}
                </div>
                <span className="text-[var(--color-text-tertiary)]">{t('ratingCard.upIsProgress')}</span>
              </div>
            </div>
          )}

          {/* History Log */}
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {[...history].reverse().map((r) => (
              <div
                key={r.id}
                className="flex items-start justify-between gap-3 p-2.5 rounded-lg bg-[var(--color-surface-secondary)] text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    <span className="text-amber-700 dark:text-amber-400">
                      KNLTB: {r.knltb_rating !== null && r.knltb_rating !== undefined ? Number(r.knltb_rating).toFixed(1) : '-'}
                    </span>
                    <span className="text-[var(--color-text-tertiary)]">•</span>
                    <span className="text-primary-700 dark:text-primary-400">
                      CIC: {r.cic_rating !== null && r.cic_rating !== undefined ? Number(r.cic_rating).toFixed(2) : '-'}
                    </span>
                  </div>
                  {r.notes && (
                    <p className="text-[var(--color-text-secondary)] mt-0.5">{r.notes}</p>
                  )}
                </div>
                <span className="text-[var(--color-text-tertiary)] shrink-0">
                  {formatDate(r.recorded_at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
