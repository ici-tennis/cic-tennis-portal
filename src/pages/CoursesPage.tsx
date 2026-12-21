import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { isManager, formatCurrency } from '../lib/utils'
import { DaySelector } from '../components/DaySelector'
import { Dialog, Button, Input, Select, Textarea, Badge } from '../components/ui'
import { Plus, Edit2, Trash2, ShoppingCart, BookOpen, Clock, Calendar, Crown, Loader2, Tag } from 'lucide-react'
import {
  useClubs,
  usePackageMutations,
  usePackages,
  usePaymentMethods,
  usePromoCodes,
  usePromoMutations,
} from '../hooks/useApiData'
import type { Package, PackageType, VIPTier, PaymentMethod } from '../types'

const TIER_RANK: Record<string, number> = { standard: 0, bronze: 1, silver: 2, gold: 3 }

export default function CoursesPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const { data: packages = [] } = usePackages()
  const { data: clubs = [] } = useClubs()
  const { data: userPaymentMethods = {} } = usePaymentMethods()
  const { createPackage, updatePackage, deletePackage, purchasePackage } = usePackageMutations()
  const manager = user ? isManager(user.role) : false
  const { data: promoCodes = [] } = usePromoCodes(manager)
  const { createPromoCode, deletePromoCode, validatePromoCode } = usePromoMutations()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [editing, setEditing] = useState<Package | null>(null)
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [paymentMethodDialog, setPaymentMethodDialog] = useState<Package | null>(null)
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethod>('sepa')
  const [promoInput, setPromoInput] = useState('')
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string
    discount_amount: number
    final_price: number
  } | null>(null)
  const [promoDialogOpen, setPromoDialogOpen] = useState(false)
  const [newPromoCode, setNewPromoCode] = useState('')
  const [newPromoType, setNewPromoType] = useState<'percent' | 'fixed'>('percent')
  const [newPromoValue, setNewPromoValue] = useState('15')
  const [newPromoMaxUses, setNewPromoMaxUses] = useState('50')

  const allowedMethods: PaymentMethod[] = user
    ? (userPaymentMethods[user.id] ?? user.allowed_payment_methods ?? ['sepa'])
    : ['sepa']
  const userClubIds = user?.club_ids ?? []
  const isOwner = user?.role === 'owner'
  const visiblePackages =
    isOwner || userClubIds.length === 0
      ? packages
      : packages.filter((p) => !p.club_id || userClubIds.includes(p.club_id))

  const [form, setForm] = useState({
    name: '',
    description: '',
    price: '',
    lessons: '',
    validity_days: '',
    lesson_duration: '60',
    available_days: [] as string[],
    package_type: 'one_time' as PackageType,
    vip_tier_required: '',
    vip_tier_upgrade: '',
    club_id: '',
    no_membership: false,
  })

  const handlePurchase = async (pkg: Package, method: PaymentMethod) => {
    if (!user) return
    const codeToUse = appliedPromo?.code
    setPaymentMethodDialog(null)
    setAppliedPromo(null)
    setPromoInput('')
    setProcessingId(pkg.id)
    try {
      const res = await purchasePackage.mutateAsync({
        package_id: pkg.id,
        payment_method: method,
        ...(codeToUse ? { promo_code: codeToUse } : {}),
      })
      toast.success(
        `${pkg.name} ${t('courses.purchaseSuccess')} (${method === 'wero' ? 'Wero' : 'SEPA'}) — ${t('billing.invoiceNumber', 'Factuur')}: ${res.invoice.invoice_number}${res.upgradedVipTier ? ` • VIP: ${res.upgradedVipTier}` : ''}`,
      )
    } catch (err: any) {
      toast.error(err.message || t('courses.paymentFailed', 'Betaling mislukt'))
    } finally {
      setProcessingId(null)
    }
  }

  const openCreate = () => {
    setEditing(null)
    setForm({
      name: '',
      description: '',
      price: '',
      lessons: '',
      validity_days: '',
      lesson_duration: '60',
      available_days: [],
      package_type: 'one_time',
      vip_tier_required: '',
      vip_tier_upgrade: '',
      club_id: '',
      no_membership: false,
    })
    setDialogOpen(true)
  }

  const openEdit = (pkg: Package) => {
    setEditing(pkg)
    setForm({
      name: pkg.name,
      description: pkg.description,
      price: String(pkg.price),
      lessons: String(pkg.lessons),
      validity_days: String(pkg.validity_days),
      lesson_duration: String(pkg.lesson_duration),
      available_days: pkg.available_days,
      package_type: pkg.package_type,
      vip_tier_required: pkg.vip_tier_required || '',
      vip_tier_upgrade: pkg.vip_tier_upgrade || '',
      club_id: pkg.club_id || '',
      no_membership: Boolean(pkg.no_membership),
    })
    setDialogOpen(true)
  }

  const handleDelete = async (id: string) => {
    try {
      await deletePackage.mutateAsync(id)
      setDeleteConfirm(null)
      toast.success(t('common.delete'))
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t('courses.title')}</h1>
          <p className="text-sm text-[var(--color-text-secondary)]">{t('courses.subtitle')}</p>
        </div>
        {manager && (
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setPromoDialogOpen(true)} size="sm">
              <Tag className="w-4 h-4" /> {t('promo.manageBtn')}
            </Button>
            <Button onClick={openCreate} size="sm">
              <Plus className="w-4 h-4" /> {t('courses.createPackage')}
            </Button>
          </div>
        )}
      </div>

      {visiblePackages.length === 0 ? (
        <div className="text-center py-12 text-[var(--color-text-tertiary)]"><p>{t('courses.noPackages')}</p></div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visiblePackages.map((pkg) => {
            const tierLocked =
              Boolean(pkg.vip_tier_required) &&
              (TIER_RANK[user?.vip_tier || 'standard'] ?? 0) < (TIER_RANK[pkg.vip_tier_required!] ?? 0)
            return (
              <div key={pkg.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden hover:shadow-lg transition-shadow flex flex-col">
                <div className="bg-gradient-to-r from-primary-500 to-primary-600 p-5 text-white">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-lg font-bold">{pkg.name}</h3>
                      {pkg.club_id && <p className="text-xs opacity-80 mt-0.5">{clubs.find((c) => c.id === pkg.club_id)?.name}</p>}
                      <p className="text-3xl font-bold mt-1">{formatCurrency(pkg.price)}</p>
                      {pkg.package_type === 'recurring' && <p className="text-xs opacity-80 mt-0.5">/ {t('courses.month')}</p>}
                    </div>
                    {pkg.vip_tier_upgrade && (
                      <div className="bg-white/20 rounded-full px-2.5 py-1 text-xs font-medium flex items-center gap-1">
                        <Crown className="w-3.5 h-3.5" /> {pkg.vip_tier_upgrade}
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col">
                  <p className="text-sm text-[var(--color-text-secondary)] mb-4">{pkg.description}</p>

                  <div className="space-y-2.5 mb-5 flex-1">
                    <div className="flex items-center gap-2 text-sm">
                      <BookOpen className="w-4 h-4 text-primary-500" />
                      <span>{pkg.lessons} {t('courses.lessons')}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <Clock className="w-4 h-4 text-primary-500" />
                      <span>{pkg.lesson_duration} {t('courses.minutes')} {t('courses.perLesson')}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <Calendar className="w-4 h-4 text-primary-500" />
                      <span>{pkg.validity_days} {t('courses.days')} {t('courses.valid')}</span>
                    </div>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {pkg.available_days.map((day) => (
                        <span key={day} className="px-2 py-0.5 rounded bg-[var(--color-surface-tertiary)] text-xs font-medium">{day}</span>
                      ))}
                    </div>
                    {pkg.no_membership && (
                      <div className="inline-flex items-center px-2 py-0.5 rounded bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 text-xs font-medium mt-2">{t('courses.noMembership')}</div>
                    )}
                    {pkg.vip_tier_required && (
                      <div className="flex items-center gap-1 text-xs text-amber-600 mt-2">
                        <Crown className="w-3.5 h-3.5" /> {t('courses.vipRequired')}: {pkg.vip_tier_required}
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <Button
                      className="flex-1"
                      disabled={processingId === pkg.id || tierLocked}
                      onClick={async () => {
                        if (!user) return
                        if (allowedMethods.length > 1) {
                          setSelectedPaymentMethod(allowedMethods[0])
                          setPaymentMethodDialog(pkg)
                          return
                        }
                        await handlePurchase(pkg, allowedMethods[0] ?? 'sepa')
                      }}
                    >
                      {processingId === pkg.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShoppingCart className="w-4 h-4" />}{' '}
                      {processingId === pkg.id ? t('courses.processing', 'Verwerken...') : t('courses.buyPackage')}
                    </Button>
                    {manager && (
                      <>
                        <Button variant="ghost" size="sm" onClick={() => openEdit(pkg)}><Edit2 className="w-4 h-4" /></Button>
                        <Button variant="ghost" size="sm" onClick={() => setDeleteConfirm(pkg.id)} className="text-red-500 hover:text-red-600"><Trash2 className="w-4 h-4" /></Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Create/Edit Package Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} title={editing ? t('courses.editPackage') : t('courses.createPackage')} size="lg">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const payload: Partial<Package> = {
              name: form.name,
              description: form.description,
              price: parseFloat(form.price) || 0,
              lessons: parseInt(form.lessons, 10) || 0,
              validity_days: parseInt(form.validity_days, 10) || 0,
              lesson_duration: parseInt(form.lesson_duration, 10) || 60,
              available_days: form.available_days,
              available_times: editing?.available_times || [],
              package_type: form.package_type,
              vip_tier_required: (form.vip_tier_required || undefined) as VIPTier | undefined,
              vip_tier_upgrade: (form.vip_tier_upgrade || undefined) as VIPTier | undefined,
              club_id: form.club_id || undefined,
              no_membership: form.no_membership,
              active: true,
            }
            try {
              if (editing) {
                await updatePackage.mutateAsync({ id: editing.id, data: payload })
                toast.success(`"${form.name}" ${t('courses.updated')}`)
              } else {
                await createPackage.mutateAsync(payload)
                toast.success(`"${form.name}" ${t('courses.created')}`)
              }
              setDialogOpen(false)
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Input label={t('common.name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <Textarea label={t('common.description')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <Select label={t('courses.club', 'Club')} value={form.club_id} onChange={(e) => setForm({ ...form, club_id: e.target.value })} options={[{ value: '', label: t('common.selectClub', 'Selecteer club') }, ...clubs.map((c) => ({ value: c.id, label: c.name }))]} />
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <Input label={`${t('courses.price')} (€)`} type="number" min="1" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />
            <Input label={t('courses.lessons')} type="number" min="1" value={form.lessons} onChange={(e) => setForm({ ...form, lessons: e.target.value })} required />
            <Input label={`${t('courses.validity')} (${t('courses.days')})`} type="number" min="1" value={form.validity_days} onChange={(e) => setForm({ ...form, validity_days: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select label={`${t('courses.lessonDuration')} (min)`} value={form.lesson_duration} onChange={(e) => setForm({ ...form, lesson_duration: e.target.value })} options={[{ value: '30', label: '30' }, { value: '60', label: '60' }, { value: '90', label: '90' }, { value: '120', label: '120' }]} />
            <Select label={t('courses.packageType')} value={form.package_type} onChange={(e) => setForm({ ...form, package_type: e.target.value as 'one_time' | 'recurring' })} options={[{ value: 'one_time', label: t('courses.oneTime') }, { value: 'recurring', label: t('courses.recurring') }]} />
          </div>
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-2">{t('courses.availableDays')}</label>
            <DaySelector selected={form.available_days} onChange={(days) => setForm({ ...form, available_days: days })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select label={t('courses.vipRequired')} value={form.vip_tier_required} onChange={(e) => setForm({ ...form, vip_tier_required: e.target.value })} options={[{ value: '', label: t('common.none') }, { value: 'bronze', label: 'Bronze' }, { value: 'silver', label: 'Silver' }, { value: 'gold', label: 'Gold' }]} />
            <Select label={t('courses.vipUpgrade')} value={form.vip_tier_upgrade} onChange={(e) => setForm({ ...form, vip_tier_upgrade: e.target.value })} options={[{ value: '', label: t('common.none') }, { value: 'bronze', label: 'Bronze' }, { value: 'silver', label: 'Silver' }, { value: 'gold', label: 'Gold' }]} />
          </div>
          <label className="flex items-start gap-3 p-3 rounded-lg border border-[var(--color-border)] cursor-pointer">
            <input type="checkbox" className="mt-0.5 w-4 h-4 accent-primary-500" checked={form.no_membership} onChange={(e) => setForm({ ...form, no_membership: e.target.checked })} />
            <span>
              <span className="block text-sm font-medium">{t('courses.noMembership')}</span>
              <span className="block text-xs text-[var(--color-text-tertiary)]">{t('courses.noMembershipHint')}</span>
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setDialogOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title={t('courses.deletePackage')} size="sm">
        <p className="text-sm text-[var(--color-text-secondary)] mb-4">{t('courses.deleteConfirm')}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteConfirm(null)}>{t('common.cancel')}</Button>
          <Button variant="danger" onClick={() => deleteConfirm && handleDelete(deleteConfirm)}>{t('common.delete')}</Button>
        </div>
      </Dialog>

      {/* Payment Method Selection Dialog */}
      <Dialog
        open={!!paymentMethodDialog}
        onClose={() => {
          setPaymentMethodDialog(null)
          setAppliedPromo(null)
          setPromoInput('')
        }}
        title={t('billing.choosePaymentMethod', 'Kies betaalmethode')}
        size="sm"
      >
        {paymentMethodDialog && (
          <div className="space-y-4">
            <div className="text-sm text-[var(--color-text-secondary)]">
              <span className="font-medium text-[var(--color-text-primary)]">{paymentMethodDialog.name}</span> —{' '}
              {appliedPromo ? (
                <span>
                  <span className="line-through opacity-60 mr-1.5">{formatCurrency(paymentMethodDialog.price)}</span>
                  <strong className="text-primary-600">{formatCurrency(appliedPromo.final_price)}</strong>
                </span>
              ) : (
                formatCurrency(paymentMethodDialog.price)
              )}
            </div>

            {/* Promo code apply bar */}
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Input
                  label={t('promo.codeLabel')}
                  placeholder={t('promo.codePlaceholder')}
                  value={promoInput}
                  onChange={(e) => {
                    setPromoInput(e.target.value.toUpperCase())
                    if (appliedPromo) setAppliedPromo(null)
                  }}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={!promoInput.trim() || validatePromoCode.isPending}
                onClick={async () => {
                  try {
                    const res = await validatePromoCode.mutateAsync({
                      code: promoInput.trim(),
                      package_id: paymentMethodDialog.id,
                    })
                    setAppliedPromo({
                      code: res.code,
                      discount_amount: res.discount_amount,
                      final_price: res.final_price,
                    })
                    toast.success(`${t('promo.appliedLabel')}: -${formatCurrency(res.discount_amount)}`)
                  } catch (err: any) {
                    setAppliedPromo(null)
                    toast.error(err.message)
                  }
                }}
              >
                {t('promo.applyBtn')}
              </Button>
            </div>
            {appliedPromo && (
              <p className="text-xs text-primary-600 font-medium">
                {appliedPromo.code}: -{formatCurrency(appliedPromo.discount_amount)} ({t('promo.finalPrice')}: {formatCurrency(appliedPromo.final_price)})
              </p>
            )}

            <div className="space-y-2">
              {allowedMethods.includes('sepa') && (
                <label className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${selectedPaymentMethod === 'sepa' ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20' : 'border-[var(--color-border)] hover:bg-[var(--color-surface-secondary)]'}`}>
                  <input type="radio" name="payment" value="sepa" checked={selectedPaymentMethod === 'sepa'} onChange={() => setSelectedPaymentMethod('sepa')} className="accent-primary-600" />
                  <div>
                    <p className="text-sm font-medium">SEPA {t('billing.directDebit', 'Incasso')}</p>
                    <p className="text-xs text-[var(--color-text-tertiary)]">{t('billing.sepaDescription', 'Automatische incasso via bankrekeningnummer')}</p>
                  </div>
                </label>
              )}
              {allowedMethods.includes('wero') && (
                <label className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${selectedPaymentMethod === 'wero' ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20' : 'border-[var(--color-border)] hover:bg-[var(--color-surface-secondary)]'}`}>
                  <input type="radio" name="payment" value="wero" checked={selectedPaymentMethod === 'wero'} onChange={() => setSelectedPaymentMethod('wero')} className="accent-primary-600" />
                  <div>
                    <p className="text-sm font-medium">Wero</p>
                    <p className="text-xs text-[var(--color-text-tertiary)]">{t('billing.weroDescription', 'Europese instant betalingen via je telefoonnummer')}</p>
                  </div>
                </label>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => { setPaymentMethodDialog(null); setAppliedPromo(null); setPromoInput('') }}>{t('common.cancel')}</Button>
              <Button onClick={() => handlePurchase(paymentMethodDialog, selectedPaymentMethod)}>
                <ShoppingCart className="w-4 h-4" /> {t('billing.payNow', 'Nu betalen')}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Manager Promo Codes Dialog */}
      <Dialog open={promoDialogOpen} onClose={() => setPromoDialogOpen(false)} title={t('promo.title')} size="md">
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                await createPromoCode.mutateAsync({
                  code: newPromoCode.trim().toUpperCase(),
                  discount_type: newPromoType,
                  discount_value: parseFloat(newPromoValue) || 10,
                  max_uses: newPromoMaxUses ? parseInt(newPromoMaxUses, 10) : undefined,
                })
                setNewPromoCode('')
                toast.success(t('promo.createdToast'))
              } catch (err: any) {
                toast.error(err.message)
              }
            }}
            className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end"
          >
            <Input
              label={t('promo.codeLabel')}
              placeholder={t('promo.codePlaceholder')}
              value={newPromoCode}
              onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
              required
            />
            <Select
              label={t('promo.discountType')}
              value={newPromoType}
              onChange={(e) => setNewPromoType(e.target.value as 'percent' | 'fixed')}
              options={[
                { value: 'percent', label: t('promo.percentType') },
                { value: 'fixed', label: t('promo.fixedType') },
              ]}
            />
            <Input
              label={t('promo.valueLabel')}
              type="number"
              min="1"
              step="0.5"
              value={newPromoValue}
              onChange={(e) => setNewPromoValue(e.target.value)}
              required
            />
            <Input
              label={t('promo.maxUses')}
              type="number"
              min="1"
              value={newPromoMaxUses}
              onChange={(e) => setNewPromoMaxUses(e.target.value)}
            />
            <div className="col-span-2 sm:col-span-4 flex justify-end">
              <Button type="submit" size="sm" disabled={createPromoCode.isPending}>
                <Plus className="w-4 h-4" /> {t('common.add')}
              </Button>
            </div>
          </form>

          <div className="border-t border-[var(--color-border)] pt-3 space-y-2 max-h-72 overflow-y-auto">
            {promoCodes.length === 0 ? (
              <p className="text-sm text-[var(--color-text-tertiary)]">{t('promo.empty')}</p>
            ) : (
              promoCodes.map((pc) => (
                <div key={pc.id} className="flex items-center justify-between p-3 rounded-lg bg-[var(--color-surface-secondary)] text-sm">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-primary-600">{pc.code}</span>
                    <Badge variant="info">
                      {pc.discount_type === 'percent' ? `${pc.discount_value}%` : formatCurrency(pc.discount_value)}
                    </Badge>
                    <span className="text-xs text-[var(--color-text-tertiary)]">
                      {t('promo.usesLabel')}: {pc.uses_count}{pc.max_uses ? ` / ${pc.max_uses}` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deletePromoCode.mutateAsync(pc.id)
                      toast.success(t('promo.deletedToast'))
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
