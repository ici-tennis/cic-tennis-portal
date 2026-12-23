import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { Button, Input, Select, Dialog, Badge } from '../components/ui'
import { VIPBadge } from '../components/VIPBadge'
import { MembershipApplications } from '../components/MembershipApplications'
import { getInitials, formatDate } from '../lib/utils'
import { Search, Edit2, Trash2, Key, UserPlus, Mail, Users } from 'lucide-react'
import { useClubs, useFamily, useFamilyMutations, useUserMutations, useUsers } from '../hooks/useApiData'
import type { User, UserRole, VIPTier, PaymentMethod } from '../types'

const ROLE_OPTIONS = [
  { value: 'trainee', label: 'Speler' },
  { value: 'coach', label: 'Coach' },
  { value: 'manager', label: 'Manager' },
  { value: 'owner', label: 'Eigenaar' },
]

const VIP_OPTIONS = [
  { value: 'standard', label: 'Standaard' },
  { value: 'priority', label: 'Priority' },
  { value: 'gold', label: 'Gold' },
  { value: 'platinum', label: 'Platinum' },
]

function getRoleBadge(role: UserRole) {
  const map: Record<UserRole, { label: string; variant: 'default' | 'success' | 'warning' | 'danger' | 'info' }> = {
    trainee: { label: 'Speler', variant: 'default' },
    coach: { label: 'Coach', variant: 'info' },
    manager: { label: 'Manager', variant: 'warning' },
    owner: { label: 'Eigenaar', variant: 'danger' },
    beta_tester: { label: 'Beta', variant: 'success' },
  }
  return map[role]
}

