import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { isManager, formatCurrency } from '../lib/utils'
import { DaySelector } from '../components/DaySelector'
import { Dialog, Button, Input, Select, Textarea, Badge } from '../components/ui'
import { Plus, Edit2, Trash2, ShoppingCart, BookOpen, Clock, Calendar, Crown, Loader2, Tag, Users, MapPin, Home, Hash, CalendarDays, User } from 'lucide-react'
import {
  useClubs,
  usePackageMutations,
  usePackages,
  usePaymentMethods,
  usePromoCodes,
  usePromoMutations,
} from '../hooks/useApiData'
import type { Package, VIPTier, PaymentMethod } from '../types'

const TIER_RANK: Record<string, number> = { standard: 0, bronze: 1, silver: 2, gold: 3 }

const EMPTY_FORM = {
  name: '',
  description: '',
  age_group: '' as '' | 'youth' | 'adult',
  lesson_hours: '',
  group_size: '',
  weeks: '',
  club_id: '',
  location: '',
  court_type: '' as '' | 'indoor' | 'outdoor',
  course_code: '',
  available_days: [] as string[],
  lesson_time: '',
  price: '',
  private_lesson: false,
  duo_lesson: false,
  vip_tier_required: '',
  vip_tier_upgrade: '',
  no_membership: false,
}

/** Minuten → uren als tekst met komma (90 → "1,5"). 0/leeg → "". */
function minutesToHours(min?: number | null): string {
  if (!min) return ''
  return String(Math.round((min / 60) * 100) / 100).replace('.', ',')
}

/** "1,5" / "1.5" → 90 minuten. Leeg of ongeldig → 0. */
function hoursToMinutes(v: string): number {
  const n = parseFloat(v.replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 60) : 0
}

