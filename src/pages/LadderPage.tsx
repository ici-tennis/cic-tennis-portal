import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Check, Medal, Swords, Trophy, X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { formatDate, isStaff } from '../lib/utils'
import { useClubs, useLadder, useLadderMutations, type LadderMatch } from '../hooks/useApiData'
import { VIPBadge } from '../components/VIPBadge'
import { Badge, Button, Dialog, Input, Select, Textarea } from '../components/ui'

type SortBy = 'cic' | 'knltb'
type MatchFilter = 'all' | 'active' | 'confirmed'

export default function LadderPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { data: ladder, isLoading, isError, error, refetch } = useLadder()
  const { data: clubs = [] } = useClubs()
  const { createChallenge, submitScore, confirmScore, declineMatch } = useLadderMutations()

  const staff = user ? isStaff(user.role) : false
  const players = ladder?.players ?? []
  const matches = ladder?.matches ?? []

  const [sortBy, setSortBy] = useState<SortBy>('cic')
  const [matchFilter, setMatchFilter] = useState<MatchFilter>('all')

  // Challenge Modal
  const [challengeOpen, setChallengeOpen] = useState(false)
  const [challengerId, setChallengerId] = useState('')
  const [opponentId, setOpponentId] = useState('')
  const [challengeClub, setChallengeClub] = useState('')
  const [challengeDate, setChallengeDate] = useState('')
  const [challengeNotes, setChallengeNotes] = useState('')

  // Score Modal
  const [scoringMatch, setScoringMatch] = useState<LadderMatch | null>(null)
  const [score1, setScore1] = useState('6')
  const [score2, setScore2] = useState('4')

  const sortedPlayers = useMemo(() => {
    const copy = [...players]
    if (sortBy === 'knltb') {
      copy.sort((a, b) => (a.knltb_rating ?? 9) - (b.knltb_rating ?? 9))
    } else {
      copy.sort((a, b) => b.cic_rating - a.cic_rating)
    }
    return copy.map((p, i) => ({ ...p, displayRank: i + 1 }))
  }, [players, sortBy])

  const filteredMatches = useMemo(() => {
    if (matchFilter === 'active') {
      return matches.filter((m) => m.status === 'pending' || m.status === 'awaiting_confirmation')
    }
    if (matchFilter === 'confirmed') {
      return matches.filter((m) => m.status === 'confirmed')
    }
    return matches
  }, [matches, matchFilter])

  const openChallengeFor = (targetOpponentId = '') => {
    setChallengerId(staff && players.length > 0 ? players[0].id : user?.id || '')
    setOpponentId(
      targetOpponentId ||
        players.find((p) => p.id !== (staff ? players[0]?.id : user?.id))?.id ||
        '',
    )
    setChallengeClub(clubs[0]?.id || '')
    setChallengeDate('')
    setChallengeNotes('')
    setChallengeOpen(true)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Medal className="w-6 h-6 text-amber-500" /> {t('ladder.title')}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {t('ladder.subtitle')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[var(--color-surface-secondary)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSortBy('cic')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                sortBy === 'cic'
                  ? 'bg-[var(--color-surface)] text-[var(--color-text-primary)] shadow-sm'
                  : 'text-[var(--color-text-secondary)]'
              }`}
            >
              CIC (1→10)
            </button>
            <button
              type="button"
              onClick={() => setSortBy('knltb')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                sortBy === 'knltb'
                  ? 'bg-[var(--color-surface)] text-[var(--color-text-primary)] shadow-sm'
                  : 'text-[var(--color-text-secondary)]'
              }`}
            >
              KNLTB (9→1)
            </button>
          </div>
          <Button size="sm" onClick={() => openChallengeFor()}>
            <Swords className="w-4 h-4" /> {t('ladder.challengePlayer')}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary-600 border-t-transparent" />
        </div>
      ) : isError ? (
        <div className="bg-[var(--color-surface)] rounded-xl border border-red-200 dark:border-red-900/50 p-8 text-center space-y-3">
          <p className="text-sm font-medium text-red-600 dark:text-red-400">
            {t('ladder.loadError')}: {(error as Error)?.message || 'Server error'}
          </p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            {t('ladder.retry')}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Leaderboard */}
          <div className="xl:col-span-2 bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--color-border)] flex items-center justify-between">
              <h2 className="font-semibold flex items-center gap-2">
                <Trophy className="w-4 h-4 text-primary-600" /> {t('ladder.leaderboard')} ({sortedPlayers.length} {t('ladder.playersCount')})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-[var(--color-surface-secondary)] text-left text-xs font-medium text-[var(--color-text-tertiary)]">
                    <th className="px-4 py-3 w-12">#</th>
                    <th className="px-4 py-3">{t('ladder.player')}</th>
                    <th className="px-4 py-3 text-right">CIC</th>
                    <th className="px-4 py-3 text-right">KNLTB</th>
                    <th className="px-4 py-3 text-right">{t('ladder.winLoss')}</th>
                    <th className="px-4 py-3 text-right hidden sm:table-cell">{t('ladder.winRate')}</th>
                    <th className="px-4 py-3 text-right">{t('ladder.action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {sortedPlayers.map((p) => {
                    const isSelf = user?.id === p.id
                    const rankColor =
                      p.displayRank === 1
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                        : p.displayRank === 2
                          ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                          : p.displayRank === 3
                            ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300'
                            : 'bg-[var(--color-surface-secondary)] text-[var(--color-text-secondary)]'
                    return (
                      <tr
                        key={p.id}
                        className={
                          isSelf
                            ? 'bg-primary-50/60 dark:bg-primary-900/15'
                            : 'hover:bg-[var(--color-surface-secondary)]'
                        }
                      >
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${rankColor}`}>
                            {p.displayRank}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            {staff ? (
                              <button
                                type="button"
                                onClick={() => navigate(`/players/${p.id}`)}
                                className="text-sm font-medium hover:text-primary-600 text-left"
                              >
                                {p.full_name}
                              </button>
                            ) : (
                              <span className="text-sm font-medium">
                                {p.full_name}
                                {isSelf && <span className="text-xs text-primary-600 ml-1">({t('ladder.you')})</span>}
                              </span>
                            )}
                            <VIPBadge tier={p.vip_tier as any} />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-right font-bold text-primary-600 dark:text-primary-400">
                          {Number(p.cic_rating).toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-sm text-right font-medium text-amber-600 dark:text-amber-400">
                          {p.knltb_rating !== null && p.knltb_rating !== undefined
                            ? Number(p.knltb_rating).toFixed(1)
                            : '-'}
                        </td>
                        <td className="px-4 py-3 text-sm text-right">
                          {p.wins} - {p.losses}
                        </td>
                        <td className="px-4 py-3 text-sm text-right hidden sm:table-cell text-[var(--color-text-secondary)]">
                          {p.matches_played > 0 ? `${p.win_rate}%` : '-'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {!isSelf && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openChallengeFor(p.id)}
                            >
                              <Swords className="w-3.5 h-3.5" /> {t('ladder.challengeBtn')}
                            </Button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Challenges & Recent Matches */}
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{t('ladder.challengesTitle')}</h2>
              <div className="flex gap-1 text-xs">
                {(
                  [
                    { id: 'all', label: t('ladder.filterAll') },
                    { id: 'active', label: t('ladder.filterActive') },
                    { id: 'confirmed', label: t('ladder.filterConfirmed') },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMatchFilter(f.id)}
                    className={`px-2 py-1 rounded-md font-medium ${
                      matchFilter === f.id
                        ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-400'
                        : 'text-[var(--color-text-secondary)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredMatches.length === 0 ? (
              <p className="text-sm text-[var(--color-text-tertiary)] py-6 text-center">
                {t('ladder.noMatches')}
              </p>
            ) : (
              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {filteredMatches.map((m) => {
                  const isParticipant =
                    user?.id === m.challenger_id || user?.id === m.opponent_id
                  const canSubmitScore =
                    (staff || isParticipant) && m.status === 'pending'
                  const canConfirm =
                    m.status === 'awaiting_confirmation' &&
                    (staff || (isParticipant && user?.id !== m.score_submitted_by))
                  const canDeclineOrDispute =
                    (staff || isParticipant) &&
                    (m.status === 'pending' || m.status === 'awaiting_confirmation')

                  return (
                    <div
                      key={m.id}
                      className="p-3.5 rounded-lg bg-[var(--color-surface-secondary)] border border-[var(--color-border)] space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            <span className={m.winner_id === m.challenger_id ? 'text-primary-600 font-bold' : ''}>
                              {m.challenger_name}
                            </span>
                            {' vs '}
                            <span className={m.winner_id === m.opponent_id ? 'text-primary-600 font-bold' : ''}>
                              {m.opponent_name}
                            </span>
                          </p>
                          <p className="text-xs text-[var(--color-text-tertiary)]">
                            {m.club_name || 'CIC Club'}
                            {m.proposed_date ? ` • ${formatDate(m.proposed_date)}` : ''}
                          </p>
                        </div>
                        <Badge
                          variant={
                            m.status === 'confirmed'
                              ? 'success'
                              : m.status === 'awaiting_confirmation'
                                ? 'warning'
                                : m.status === 'declined'
                                  ? 'danger'
                                  : 'info'
                          }
                        >
                          {m.status === 'confirmed'
                            ? t('ladder.statusConfirmed')
                            : m.status === 'awaiting_confirmation'
                              ? t('ladder.statusAwaiting')
                              : m.status === 'declined'
                                ? t('ladder.statusDeclined')
                                : t('ladder.statusOpen')}
                        </Badge>
                      </div>

                      {m.challenger_score !== null && m.challenger_score !== undefined && (
                        <div className="flex items-center justify-between text-xs bg-[var(--color-surface)] px-2.5 py-1.5 rounded">
                          <span className="font-semibold">
                            {t('ladder.scoreLabel')}: {m.challenger_score} - {m.opponent_score}
                          </span>
                          {m.elo_delta !== null && m.elo_delta !== undefined && (
                            <span className="text-primary-600 dark:text-primary-400 font-medium">
                              ±{Number(m.elo_delta).toFixed(2)} CIC Elo
                            </span>
                          )}
                        </div>
                      )}

                      {m.notes && (
                        <p className="text-xs text-[var(--color-text-secondary)]">{m.notes}</p>
                      )}

                      {(canSubmitScore || canConfirm || canDeclineOrDispute) && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {canSubmitScore && (
                            <Button
                              size="sm"
                              onClick={() => {
                                setScoringMatch(m)
                                setScore1('6')
                                setScore2('4')
                              }}
                            >
                              {t('ladder.enterScore')}
                            </Button>
                          )}
                          {canConfirm && (
                            <Button
                              size="sm"
                              disabled={confirmScore.isPending}
                              onClick={async () => {
                                try {
                                  const res = await confirmScore.mutateAsync(m.id)
                                  const delta = res.rating_updates?.[0]?.delta
                                  toast.success(
                                    `${t('ladder.scoreConfirmedToast')}${delta ? ` (±${Math.abs(delta).toFixed(2)} CIC)` : ''}`,
                                  )
                                } catch (err: any) {
                                  toast.error(err.message)
                                }
                              }}
                            >
                              <Check className="w-3.5 h-3.5" /> {t('ladder.confirmScore')}
                            </Button>
                          )}
                          {canDeclineOrDispute && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={declineMatch.isPending}
                              onClick={async () => {
                                try {
                                  await declineMatch.mutateAsync(m.id)
                                  toast.info(
                                    m.status === 'awaiting_confirmation'
                                      ? t('ladder.scoreDisputedToast')
                                      : t('ladder.challengeDeclinedToast'),
                                  )
                                } catch (err: any) {
                                  toast.error(err.message)
                                }
                              }}
                            >
                              <X className="w-3.5 h-3.5" />
                              {m.status === 'awaiting_confirmation' ? t('ladder.dispute') : t('ladder.decline')}
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Challenge Dialog */}
      <Dialog open={challengeOpen} onClose={() => setChallengeOpen(false)} title={t('ladder.newChallengeTitle')} size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await createChallenge.mutateAsync({
                ...(staff && challengerId ? { challenger_id: challengerId } : {}),
                opponent_id: opponentId,
                club_id: challengeClub || undefined,
                proposed_date: challengeDate || undefined,
                notes: challengeNotes || undefined,
              })
              setChallengeOpen(false)
              toast.success(t('ladder.challengeSent'))
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          {staff && (
            <Select
              label={t('ladder.challenger')}
              value={challengerId}
              onChange={(e) => setChallengerId(e.target.value)}
              options={players.map((p) => ({ value: p.id, label: `${p.full_name} (CIC ${p.cic_rating.toFixed(1)})` }))}
            />
          )}
          <Select
            label={t('ladder.opponent')}
            value={opponentId}
            onChange={(e) => setOpponentId(e.target.value)}
            options={players
              .filter((p) => p.id !== (staff ? challengerId : user?.id))
              .map((p) => ({ value: p.id, label: `${p.full_name} (CIC ${p.cic_rating.toFixed(1)})` }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label={t('ladder.club')}
              value={challengeClub}
              onChange={(e) => setChallengeClub(e.target.value)}
              options={[{ value: '', label: t('ladder.noPref') }, ...clubs.map((c) => ({ value: c.id, label: c.name }))]}
            />
            <Input
              label={t('ladder.proposedDate')}
              type="date"
              value={challengeDate}
              onChange={(e) => setChallengeDate(e.target.value)}
            />
          </div>
          <Textarea
            label={t('ladder.message')}
            placeholder={t('ladder.messagePlaceholder')}
            value={challengeNotes}
            onChange={(e) => setChallengeNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setChallengeOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={createChallenge.isPending || !opponentId}>
              {t('ladder.sendChallenge')}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Submit Score Dialog */}
      <Dialog
        open={!!scoringMatch}
        onClose={() => setScoringMatch(null)}
        title={t('ladder.enterScoreTitle')}
        size="sm"
      >
        {scoringMatch && (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                const res = await submitScore.mutateAsync({
                  matchId: scoringMatch.id,
                  challenger_score: parseInt(score1, 10) || 0,
                  opponent_score: parseInt(score2, 10) || 0,
                })
                setScoringMatch(null)
                if (res.rating_updates && res.rating_updates.length > 0) {
                  toast.success(t('ladder.scoreConfirmedToast'))
                } else {
                  toast.success(t('ladder.scoreSavedToast'))
                }
              } catch (err: any) {
                toast.error(err.message)
              }
            }}
            className="space-y-4"
          >
            <p className="text-xs text-[var(--color-text-secondary)]">
              {t('ladder.enterScoreHint')}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Input
                label={scoringMatch.challenger_name || t('ladder.challenger')}
                type="number"
                min="0"
                value={score1}
                onChange={(e) => setScore1(e.target.value)}
                required
              />
              <Input
                label={scoringMatch.opponent_name || t('ladder.opponent')}
                type="number"
                min="0"
                value={score2}
                onChange={(e) => setScore2(e.target.value)}
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setScoringMatch(null)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={submitScore.isPending}>
                {t('common.save')}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  )
}