export default function UserManagementPage() {
  const { t } = useTranslation()
  const { user: currentUser } = useAuth()
  const toast = useToast()

  const { data: users = [] } = useUsers()
  const { data: clubs = [] } = useClubs()
  const { data: familyData } = useFamily()
  const { createUser, updateUserRecord, deleteUser, adminResetPassword } = useUserMutations()
  const { linkFamily, unlinkFamily } = useFamilyMutations()

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<string>('all')
  const [showFamilyDialog, setShowFamilyDialog] = useState(false)
  const [familyParentId, setFamilyParentId] = useState('')
  const [familyChildId, setFamilyChildId] = useState('')
  const [showEditDialog, setShowEditDialog] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [showInviteDialog, setShowInviteDialog] = useState(false)
  const [showResetDialog, setShowResetDialog] = useState(false)
  const [selectedUser, setSelectedUser] = useState<User | null>(null)
  const [generatedResetLink, setGeneratedResetLink] = useState<string | null>(null)

  const [editName, setEditName] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editRole, setEditRole] = useState<string>('trainee')
  const [editVip, setEditVip] = useState<string>('standard')
  const [editIsActive, setEditIsActive] = useState(true)
  const [editPaymentMethods, setEditPaymentMethods] = useState<PaymentMethod[]>(['sepa'])
  const [editClubIds, setEditClubIds] = useState<string[]>([])

  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('trainee')
  const [inviteClubIds, setInviteClubIds] = useState<string[]>(['1'])

  const isCurrentOwner = currentUser?.role === 'owner'
  const availableRoleOptions = isCurrentOwner
    ? ROLE_OPTIONS
    : ROLE_OPTIONS.filter((r) => r.value !== 'owner')

  const getClubNames = (ids: string[] = []) =>
    ids.map((id) => clubs.find((c) => c.id === id)?.name || id).join(', ')

  const filtered = users.filter((u) => {
    const matchSearch =
      u.full_name.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase())
    const matchRole = roleFilter === 'all' || u.role === roleFilter
    return matchSearch && matchRole
  })

  const handleEdit = (u: User) => {
    setSelectedUser(u)
    setEditName(u.full_name)
    setEditEmail(u.email)
    setEditRole(u.role)
    setEditVip(u.vip_tier)
    setEditIsActive(u.is_active !== false)
    setEditPaymentMethods(u.allowed_payment_methods ?? ['sepa'])
    setEditClubIds(u.club_ids ?? [])
    setShowEditDialog(true)
  }

  const handleSaveEdit = async () => {
    if (!selectedUser) return
    try {
      await updateUserRecord.mutateAsync({
        id: selectedUser.id,
        data: {
          full_name: editName,
          email: editEmail,
          role: editRole as UserRole,
          vip_tier: editVip as VIPTier,
          is_active: editIsActive,
          club_ids: editClubIds,
          allowed_payment_methods: editPaymentMethods,
        },
      })
      setShowEditDialog(false)
      toast.success(`${t('userManagement.userUpdated')}: ${editName}`)
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const handleDelete = (u: User) => {
    setSelectedUser(u)
    setShowDeleteDialog(true)
  }

  const handleConfirmDelete = async () => {
    if (!selectedUser) return
    try {
      await deleteUser.mutateAsync(selectedUser.id)
      setShowDeleteDialog(false)
      toast.success(`${t('userManagement.userDeleted')}: ${selectedUser.full_name}`)
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const handleResetPassword = (u: User) => {
    setSelectedUser(u)
    setGeneratedResetLink(null)
    setShowResetDialog(true)
  }

  const handleConfirmReset = async () => {
    if (!selectedUser) return
    try {
      const res = await adminResetPassword.mutateAsync(selectedUser.id)
      setGeneratedResetLink(res.resetLink)
      toast.success(`${t('userManagement.passwordResetSent')} ${selectedUser.email}`)
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const handleInvite = async () => {
    if (!inviteEmail) return
    if (users.some((u) => u.email.toLowerCase() === inviteEmail.toLowerCase())) {
      toast.error(t('userManagement.duplicateEmail'))
      return
    }
    try {
      await createUser.mutateAsync({
        email: inviteEmail,
        full_name: inviteEmail.split('@')[0],
        role: inviteRole as UserRole,
        vip_tier: 'standard',
        is_active: true,
        club_ids: inviteClubIds,
      })
      setShowInviteDialog(false)
      setInviteEmail('')
      setInviteRole('trainee')
      setInviteClubIds(clubs[0] ? [clubs[0].id] : [])
      toast.success(`${t('userManagement.inviteSent')} ${inviteEmail}`)
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t('userManagement.title')}</h1>
          <p className="text-sm text-[var(--color-text-secondary)]">{t('userManagement.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setShowFamilyDialog(true)}>
            <Users className="w-4 h-4" /> {t('family.linkAction')}
          </Button>
          <Button onClick={() => setShowInviteDialog(true)}><UserPlus className="w-4 h-4" /> {t('userManagement.inviteUser')}</Button>
        </div>
      </div>

      <MembershipApplications />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)] w-4 h-4" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('userManagement.searchUsers')}
            aria-label={t('userManagement.searchUsers')}
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
        <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} options={[{ value: 'all', label: t('common.allRoles') }, ...ROLE_OPTIONS]} />
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 text-center">
          <p className="text-2xl font-bold">{users.length}</p>
          <p className="text-xs text-[var(--color-text-tertiary)]">{t('userManagement.totalUsers')}</p>
        </div>
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 text-center">
          <p className="text-2xl font-bold">{users.filter((u) => u.is_active !== false).length}</p>
          <p className="text-xs text-[var(--color-text-tertiary)]">{t('userManagement.activeUsers')}</p>
        </div>
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 text-center">
          <p className="text-2xl font-bold">{users.filter((u) => u.role === 'coach').length}</p>
          <p className="text-xs text-[var(--color-text-tertiary)]">{t('userManagement.coaches')}</p>
        </div>
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 text-center">
          <p className="text-2xl font-bold">{users.filter((u) => u.vip_tier !== 'standard').length}</p>
          <p className="text-xs text-[var(--color-text-tertiary)]">{t('userManagement.vipMembers')}</p>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="bg-[var(--color-surface-secondary)]">
              <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)]">{t('userManagement.userName')}</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)]">{t('userManagement.userRole')}</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)] hidden md:table-cell">{t('userManagement.userVip')}</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)] hidden lg:table-cell">{t('userManagement.userClub')}</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)]">{t('userManagement.userStatus')}</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-tertiary)] hidden lg:table-cell">{t('common.lastLogin')}</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-[var(--color-text-tertiary)]">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {filtered.map((u) => {
              const roleBadge = getRoleBadge(u.role)
              const active = u.is_active !== false
              const canManageTarget = isCurrentOwner || u.role !== 'owner'
              const canDeleteTarget = canManageTarget && u.id !== currentUser?.id
              return (
                <tr key={u.id} className="hover:bg-[var(--color-surface-secondary)] transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-xs font-bold text-primary-700 dark:text-primary-400">
                        {getInitials(u.full_name)}
                      </div>
                      <div>
                        <p className="text-sm font-medium">{u.full_name}</p>
                        <p className="text-xs text-[var(--color-text-tertiary)]">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3"><Badge variant={roleBadge.variant}>{roleBadge.label}</Badge></td>
                  <td className="px-4 py-3 hidden md:table-cell"><VIPBadge tier={u.vip_tier} /></td>
                  <td className="px-4 py-3 text-sm hidden lg:table-cell">{getClubNames(u.club_ids)}</td>
                  <td className="px-4 py-3">
                    <Badge variant={active ? 'success' : 'default'}>{active ? t('common.active') : t('common.inactive')}</Badge>
                  </td>
                  <td className="px-4 py-3 text-sm text-[var(--color-text-secondary)] hidden lg:table-cell">
                    {u.last_login ? formatDate(u.last_login) : '-'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      {canManageTarget && (
                        <>
                          <button onClick={() => handleEdit(u)} className="p-1.5 rounded-lg hover:bg-[var(--color-surface-secondary)]" title="Bewerken">
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleResetPassword(u)} className="p-1.5 rounded-lg hover:bg-[var(--color-surface-secondary)]" title="Wachtwoord resetten">
                            <Key className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      {canDeleteTarget && (
                        <button onClick={() => handleDelete(u)} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-red-600" title="Verwijderen">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Edit Dialog */}
      <Dialog open={showEditDialog} onClose={() => setShowEditDialog(false)} title={t('userManagement.editUser')} size="sm">
        {selectedUser && (
          <div className="space-y-4">
            <Input label={t('userManagement.userName')} value={editName} onChange={(e) => setEditName(e.target.value)} />
            <Input label={t('userManagement.userEmail')} value={editEmail} onChange={(e) => setEditEmail(e.target.value)} type="email" />
            <Select label={t('userManagement.userRole')} value={editRole} onChange={(e) => setEditRole(e.target.value)} options={availableRoleOptions} />
            <Select label={t('userManagement.userVip')} value={editVip} onChange={(e) => setEditVip(e.target.value)} options={VIP_OPTIONS} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="rounded" checked={editIsActive} onChange={(e) => setEditIsActive(e.target.checked)} />
              {t('common.active')}
            </label>
            <div>
              <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-2">{t('userManagement.allowedPaymentMethods')}</label>
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="rounded"
                    checked={editPaymentMethods.includes('sepa')}
                    onChange={(e) => setEditPaymentMethods((prev) => (e.target.checked ? [...prev.filter((m) => m !== 'sepa'), 'sepa'] : prev.filter((m) => m !== 'sepa')))}
                  />
                  SEPA {t('billing.directDebit', 'Incasso')}
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="rounded"
                    checked={editPaymentMethods.includes('wero')}
                    onChange={(e) => setEditPaymentMethods((prev) => (e.target.checked ? [...prev.filter((m) => m !== 'wero'), 'wero'] : prev.filter((m) => m !== 'wero')))}
                  />
                  Wero {t('billing.instantPayment', 'Instant betaling')}
                </label>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-2">{t('userManagement.assignedClubs')}</label>
              <div className="space-y-2">
                {clubs.map((club) => (
                  <label key={club.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={editClubIds.includes(club.id)}
                      onChange={(e) => setEditClubIds((prev) => (e.target.checked ? [...prev, club.id] : prev.filter((id) => id !== club.id)))}
                    />
                    {club.name}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setShowEditDialog(false)}>{t('common.cancel')}</Button>
              <Button onClick={handleSaveEdit} disabled={updateUserRecord.isPending}>{t('common.save')}</Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={showDeleteDialog} onClose={() => setShowDeleteDialog(false)} title={t('userManagement.deleteUser')} size="sm">
        {selectedUser && (
          <div className="space-y-4">
            <p className="text-sm">{t('userManagement.deleteUserConfirmMsg')}</p>
            <div className="p-3 bg-red-50 dark:bg-red-900/20 rounded-lg border border-red-200 dark:border-red-800">
              <p className="text-sm font-medium text-red-700 dark:text-red-400">{selectedUser.full_name} ({selectedUser.email})</p>
              <p className="text-xs text-red-600 dark:text-red-300 mt-1">{t('userManagement.deleteWarning')}</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setShowDeleteDialog(false)}>{t('common.cancel')}</Button>
              <Button variant="danger" onClick={handleConfirmDelete}>{t('common.delete')}</Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={showResetDialog} onClose={() => setShowResetDialog(false)} title={t('userManagement.resetPassword')} size="sm">
        {selectedUser && (
          <div className="space-y-4">
            <p className="text-sm">{t('userManagement.passwordResetMessage')} <strong>{selectedUser.email}</strong>.</p>
            {generatedResetLink && (
              <div className="p-3 rounded-lg bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 text-xs break-all">
                <p className="font-semibold mb-1 text-primary-700 dark:text-primary-400">Reset-link gegenereerd:</p>
                <code>{window.location.origin}{generatedResetLink}</code>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setShowResetDialog(false)}>{t('common.close')}</Button>
              {!generatedResetLink && (
                <Button onClick={handleConfirmReset}><Mail className="w-4 h-4" /> {t('userManagement.sendResetLink')}</Button>
              )}
            </div>
          </div>
        )}
      </Dialog>

      {/* Invite Dialog */}
      <Dialog open={showInviteDialog} onClose={() => setShowInviteDialog(false)} title={t('userManagement.inviteUser')} size="sm">
        <div className="space-y-4">
          <Input label={t('userManagement.userEmail')} placeholder="user@example.nl" type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
          <Select label={t('userManagement.userRole')} value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} options={availableRoleOptions} />
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-2">{t('userManagement.assignedClubs')}</label>
            <div className="space-y-2">
              {clubs.map((club) => (
                <label key={club.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="rounded"
                    checked={inviteClubIds.includes(club.id)}
                    onChange={(e) => setInviteClubIds((prev) => (e.target.checked ? [...prev, club.id] : prev.filter((id) => id !== club.id)))}
                  />
                  {club.name}
                </label>
              ))}
            </div>
          </div>
          <p className="text-xs text-[var(--color-text-tertiary)]">{t('userManagement.inviteDescription')}</p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setShowInviteDialog(false)}>{t('common.cancel')}</Button>
            <Button onClick={handleInvite}><Mail className="w-4 h-4" /> {t('userManagement.sendInvite')}</Button>
          </div>
        </div>
      </Dialog>

      {/* Family Link Dialog */}
      <Dialog open={showFamilyDialog} onClose={() => setShowFamilyDialog(false)} title={t('family.linkAction')} size="md">
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!familyParentId || !familyChildId) return
              try {
                await linkFamily.mutateAsync({
                  parent_id: familyParentId,
                  child_id: familyChildId,
                  relationship: 'parent',
                })
                setFamilyParentId('')
                setFamilyChildId('')
                toast.success(t('family.linkedToast'))
              } catch (err: any) {
                toast.error(err.message)
              }
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label={t('family.parentLabel')}
                value={familyParentId}
                onChange={(e) => setFamilyParentId(e.target.value)}
                options={[
                  { value: '', label: `${t('family.parentLabel')}...` },
                  ...users.filter((u) => u.role === 'trainee').map((u) => ({ value: u.id, label: u.full_name })),
                ]}
              />
              <Select
                label={t('family.childLabel')}
                value={familyChildId}
                onChange={(e) => setFamilyChildId(e.target.value)}
                options={[
                  { value: '', label: `${t('family.childLabel')}...` },
                  ...users.filter((u) => u.role === 'trainee' && u.id !== familyParentId).map((u) => ({ value: u.id, label: u.full_name })),
                ]}
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={!familyParentId || !familyChildId || linkFamily.isPending}>
                <UserPlus className="w-4 h-4" /> {t('family.linkAction')}
              </Button>
            </div>
          </form>

          <div className="border-t border-[var(--color-border)] pt-4 space-y-2">
            {(familyData?.links ?? []).length === 0 ? (
              <p className="text-sm text-[var(--color-text-tertiary)]">{t('family.noMembers')}</p>
            ) : (
              (familyData?.links ?? []).map((link) => (
                <div
                  key={`${link.parent_id}-${link.child_id}`}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--color-surface-secondary)] text-sm"
                >
                  <div>
                    <span className="font-medium">{link.parent_name || link.parent_id}</span>
                    <span className="text-[var(--color-text-tertiary)] mx-2">→</span>
                    <span className="font-medium">{link.child_name || link.child_id}</span>
                    <span className="ml-2"><Badge variant="default">{link.relationship}</Badge></span>
                  </div>
                  <button
                    onClick={async () => {
                      try {
                        await unlinkFamily.mutateAsync({ parentId: link.parent_id, childId: link.child_id })
                        toast.success(t('family.unlinkedToast'))
                      } catch (err: any) {
                        toast.error(err.message)
                      }
                    }}
                    className="p-1.5 rounded-lg text-[var(--color-text-tertiary)] hover:text-red-500"
                    title={t('common.delete')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </Dialog>
    </div>
  )
}
