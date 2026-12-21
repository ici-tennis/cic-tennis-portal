import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Calendar, Check, HelpCircle, MapPin, Plus, Shield, Trash2, Trophy, UserPlus, Users, X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { formatDate, isManager, isStaff } from '../lib/utils'
import { useClubs, useTeamMutations, useTeams, useUsers } from '../hooks/useApiData'
import type { CompetitionTeam, TeamFixture } from '../types'
import { Badge, Button, Dialog, Input, Select } from '../components/ui'

export default function TeamsPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()

  const { data: teams = [], isLoading } = useTeams()
  const { data: clubs = [] } = useClubs()
  const { data: users = [] } = useUsers()
  const {
    createTeam,
    deleteTeam,
    addTeamMember,
    removeTeamMember,
    createFixture,
    setFixtureAvailability,
    setFixtureScore,
  } = useTeamMutations()

  const staff = user ? isStaff(user.role) : false
  const manager = user ? isManager(user.role) : false
  const trainees = users.filter((u) => u.role === 'trainee' || u.role === 'coach')

  const [teamModalOpen, setTeamModalOpen] = useState(false)
  const [teamName, setTeamName] = useState('')
  const [division, setDivision] = useState('')
  const [season, setSeason] = useState('Voorjaar 2026')
  const [clubId, setClubId] = useState('')
  const [captainId, setCaptainId] = useState('')

  const [memberTeam, setMemberTeam] = useState<CompetitionTeam | null>(null)
  const [newMemberId, setNewMemberId] = useState('')

  const [fixtureTeam, setFixtureTeam] = useState<CompetitionTeam | null>(null)
  const [fixDate, setFixDate] = useState('')
  const [fixTime, setFixTime] = useState('10:00')
  const [fixOpponent, setFixOpponent] = useState('')
  const [fixHome, setFixHome] = useState('true')
  const [fixLocation, setFixLocation] = useState('')

  const [scoreFixture, setScoreFixture] = useState<TeamFixture | null>(null)
  const [homeScore, setHomeScore] = useState('4')
  const [awayScore, setAwayScore] = useState('2')

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Shield className="w-6 h-6 text-primary-600" /> {t('teams.title')}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)]">{t('teams.subtitle')}</p>
        </div>
        {staff && (
          <Button
            size="sm"
            onClick={() => {
              setTeamName('')
              setDivision('')
              setSeason('Voorjaar 2026')
              setClubId(clubs[0]?.id || '')
              setCaptainId(trainees[0]?.id || '')
              setTeamModalOpen(true)
            }}
          >
            <Plus className="w-4 h-4" /> {t('teams.newTeam')}
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary-600 border-t-transparent" />
        </div>
      ) : teams.length === 0 ? (
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-10 text-center text-sm text-[var(--color-text-tertiary)]">
          {t('teams.noTeams')}
        </div>
      ) : (
        <div className="space-y-6">
          {teams.map((team) => {
            const isCaptain = user?.id === team.captain_id
            return (
              <div
                key={team.id}
                className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden"
              >
                <div className="p-5 border-b border-[var(--color-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold">{team.name}</h2>
                      <Badge variant="info">{team.division}</Badge>
                      <Badge variant="default">{team.season}</Badge>
                    </div>
                    <p className="text-xs text-[var(--color-text-secondary)] mt-1">
                      {team.club_name || 'CIC Club'}
                      {team.captain_name ? ` • ${t('teams.captain')}: ${team.captain_name}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {staff && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setNewMemberId(
                              trainees.find((u) => !team.members.some((m) => m.user_id === u.id))?.id || '',
                            )
                            setMemberTeam(team)
                          }}
                        >
                          <UserPlus className="w-3.5 h-3.5" /> {t('teams.addMember')}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            setFixDate('')
                            setFixTime('10:00')
                            setFixOpponent('')
                            setFixHome('true')
                            setFixLocation(team.club_name || '')
                            setFixtureTeam(team)
                          }}
                        >
                          <Calendar className="w-3.5 h-3.5" /> {t('teams.addFixture')}
                        </Button>
                      </>
                    )}
                    {manager && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteTeam.mutateAsync(team.id)
                          toast.success(t('common.delete'))
                        }}
                        className="p-1.5 rounded-lg text-[var(--color-text-tertiary)] hover:text-red-500"
                        title={t('common.delete')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Roster Chips */}
                <div className="px-5 py-3 bg-[var(--color-surface-secondary)] border-b border-[var(--color-border)]">
                  <p className="text-xs font-semibold text-[var(--color-text-secondary)] flex items-center gap-1.5 mb-2">
                    <Users className="w-3.5 h-3.5" /> {t('teams.members')} ({team.members.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {team.members.map((m) => (
                      <span
                        key={m.user_id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-[var(--color-surface)] border border-[var(--color-border)]"
                      >
                        <span className="font-medium">{m.full_name}</span>
                        {m.role === 'captain' && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 font-semibold">
                            C
                          </span>
                        )}
                        {m.knltb_rating !== null && m.knltb_rating !== undefined && (
                          <span className="text-[var(--color-text-tertiary)]">({m.knltb_rating})</span>
                        )}
                        {staff && (
                          <button
                            type="button"
                            onClick={() => removeTeamMember.mutateAsync({ teamId: team.id, userId: m.user_id })}
                            className="text-[var(--color-text-tertiary)] hover:text-red-500"
                            title={t('common.delete')}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Fixtures */}
                <div className="p-5 space-y-3">
                  <h3 className="text-sm font-semibold">{t('teams.fixtures')}</h3>
                  {team.fixtures.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-tertiary)]">{t('teams.noFixtures')}</p>
                  ) : (
                    <div className="space-y-3">
                      {team.fixtures.map((f) => {
                        const myAvail = f.availability.find((a) => a.user_id === user?.id)?.status
                        const availCount = f.availability.filter((a) => a.status === 'available').length
                        const reserveCount = f.availability.filter((a) => a.status === 'reserve').length
                        return (
                          <div
                            key={f.id}
                            className="p-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-secondary)] space-y-2.5"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge variant={f.is_home ? 'success' : 'warning'}>
                                    {f.is_home ? t('teams.home') : t('teams.away')}
                                  </Badge>
                                  <span className="font-semibold text-sm">{team.name} vs {f.opponent_team}</span>
                                </div>
                                <p className="text-xs text-[var(--color-text-secondary)] mt-1 flex flex-wrap items-center gap-2">
                                  <span>{formatDate(f.match_date)} • {f.match_time}</span>
                                  {f.location && (
                                    <span className="inline-flex items-center gap-1">
                                      <MapPin className="w-3 h-3" /> {f.location}
                                    </span>
                                  )}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {f.status === 'completed' ? (
                                  <Badge variant="success">
                                    <Trophy className="w-3 h-3 mr-1" /> {t('teams.scoreLabel')}: {f.home_score} - {f.away_score}
                                  </Badge>
                                ) : (
                                  (staff || isCaptain) && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        setHomeScore('4')
                                        setAwayScore('2')
                                        setScoreFixture(f)
                                      }}
                                    >
                                      {t('teams.enterScore')}
                                    </Button>
                                  )
                                )}
                              </div>
                            </div>

                            {f.status === 'scheduled' && (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--color-border)]">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {(
                                    [
                                      { st: 'available', icon: Check, label: t('teams.available'), activeCls: 'bg-primary-600 text-white border-primary-600' },
                                      { st: 'reserve', icon: HelpCircle, label: t('teams.reserve'), activeCls: 'bg-amber-500 text-white border-amber-500' },
                                      { st: 'unavailable', icon: X, label: t('teams.unavailable'), activeCls: 'bg-red-600 text-white border-red-600' },
                                    ] as const
                                  ).map((opt) => (
                                    <button
                                      key={opt.st}
                                      type="button"
                                      onClick={async () => {
                                        await setFixtureAvailability.mutateAsync({
                                          fixtureId: f.id,
                                          status: opt.st,
                                        })
                                        toast.success(t('teams.availabilitySavedToast'))
                                      }}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                                        myAvail === opt.st
                                          ? opt.activeCls
                                          : 'bg-[var(--color-surface)] border-[var(--color-border)] hover:border-primary-400'
                                      }`}
                                    >
                                      <opt.icon className="w-3 h-3" /> {opt.label}
                                    </button>
                                  ))}
                                </div>
                                <span className="text-xs text-[var(--color-text-tertiary)]">
                                  {availCount} {t('teams.available').toLowerCase()} • {reserveCount} {t('teams.reserve').toLowerCase()}
                                </span>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Create Team Modal */}
      <Dialog open={teamModalOpen} onClose={() => setTeamModalOpen(false)} title={t('teams.newTeam')} size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await createTeam.mutateAsync({
                name: teamName.trim(),
                division: division.trim(),
                season: season.trim() || 'Voorjaar 2026',
                club_id: clubId || undefined,
                captain_id: captainId || undefined,
              })
              setTeamModalOpen(false)
              toast.success(t('teams.createdToast'))
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Input label={t('teams.teamName')} placeholder="Bijv. TC Amsterdam Dames 1" value={teamName} onChange={(e) => setTeamName(e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <Input label={t('teams.division')} placeholder="2e Klasse Zondag" value={division} onChange={(e) => setDivision(e.target.value)} required />
            <Input label={t('teams.season')} value={season} onChange={(e) => setSeason(e.target.value)} required />
          </div>
          {clubs.length > 0 && (
            <Select
              label={t('ladder.club')}
              value={clubId}
              onChange={(e) => setClubId(e.target.value)}
              options={clubs.map((c) => ({ value: c.id, label: c.name }))}
            />
          )}
          <Select
            label={t('teams.captain')}
            value={captainId}
            onChange={(e) => setCaptainId(e.target.value)}
            options={trainees.map((u) => ({ value: u.id, label: u.full_name }))}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTeamModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={createTeam.isPending}>{t('common.save')}</Button>
          </div>
        </form>
      </Dialog>

      {/* Add Member Modal */}
      <Dialog open={!!memberTeam} onClose={() => setMemberTeam(null)} title={t('teams.addMember')} size="sm">
        {memberTeam && (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!newMemberId) return
              await addTeamMember.mutateAsync({ teamId: memberTeam.id, user_id: newMemberId })
              setMemberTeam(null)
              toast.success(t('common.save'))
            }}
            className="space-y-4"
          >
            <Select
              label={t('common.player')}
              value={newMemberId}
              onChange={(e) => setNewMemberId(e.target.value)}
              options={trainees.map((u) => ({ value: u.id, label: u.full_name }))}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setMemberTeam(null)}>{t('common.cancel')}</Button>
              <Button type="submit" disabled={!newMemberId || addTeamMember.isPending}>{t('common.add')}</Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Add Fixture Modal */}
      <Dialog open={!!fixtureTeam} onClose={() => setFixtureTeam(null)} title={t('teams.addFixture')} size="sm">
        {fixtureTeam && (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                await createFixture.mutateAsync({
                  teamId: fixtureTeam.id,
                  data: {
                    match_date: fixDate,
                    match_time: fixTime,
                    opponent_team: fixOpponent.trim(),
                    is_home: fixHome === 'true',
                    location: fixLocation.trim() || undefined,
                  },
                })
                setFixtureTeam(null)
                toast.success(t('teams.fixtureAddedToast'))
              } catch (err: any) {
                toast.error(err.message)
              }
            }}
            className="space-y-4"
          >
            <Input label={t('teams.opponent')} placeholder="ALTC DDV 1" value={fixOpponent} onChange={(e) => setFixOpponent(e.target.value)} required />
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('common.date')} type="date" value={fixDate} onChange={(e) => setFixDate(e.target.value)} required />
              <Input label={t('common.time')} type="time" value={fixTime} onChange={(e) => setFixTime(e.target.value)} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Select
                label={t('teams.home')}
                value={fixHome}
                onChange={(e) => setFixHome(e.target.value)}
                options={[
                  { value: 'true', label: t('teams.home') },
                  { value: 'false', label: t('teams.away') },
                ]}
              />
              <Input label={t('teams.location')} value={fixLocation} onChange={(e) => setFixLocation(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setFixtureTeam(null)}>{t('common.cancel')}</Button>
              <Button type="submit" disabled={createFixture.isPending}>{t('common.save')}</Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Enter Score Modal */}
      <Dialog open={!!scoreFixture} onClose={() => setScoreFixture(null)} title={t('teams.enterScore')} size="sm">
        {scoreFixture && (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              await setFixtureScore.mutateAsync({
                fixtureId: scoreFixture.id,
                home_score: parseInt(homeScore, 10) || 0,
                away_score: parseInt(awayScore, 10) || 0,
              })
              setScoreFixture(null)
              toast.success(t('teams.scoreSavedToast'))
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('teams.homeScore')} type="number" min="0" value={homeScore} onChange={(e) => setHomeScore(e.target.value)} required />
              <Input label={t('teams.awayScore')} type="number" min="0" value={awayScore} onChange={(e) => setAwayScore(e.target.value)} required />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setScoreFixture(null)}>{t('common.cancel')}</Button>
              <Button type="submit" disabled={setFixtureScore.isPending}>{t('common.save')}</Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  )
}