export default function CoursesPage() {
  const { t, i18n } = useTranslation()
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

  const [form, setForm] = useState({ ...EMPTY_FORM })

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
    setForm({ ...EMPTY_FORM })
    setDialogOpen(true)
  }

  const openEdit = (pkg: Package) => {
    setEditing(pkg)
    setForm({
      name: pkg.name,
      description: pkg.description || '',
      age_group: pkg.age_group || '',
      lesson_hours: minutesToHours(pkg.lesson_duration),
      group_size: pkg.group_size || '',
      weeks: pkg.weeks ? String(pkg.weeks) : '',
      club_id: pkg.club_id || '',
      location: pkg.location || '',
      court_type: pkg.court_type || '',
      course_code: pkg.course_code || '',
      available_days: pkg.available_days || [],
      lesson_time: pkg.lesson_time || '',
      price: String(pkg.price),
      private_lesson: Boolean(pkg.private_lesson),
      duo_lesson: Boolean(pkg.duo_lesson),
      vip_tier_required: pkg.vip_tier_required || '',
      vip_tier_upgrade: pkg.vip_tier_upgrade || '',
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
                      <p className="text-xs opacity-80 mt-0.5">{t('courses.perPerson')}</p>
                    </div>
                    {pkg.vip_tier_upgrade && (
                      <div className="bg-white/20 rounded-full px-2.5 py-1 text-xs font-medium flex items-center gap-1">
                        <Crown className="w-3.5 h-3.5" /> {pkg.vip_tier_upgrade}
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col">
                  {pkg.description && <p className="text-sm text-[var(--color-text-secondary)] mb-4">{pkg.description}</p>}

                  <div className="space-y-2.5 mb-5 flex-1">
                    {(pkg.private_lesson || pkg.duo_lesson) && (
                      <div className="flex flex-wrap gap-1">
                        {pkg.private_lesson && <span className="px-2 py-0.5 rounded bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 text-xs font-medium">{t('courses.privateLesson')}</span>}
                        {pkg.duo_lesson && <span className="px-2 py-0.5 rounded bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 text-xs font-medium">{t('courses.duoLesson')}</span>}
                      </div>
                    )}
                    {pkg.age_group && (
                      <div className="flex items-center gap-2 text-sm"><User className="w-4 h-4 text-primary-500" /><span>{t(pkg.age_group === 'youth' ? 'courses.youth' : 'courses.adult')}</span></div>
                    )}
                    {pkg.weeks ? (
                      <div className="flex items-center gap-2 text-sm"><Calendar className="w-4 h-4 text-primary-500" /><span>{pkg.weeks} {t('courses.weeksUnit')}</span></div>
                    ) : pkg.lessons > 0 ? (
                      <div className="flex items-center gap-2 text-sm"><BookOpen className="w-4 h-4 text-primary-500" /><span>{pkg.lessons} {t('courses.lessons')}</span></div>
                    ) : null}
                    {pkg.lesson_duration > 0 && (
                      <div className="flex items-center gap-2 text-sm"><Clock className="w-4 h-4 text-primary-500" /><span>{i18n.language?.startsWith('en') ? minutesToHours(pkg.lesson_duration).replace(',', '.') : minutesToHours(pkg.lesson_duration)} {t('courses.hour', { count: pkg.lesson_duration / 60 })} {t('courses.perLesson')}</span></div>
                    )}
                    {(pkg.available_days?.length > 0 || pkg.lesson_time) && (
                      <div className="flex items-center gap-2 text-sm"><CalendarDays className="w-4 h-4 text-primary-500" /><span>{[pkg.available_days?.join(', '), pkg.lesson_time].filter(Boolean).join(' · ')}</span></div>
                    )}
                    {pkg.group_size && (
                      <div className="flex items-center gap-2 text-sm"><Users className="w-4 h-4 text-primary-500" /><span>{t('courses.groupSize')}: {pkg.group_size}</span></div>
                    )}
                    {pkg.location && (
                      <div className="flex items-center gap-2 text-sm"><MapPin className="w-4 h-4 text-primary-500" /><span>{pkg.location}</span></div>
                    )}
                    {pkg.court_type && (
                      <div className="flex items-center gap-2 text-sm"><Home className="w-4 h-4 text-primary-500" /><span>{t(pkg.court_type === 'indoor' ? 'courses.indoor' : 'courses.outdoor')}</span></div>
                    )}
                    {pkg.course_code && (
                      <div className="flex items-center gap-2 text-sm"><Hash className="w-4 h-4 text-primary-500" /><span>{t('courses.courseCode')}: {pkg.course_code}</span></div>
                    )}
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
            const weeks = parseInt(form.weeks, 10) || null
            const payload: Partial<Package> = {
              name: form.name,
              description: form.description,
              age_group: form.age_group || null,
              lesson_duration: hoursToMinutes(form.lesson_hours),
              group_size: form.group_size.trim() || null,
              weeks,
              club_id: form.club_id || undefined,
              location: form.location.trim() || null,
              court_type: form.court_type || null,
              course_code: form.course_code.trim() || null,
              available_days: form.available_days,
              lesson_time: form.lesson_time.trim() || null,
              price: parseFloat(form.price.replace(',', '.')) || 0,
              private_lesson: form.private_lesson,
              duo_lesson: form.duo_lesson,
              // Geen geldigheid of abonnementen meer: altijd eenmalig, 1 jaar te gebruiken.
              lessons: weeks ?? editing?.lessons ?? 0,
              validity_days: editing?.validity_days || 365,
              package_type: 'one_time',
              available_times: editing?.available_times || [],
              vip_tier_required: (form.vip_tier_required || undefined) as VIPTier | undefined,
              vip_tier_upgrade: (form.vip_tier_upgrade || undefined) as VIPTier | undefined,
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
          <p className="text-xs text-[var(--color-text-tertiary)]">{t('courses.emptyHidden')}</p>
          {/* 1. Naam */}
          <Input label={t('courses.courseName')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          {/* 2. Jeugd / volwassenen */}
          <Select label={t('courses.ageGroup')} value={form.age_group} onChange={(e) => setForm({ ...form, age_group: e.target.value as typeof form.age_group })} options={[{ value: '', label: t('courses.notSet') }, { value: 'youth', label: t('courses.youth') }, { value: 'adult', label: t('courses.adult') }]} />
          {/* 3. Beschrijving */}
          <Textarea label={t('courses.courseDescription')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          {/* Privéles / duoles */}
          <div className="flex flex-wrap gap-3">
            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--color-border)] cursor-pointer text-sm">
              <input type="checkbox" className="w-4 h-4 accent-primary-500" checked={form.private_lesson} onChange={(e) => setForm({ ...form, private_lesson: e.target.checked })} />
              {t('courses.privateLesson')}
            </label>
            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--color-border)] cursor-pointer text-sm">
              <input type="checkbox" className="w-4 h-4 accent-primary-500" checked={form.duo_lesson} onChange={(e) => setForm({ ...form, duo_lesson: e.target.checked })} />
              {t('courses.duoLesson')}
            </label>
          </div>
          {/* 4. Lesduur, groepsgrootte, 5. aantal weken */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input label={t('courses.lessonDurationHours')} inputMode="decimal" placeholder={t('courses.lessonDurationHint')} value={form.lesson_hours} onChange={(e) => setForm({ ...form, lesson_hours: e.target.value })} />
            <Input label={t('courses.groupSize')} placeholder={t('courses.groupSizeHint')} value={form.group_size} onChange={(e) => setForm({ ...form, group_size: e.target.value })} />
            <Input label={t('courses.weeks')} type="number" min="1" value={form.weeks} onChange={(e) => setForm({ ...form, weeks: e.target.value })} />
          </div>
          {/* Club en locatie */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label={t('courses.club', 'Club')} value={form.club_id} onChange={(e) => setForm({ ...form, club_id: e.target.value })} options={[{ value: '', label: t('common.selectClub', 'Selecteer club') }, ...clubs.map((c) => ({ value: c.id, label: c.name }))]} />
            <Input label={t('courses.location')} placeholder={t('courses.locationHint')} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          </div>
          {/* 6. Binnen/buiten, 7. cursuscode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label={t('courses.courtType')} value={form.court_type} onChange={(e) => setForm({ ...form, court_type: e.target.value as typeof form.court_type })} options={[{ value: '', label: t('courses.notSet') }, { value: 'outdoor', label: t('courses.outdoor') }, { value: 'indoor', label: t('courses.indoor') }]} />
            <Input label={t('courses.courseCode')} value={form.course_code} onChange={(e) => setForm({ ...form, course_code: e.target.value })} />
          </div>
          {/* 8. Dagen en tijdstip */}
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-2">{t('courses.lessonDays')}</label>
            <DaySelector selected={form.available_days} onChange={(days) => setForm({ ...form, available_days: days })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label={t('courses.lessonTime')} placeholder={t('courses.lessonTimeHint')} value={form.lesson_time} onChange={(e) => setForm({ ...form, lesson_time: e.target.value })} />
            {/* 9. Kosten per persoon */}
            <Input label={`${t('courses.pricePerPerson')} (€)`} inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />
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
