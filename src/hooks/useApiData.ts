import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, getAuthToken } from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import type {
  Announcement,
  Booking,
  Club,
  ClubFinancials,
  CoachPayout,
  CompetitionTeam,
  Court,
  CourtRental,
  DrillTemplate,
  Event,
  FamilyLink,
  Invoice,
  Notification,
  Package,
  PaymentMethod,
  PlayerAchievements,
  PlayerAssessment,
  PlayerGoal,
  PlayerVideo,
  PromoCode,
  RatingEntry,
  SepaMandate,
  StringingOrder,
  StringingStatus,
  TeamFixture,
  Transaction,
  User,
  UserPackage,
} from '../types'

// ─── Phase 2 API Types ───────────────────────────────────────────────────────

export interface ApiChatParticipant {
  id: string
  full_name: string
  role: string
  vip_tier: string
  avatar_url?: string
}

export interface ApiChatMessage {
  id: string
  conversation_id: string
  sender_id: string
  sender_name?: string
  content: string
  type: string
  read: boolean
  created_at: string
}

export interface ApiChatConversation {
  id: string
  type: 'direct' | 'group'
  name: string | null
  created_at: string
  participants: ApiChatParticipant[]
  lastMessage: ApiChatMessage | null
  unreadCount: number
}

export interface CheckinRecord {
  id: string
  user_id: string | null
  user_name?: string | null
  scanned_by: string
  scanned_by_name?: string | null
  booking_id: string | null
  booking_date?: string | null
  booking_time?: string | null
  qr_value: string
  created_at: string
  booking_completed?: boolean
}

export interface ReportSummary {
  total_income: number
  total_expenses: number
  net_income: number
  vat_total: number
  vat_on_income: number
  input_tax: number
  vat_payable: number
  /** VAT per company and rate, for the VAT return of each company. */
  vat_breakdown?: {
    billing_profile_id: BillingProfileId
    label: string
    company_name: string
    vat_number: string
    rates: { rate: number; net: number; vat: number }[]
    vat_on_income: number
    input_tax: number
    vat_payable: number
  }[]
  active_users: number
  vip_members: number
  invoices_paid: number
  invoices_pending: number
  invoices_overdue: number
  income_data: { category: string; amount: number; count: number }[]
  expense_data: { category: string; amount: number }[]
  coach_payouts: {
    id: string
    name: string
    lessons: number
    rate: number
    total: number
    status: string
    period: string
  }[]
  monthly_series: { month: string; income: number; expenses: number }[]
}

export interface TournamentRatingUpdate {
  user_id: string
  full_name: string
  old_cic: number
  new_cic: number
  delta: number
}

export interface TournamentMatchRow {
  id: string
  event_id: string
  round: number
  match_number: number
  player1_id: string | null
  player2_id: string | null
  player1_name: string | null
  player2_name: string | null
  player1_score: number | null
  player2_score: number | null
  winner_id: string | null
  winner_name: string | null
  scheduled_at: string | null
}

// ─── Query Keys ──────────────────────────────────────────────────────────────

export const QK = {
  users: ['users'] as const,
  clubs: ['clubs'] as const,
  bookings: ['bookings'] as const,
  packages: ['packages'] as const,
  userPackages: ['user-packages'] as const,
  events: ['events'] as const,
  registeredEvents: (userId?: string) => ['registered-events', userId] as const,
  invoices: ['invoices'] as const,
  transactions: ['transactions'] as const,
  mandates: ['mandates'] as const,
  sepaBatches: ['sepaBatches'] as const,
  payouts: ['payouts'] as const,
  coachAvailability: ['coach-availability'] as const,
  paymentMethods: ['payment-methods'] as const,
  notifications: ['notifications'] as const,
  settings: (userId?: string) => ['settings', userId] as const,
  chatConversations: (userId?: string) => ['chat-conversations', userId] as const,
  chatMessages: (convId?: string | null) => ['chat-messages', convId] as const,
  chatDirectory: ['chat-directory'] as const,
  checkins: ['checkins'] as const,
  reportSummary: (range: string) => ['report-summary', range] as const,
  utilizationReport: (range: string) => ['utilization-report', range] as const,
  clubFinancials: ['club-financials'] as const,
  tournamentMatches: (eventId?: string) => ['tournament-matches', eventId] as const,
  courts: (clubId?: string) => ['courts', clubId || 'all'] as const,
  playerRatings: (playerId?: string) => ['player-ratings', playerId] as const,
  paymentConfig: ['payment-config'] as const,
  waitlistEvents: (userId?: string) => ['waitlist-events', userId] as const,
  adminSystem: ['admin-system'] as const,
  betaFeedback: ['beta-feedback'] as const,
  playerGoals: (playerId?: string) => ['player-goals', playerId] as const,
  ladder: ['ladder'] as const,
  trialRequests: ['trial-requests'] as const,
  drills: ['drills'] as const,
  family: ['family'] as const,
  announcements: ['announcements'] as const,
  playerAssessments: (playerId?: string) => ['player-assessments', playerId] as const,
  stringing: ['stringing'] as const,
  promoCodes: ['promo-codes'] as const,
  courtRentals: ['court-rentals'] as const,
  playerVideos: (playerId?: string) => ['player-videos', playerId] as const,
  playerAchievements: (playerId?: string) => ['player-achievements', playerId] as const,
  teams: ['teams'] as const,
  billingProfiles: ['billing-profiles'] as const,
  billingSettings: ['billing-settings'] as const,
}

// ─── Queries ─────────────────────────────────────────────────────────────────

export function useUsers() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.users,
    queryFn: () => api.get<User[]>('/users'),
    enabled: session,
  })
}

export function useClubs() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.clubs,
    queryFn: () => api.get<Club[]>('/clubs'),
    enabled: session,
  })
}

export function useBookings() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.bookings,
    queryFn: () => api.get<Booking[]>('/bookings'),
    enabled: session,
  })
}

export function usePackages() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.packages,
    queryFn: () => api.get<Package[]>('/packages'),
    enabled: session,
  })
}

export function useUserPackages() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.userPackages,
    queryFn: () => api.get<UserPackage[]>('/user-packages'),
    enabled: session,
  })
}

export function useEvents() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.events,
    queryFn: () => api.get<Event[]>('/events'),
    enabled: session,
  })
}

export function useRegisteredEvents() {
  const { user, session } = useAuth()
  return useQuery({
    queryKey: QK.registeredEvents(user?.id),
    queryFn: () => api.get<string[]>(`/registered-events/${user!.id}`),
    enabled: session && Boolean(user?.id),
  })
}

export function useInvoices() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.invoices,
    queryFn: () => api.get<Invoice[]>('/invoices'),
    enabled: session,
  })
}

export function useTransactions() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.transactions,
    queryFn: () => api.get<Transaction[]>('/transactions'),
    enabled: session,
  })
}

export function useMandates() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.mandates,
    queryFn: () => api.get<SepaMandate[]>('/mandates'),
    enabled: session,
  })
}

export interface SepaBatch {
  id: string
  billing_profile_id: BillingProfileId
  msg_id: string
  collection_date: string
  tx_count: number
  total: number
  status: 'created' | 'confirmed'
  created_at: string
  confirmed_at?: string
}

export function useSepaBatches(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.sepaBatches,
    queryFn: () =>
      api.get<{ batches: SepaBatch[]; collectible: Record<BillingProfileId, { count: number; total: number }> }>('/sepa/batches'),
    enabled: session && enabled,
  })
}

export function useSepaBatchMutations() {
  const qc = useQueryClient()
  const onSuccess = () => {
    qc.invalidateQueries({ queryKey: QK.sepaBatches })
    qc.invalidateQueries({ queryKey: QK.invoices })
    qc.invalidateQueries({ queryKey: QK.mandates })
  }
  return {
    createBatch: useMutation({
      mutationFn: (body: { collection_date: string; billing_profile_id: BillingProfileId }) =>
        api.post<SepaBatch & { skipped_invalid_iban: number }>('/sepa/batches', body),
      onSuccess,
    }),
    confirmBatch: useMutation({
      mutationFn: (id: string) => api.post<{ reconciled: number }>(`/sepa/batches/${id}/confirm`, {}),
      onSuccess,
    }),
    deleteBatch: useMutation({
      mutationFn: (id: string) => api.delete(`/sepa/batches/${id}`),
      onSuccess,
    }),
  }
}

export function useMandateTerms(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['mandateTerms'],
    queryFn: () =>
      api.get<
        {
          billing_profile_id: BillingProfileId
          label: string
          creditor_name: string
          creditor_address: string
          creditor_id: string
          authorisation: string
          authorisation_one_off: string
          ready: boolean
        }[]
      >('/mandates/terms'),
    enabled: session && enabled,
  })
}

export function usePayouts() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.payouts,
    queryFn: () => api.get<CoachPayout[]>('/payouts'),
    enabled: session,
  })
}

export function useCoachAvailability() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.coachAvailability,
    queryFn: () =>
      api.get<Record<string, { days: string[]; start: string; end: string }>>(
        '/coach-availability',
      ),
    enabled: session,
  })
}

export function usePaymentMethods() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.paymentMethods,
    queryFn: () => api.get<Record<string, PaymentMethod[]>>('/payment-methods'),
    enabled: session,
  })
}

export function useNotifications() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.notifications,
    queryFn: () => api.get<Notification[]>('/notifications'),
    enabled: session,
    refetchInterval: 30_000,
  })
}

export function useUserSettings(userId?: string) {
  const { user, session } = useAuth()
  const targetId = userId || user?.id
  return useQuery({
    queryKey: QK.settings(targetId),
    queryFn: () => api.get<Record<string, string>>(`/settings/${targetId}`),
    enabled: session && Boolean(targetId),
  })
}

// ─── Mutations ───────────────────────────────────────────────────────────────

export function useBookingMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.bookings })
    qc.invalidateQueries({ queryKey: QK.userPackages })
    qc.invalidateQueries({ queryKey: QK.notifications })
  }
  return {
    createBooking: useMutation({
      mutationFn: (
        payload: Partial<Booking> & { participant_ids?: string[]; repeat_weeks?: number },
      ) =>
        api.post<Booking & { created_count?: number; skipped_dates?: string[] }>(
          '/bookings',
          payload,
        ),
      onSuccess: invalidate,
    }),
    updateBooking: useMutation({
      mutationFn: ({ id, data }: { id: string; data: Partial<Booking> }) =>
        api.put<Booking & { credit_restored?: boolean }>(`/bookings/${id}`, data),
      onSuccess: invalidate,
    }),
    deleteBooking: useMutation({
      mutationFn: (id: string) => api.delete(`/bookings/${id}`),
      onSuccess: invalidate,
    }),
    joinGroupBooking: useMutation({
      mutationFn: (id: string) => api.post<Booking>(`/bookings/${id}/join`, {}),
      onSuccess: invalidate,
    }),
    weatherCancel: useMutation({
      mutationFn: (payload: {
        club_id: string
        date: string
        outdoor_only?: boolean
        reason?: string
      }) =>
        api.post<{ cancelled_count: number; restored_credits: number; affected_users: string[] }>(
          '/bookings/weather-cancel',
          payload,
        ),
      onSuccess: invalidate,
    }),
  }
}

export function usePackageMutations() {
  const qc = useQueryClient()
  const { refreshUser } = useAuth()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.packages })
  }
  return {
    createPackage: useMutation({
      mutationFn: (payload: Partial<Package>) => api.post<Package>('/packages', payload),
      onSuccess: invalidate,
    }),
    updatePackage: useMutation({
      mutationFn: ({ id, data }: { id: string; data: Partial<Package> }) =>
        api.put<Package>(`/packages/${id}`, data),
      onSuccess: invalidate,
    }),
    deletePackage: useMutation({
      mutationFn: (id: string) => api.delete(`/packages/${id}`),
      onSuccess: invalidate,
    }),
    purchasePackage: useMutation({
      mutationFn: (payload: { package_id: string; payment_method: PaymentMethod; promo_code?: string }) =>
        api.post<{
          userPackage: UserPackage
          invoice: Invoice
          transaction: Transaction
          upgradedVipTier: string | null
          promo_code?: string | null
          discount_amount?: number
        }>('/packages/purchase', payload),
      onSuccess: async () => {
        qc.invalidateQueries({ queryKey: QK.userPackages })
        qc.invalidateQueries({ queryKey: QK.invoices })
        qc.invalidateQueries({ queryKey: QK.transactions })
        qc.invalidateQueries({ queryKey: QK.notifications })
        qc.invalidateQueries({ queryKey: QK.promoCodes })
        await refreshUser()
      },
    }),
  }
}

export function useUserPackageMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.userPackages })
    qc.invalidateQueries({ queryKey: QK.notifications })
  }
  return {
    assignUserPackage: useMutation({
      mutationFn: (payload: { user_id: string; package_id: string }) =>
        api.post<UserPackage>('/user-packages', payload),
      onSuccess: invalidate,
    }),
    updateUserPackage: useMutation({
      mutationFn: ({ id, data }: { id: string; data: Partial<UserPackage> }) =>
        api.put<UserPackage>(`/user-packages/${id}`, data),
      onSuccess: invalidate,
    }),
  }
}

export function useEventMutations() {
  const qc = useQueryClient()
  const { user } = useAuth()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.events })
    qc.invalidateQueries({ queryKey: QK.registeredEvents(user?.id) })
    qc.invalidateQueries({ queryKey: QK.waitlistEvents(user?.id) })
    qc.invalidateQueries({ queryKey: QK.notifications })
  }
  return {
    createEvent: useMutation({
      mutationFn: (payload: Partial<Event>) => api.post<Event>('/events', payload),
      onSuccess: invalidate,
    }),
    updateEvent: useMutation({
      mutationFn: ({ id, data }: { id: string; data: Partial<Event> }) =>
        api.put<Event>(`/events/${id}`, data),
      onSuccess: invalidate,
    }),
    deleteEvent: useMutation({
      mutationFn: (id: string) => api.delete(`/events/${id}`),
      onSuccess: invalidate,
    }),
    registerEvent: useMutation({
      mutationFn: ({ id, division }: { id: string; division?: string }) =>
        api.post<Event>(`/events/${id}/register`, { division }),
      onSuccess: invalidate,
    }),
    unregisterEvent: useMutation({
      mutationFn: (id: string) =>
        api.delete<Event & { promoted_user_name?: string }>(`/events/${id}/register`),
      onSuccess: invalidate,
    }),
    joinWaitlist: useMutation({
      mutationFn: (id: string) =>
        api.post<{ waitlisted: boolean; position: number }>(`/events/${id}/waitlist`, {}),
      onSuccess: invalidate,
    }),
    leaveWaitlist: useMutation({
      mutationFn: (id: string) =>
        api.delete<{ waitlisted: boolean }>(`/events/${id}/waitlist`),
      onSuccess: invalidate,
    }),
  }
}

export function useClubMutations() {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: QK.clubs })
  return {
    createClub: useMutation({
      mutationFn: (payload: Partial<Club>) => api.post<Club>('/clubs', payload),
      onSuccess: invalidate,
    }),
    updateClub: useMutation({
      mutationFn: ({ id, data }: { id: string; data: Partial<Club> }) =>
        api.put<Club>(`/clubs/${id}`, data),
      onSuccess: invalidate,
    }),
    deleteClub: useMutation({
      mutationFn: (id: string) => api.delete(`/clubs/${id}`),
      onSuccess: invalidate,
    }),
  }
}

export function useUserMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.users })
    qc.invalidateQueries({ queryKey: QK.paymentMethods })
  }
  return {
    createUser: useMutation({
      mutationFn: (payload: Partial<User> & { password?: string }) =>
        api.post<User>('/users', payload),
      onSuccess: invalidate,
    }),
    updateUserRecord: useMutation({
      mutationFn: ({ id, data }: { id: string; data: Partial<User> }) =>
        api.put<User>(`/users/${id}`, data),
      onSuccess: invalidate,
    }),
    deleteUser: useMutation({
      mutationFn: (id: string) => api.delete(`/users/${id}`),
      onSuccess: invalidate,
    }),
    adminResetPassword: useMutation({
      mutationFn: (id: string) =>
        api.post<{ success: boolean; resetLink: string }>(`/auth/users/${id}/reset-password`, {}),
    }),
    connectCoach: useMutation({
      mutationFn: (coachId: string) =>
        api.post<{ user: User; stripe_connect_id: string }>(`/coaches/${coachId}/connect`, {}),
      onSuccess: () => {
        invalidate()
        qc.invalidateQueries({ queryKey: QK.adminSystem })
      },
    }),
  }
}

export function useBillingMutations() {
  const qc = useQueryClient()
  const { user } = useAuth()
  return {
    createInvoice: useMutation({
      mutationFn: (payload: Partial<Invoice>) => api.post<Invoice>('/invoices', payload),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: QK.invoices })
        qc.invalidateQueries({ queryKey: QK.notifications })
      },
    }),
    updateInvoice: useMutation({
      mutationFn: ({ id, data }: { id: string; data: Partial<Invoice> }) =>
        api.put<Invoice>(`/invoices/${id}`, data),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: QK.invoices })
        qc.invalidateQueries({ queryKey: QK.transactions })
      },
    }),
    payInvoice: useMutation({
      mutationFn: ({ id, method }: { id: string; method?: string }) =>
        api.post<{
          status: 'paid' | 'redirect'
          checkoutUrl?: string
          invoice?: Invoice
          provider: string
          externalId: string
        }>(`/invoices/${id}/pay`, { method }),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: QK.invoices })
        qc.invalidateQueries({ queryKey: QK.transactions })
        qc.invalidateQueries({ queryKey: QK.notifications })
        qc.invalidateQueries({ queryKey: QK.adminSystem })
      },
    }),
    createTransaction: useMutation({
      mutationFn: (payload: Partial<Transaction>) =>
        api.post<Transaction>('/transactions', payload),
      onSuccess: () => qc.invalidateQueries({ queryKey: QK.transactions }),
    }),
    createMandate: useMutation({
      mutationFn: (payload: { iban: string; account_holder: string; place: string; consent: true; billing_profile_id: BillingProfileId; mandate_type: 'recurring' | 'one_off'; invoice_id?: string }) =>
        api.post<SepaMandate>('/mandates', payload),
      onSuccess: () => qc.invalidateQueries({ queryKey: QK.mandates }),
    }),
    revokeMandate: useMutation({
      mutationFn: (id: string) => api.post<SepaMandate>(`/mandates/${id}/revoke`, {}),
      onSuccess: () => qc.invalidateQueries({ queryKey: QK.mandates }),
    }),
    createPayout: useMutation({
      mutationFn: (payload: Partial<CoachPayout>) => api.post<CoachPayout>('/payouts', payload),
      onSuccess: () => qc.invalidateQueries({ queryKey: QK.payouts }),
    }),
    calculatePayout: useMutation({
      mutationFn: (payload: {
        coach_id?: string
        period_start: string
        period_end: string
        commission_rate?: number
      }) =>
        api.post<{
          coach_id: string
          period_start: string
          period_end: string
          lessons_count: number
          total_hours: number
          gross_revenue: number
          commission_rate: number
          suggested_amount: number
        }>('/payouts/calculate', payload),
    }),
    updatePayout: useMutation({
      mutationFn: ({ id, data }: { id: string; data: Partial<CoachPayout> }) =>
        api.put<CoachPayout>(`/payouts/${id}`, data),
      onSuccess: () => qc.invalidateQueries({ queryKey: QK.payouts }),
    }),
    approvePayout: useMutation({
      mutationFn: (id: string) =>
        api.post<{ payout: CoachPayout; payout_ref: string }>(`/payouts/${id}/approve`, {}),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: QK.payouts })
        qc.invalidateQueries({ queryKey: QK.notifications })
        qc.invalidateQueries({ queryKey: QK.adminSystem })
      },
    }),
    processRefund: useMutation({
      mutationFn: (payload: {
        user_id: string
        amount: number
        description?: string
        invoice_id?: string
        user_package_id?: string
      }) =>
        api.post<{ refund_id: string; amount: number; transaction: Transaction }>(
          '/payments/refund',
          payload,
        ),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: QK.transactions })
        qc.invalidateQueries({ queryKey: QK.invoices })
        qc.invalidateQueries({ queryKey: QK.userPackages })
        qc.invalidateQueries({ queryKey: QK.notifications })
        qc.invalidateQueries({ queryKey: QK.adminSystem })
      },
    }),
    activateWero: useMutation({
      mutationFn: (phone: string) =>
        api.post<{ profile_id: string; phone: string }>('/payments/wero', { phone }),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: QK.settings(user?.id) })
        qc.invalidateQueries({ queryKey: QK.adminSystem })
      },
    }),
  }
}

export function useCoachAvailabilityMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      coachId,
      data,
    }: {
      coachId: string
      data: { days: string[]; start: string; end: string }
    }) => api.put(`/coach-availability/${coachId}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: QK.coachAvailability }),
  })
}

export function useSettingsMutation(userId?: string) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const targetId = userId || user?.id
  return useMutation({
    mutationFn: (settings: Record<string, unknown>) =>
      api.put(`/settings/${targetId}`, settings),
    onSuccess: () => qc.invalidateQueries({ queryKey: QK.settings(targetId) }),
  })
}

export function useNotificationMutations() {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: QK.notifications })
  return {
    markRead: useMutation({
      mutationFn: (id: string) => api.put(`/notifications/${id}/read`, {}),
      onSuccess: invalidate,
    }),
    markAllRead: useMutation({
      mutationFn: () => api.put('/notifications/read-all', {}),
      onSuccess: invalidate,
    }),
  }
}

// ─── Chat, Check-in, Reports & Tournament Hooks ──────────────────────────────

export function useChatConversations() {
  const { user, session } = useAuth()
  return useQuery({
    queryKey: QK.chatConversations(user?.id),
    queryFn: () => api.get<ApiChatConversation[]>(`/chat/conversations/${user!.id}`),
    enabled: session && Boolean(user?.id),
    refetchInterval: 5000,
  })
}

export function useChatMessages(conversationId: string | null) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.chatMessages(conversationId),
    queryFn: () => api.get<ApiChatMessage[]>(`/chat/messages/${conversationId}`),
    enabled: session && Boolean(conversationId),
    refetchInterval: 4000,
  })
}

export function useChatDirectory() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.chatDirectory,
    queryFn: () => api.get<ApiChatParticipant[]>('/chat/directory'),
    enabled: session,
  })
}

export function useChatMutations() {
  const qc = useQueryClient()
  const { user } = useAuth()
  return {
    sendMessage: useMutation({
      mutationFn: (payload: { conversation_id: string; content: string; type?: string }) =>
        api.post<ApiChatMessage>('/chat/messages', payload),
      onSuccess: (_data, vars) => {
        qc.invalidateQueries({ queryKey: QK.chatMessages(vars.conversation_id) })
        qc.invalidateQueries({ queryKey: QK.chatConversations(user?.id) })
      },
    }),
    markConversationRead: useMutation({
      mutationFn: (conversationId: string) =>
        api.put(`/chat/messages/read/${conversationId}/${user!.id}`, {}),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: QK.chatConversations(user?.id) })
      },
    }),
    createConversation: useMutation({
      mutationFn: (payload: { type: 'direct' | 'group'; name?: string; participants: string[] }) =>
        api.post<{ id: string; reused?: boolean }>('/chat/conversations', payload),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: QK.chatConversations(user?.id) })
      },
    }),
    updateGroup: useMutation({
      mutationFn: ({ id, data }: { id: string; data: { name?: string; participants?: string[] } }) =>
        api.put(`/chat/conversations/${id}`, data),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: QK.chatConversations(user?.id) })
      },
    }),
    deleteGroup: useMutation({
      mutationFn: (id: string) => api.delete(`/chat/conversations/${id}`),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: QK.chatConversations(user?.id) })
      },
    }),
  }
}

export function useCheckins(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.checkins,
    queryFn: () => api.get<CheckinRecord[]>('/checkins'),
    enabled: session && enabled,
  })
}

export function useCheckinMutations() {
  const qc = useQueryClient()
  return {
    recordCheckin: useMutation({
      mutationFn: (qr_value: string) => api.post<CheckinRecord>('/checkins', { qr_value }),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: QK.checkins })
        qc.invalidateQueries({ queryKey: QK.bookings })
        qc.invalidateQueries({ queryKey: QK.notifications })
      },
    }),
    clearCheckins: useMutation({
      mutationFn: () => api.delete('/checkins'),
      onSuccess: () => qc.invalidateQueries({ queryKey: QK.checkins }),
    }),
  }
}

export interface UtilizationReport {
  totals: {
    total_bookings: number
    completed_bookings: number
    cancelled_bookings: number
    group_bookings: number
    total_hours: number
    indoor_bookings: number
    outdoor_bookings: number
    attendance_rate: number
    no_show_count: number
    rain_cancelled_count: number
  }
  coaches: {
    coach_id: string
    coach_name: string
    bookings_count: number
    completed_count: number
    cancelled_count: number
    hours_taught: number
    completion_rate: number
  }[]
  courts: {
    court_id: string
    court_name: string
    club_name: string
    surface: string
    indoor: boolean
    status: string
    bookings_count: number
    hours_booked: number
  }[]
}

export function useReportSummary(range: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.reportSummary(range),
    queryFn: () => api.get<ReportSummary>(`/reports/summary?range=${encodeURIComponent(range)}`),
    enabled: session,
  })
}

export function useUtilizationReport(range: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.utilizationReport(range),
    queryFn: () => api.get<UtilizationReport>(`/reports/utilization?range=${encodeURIComponent(range)}`),
    enabled: session,
  })
}

export function useClubFinancials() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.clubFinancials,
    queryFn: () =>
      api.get<Record<string, ClubFinancials & { bookings_count: number; players_count: number }>>(
        '/reports/clubs',
      ),
    enabled: session,
  })
}

export function useTournamentMatches(eventId?: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.tournamentMatches(eventId),
    queryFn: () => api.get<TournamentMatchRow[]>(`/events/${eventId}/matches`),
    enabled: session && Boolean(eventId),
  })
}

export function useTournamentMutations(eventId?: string) {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.tournamentMatches(eventId) })
    qc.invalidateQueries({ queryKey: QK.events })
  }
  return {
    generateBracket: useMutation({
      mutationFn: (id: string) =>
        api.post<{ matches: TournamentMatchRow[]; event: Event }>(
          `/events/${id}/bracket/generate`,
          {},
        ),
      onSuccess: invalidate,
    }),
    scoreMatch: useMutation({
      mutationFn: ({
        eventId: evId,
        matchId,
        player1_score,
        player2_score,
      }: {
        eventId: string
        matchId: string
        player1_score: number
        player2_score: number
      }) =>
        api.put<{
          match: TournamentMatchRow
          matches: TournamentMatchRow[]
          event: Event
          rating_updates?: TournamentRatingUpdate[]
        }>(`/events/${evId}/matches/${matchId}`, { player1_score, player2_score }),
      onSuccess: () => {
        invalidate()
        qc.invalidateQueries({ queryKey: ['player-ratings'] })
        qc.invalidateQueries({ queryKey: QK.users })
        qc.invalidateQueries({ queryKey: QK.notifications })
      },
    }),
  }
}

// ─── Courts, Ratings & Payment Config Hooks ──────────────────────────────────

export function useCourts(clubId?: string) {
  const { session } = useAuth()
  const qs = clubId ? `?club_id=${encodeURIComponent(clubId)}` : ''
  return useQuery({
    queryKey: QK.courts(clubId),
    queryFn: () => api.get<Court[]>(`/courts${qs}`),
    enabled: session,
  })
}

export function useCourtMutations() {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: ['courts'] })
  return {
    createCourt: useMutation({
      mutationFn: (payload: Partial<Court>) => api.post<Court>('/courts', payload),
      onSuccess: invalidate,
    }),
    updateCourt: useMutation({
      mutationFn: ({ id, data }: { id: string; data: Partial<Court> }) =>
        api.put<Court>(`/courts/${id}`, data),
      onSuccess: invalidate,
    }),
    deleteCourt: useMutation({
      mutationFn: (id: string) => api.delete(`/courts/${id}`),
      onSuccess: invalidate,
    }),
  }
}

export function usePlayerRatings(playerId?: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.playerRatings(playerId),
    queryFn: () => api.get<RatingEntry[]>(`/players/${playerId}/ratings`),
    enabled: session && Boolean(playerId),
  })
}

export function useAddPlayerRating(playerId?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: { knltb_rating?: number; cic_rating?: number; notes?: string }) =>
      api.post<RatingEntry>(`/players/${playerId}/ratings`, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.playerRatings(playerId) })
      qc.invalidateQueries({ queryKey: QK.users })
    },
  })
}

export function usePaymentConfig() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.paymentConfig,
    queryFn: () =>
      api.get<{ provider: 'mollie' | 'stripe' | 'tikkie' | 'simulation'; live: boolean; supportedMethods: string[] }>(
        '/payments/config',
      ),
    enabled: session,
  })
}

export interface AdminSystemStatus {
  db: {
    size_bytes: number
    journal_mode: string
    tables: Record<string, number>
  }
  email: {
    provider: 'resend' | 'sandbox'
    live: boolean
  }
  payments: {
    provider: 'mollie' | 'stripe' | 'tikkie' | 'simulation'
    live: boolean
    supportedMethods: string[]
  }
  readiness?: {
    auth_secret_set: boolean
    demo_seeding_disabled: boolean
    email_live: boolean
    payments_live: boolean
    https_app_url: boolean
  }
  backups?: {
    filename: string
    size_bytes: number
    created_at: string
  }[]
  recent_emails: {
    id: string
    recipient: string
    subject: string
    provider: string
    status: string
    created_at: string
  }[]
  recent_audits: {
    id: string
    actor_id: string | null
    actor_name: string | null
    action: string
    target_type: string | null
    target_id: string | null
    details: string | null
    created_at: string
  }[]
}

export function useWaitlistEvents() {
  const { user, session } = useAuth()
  return useQuery({
    queryKey: QK.waitlistEvents(user?.id),
    queryFn: () => api.get<string[]>('/waitlist-events'),
    enabled: session && Boolean(user?.id),
  })
}

export function useAdminSystem(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.adminSystem,
    queryFn: () => api.get<AdminSystemStatus>('/admin/system'),
    enabled: session && enabled,
  })
}

export function useRunReminders() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () =>
      api.post<{
        lesson_reminders_sent: number
        package_alerts_sent: number
        overdue_invoices_marked: number
      }>('/admin/run-reminders', {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.adminSystem })
      qc.invalidateQueries({ queryKey: QK.notifications })
      qc.invalidateQueries({ queryKey: QK.invoices })
    },
  })
}

export interface ScheduleProposal {
  playerId: string
  player: string
  isoDate: string
  date: string
  time: string
  endTime: string
  duration: number
  coachId: string
  coach: string
  clubId: string
  club: string
  courtId: string | null
  courtName: string | null
  reason: string
}

export function useGenerateSchedule() {
  return useMutation({
    mutationFn: (payload: {
      period: string
      club_id: string
      coach_id: string
      player_id: string
      time_slot: string
      duration: number
      max_per_day: number
      focus: string
    }) =>
      api.post<{
        proposals: ScheduleProposal[]
        meta: { analyzed_bookings: number; active_courts: number; prioritized_credit_players: number }
      }>('/schedule/generate', payload),
  })
}

export interface BetaFeedbackItem {
  text: string
  user: string
  date: string
}

export function useBetaFeedback() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.betaFeedback,
    queryFn: async () => (await api.get<BetaFeedbackItem[] | null>('/store/beta_feedback')) || [],
    enabled: session,
  })
}

export function useSaveBetaFeedback() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (items: BetaFeedbackItem[]) => api.put('/store/beta_feedback', { value: items }),
    onSuccess: () => qc.invalidateQueries({ queryKey: QK.betaFeedback }),
  })
}

export function useRealtimeSync() {
  const { user, session } = useAuth()
  const qc = useQueryClient()

  useEffect(() => {
    const token = getAuthToken()
    if (!session || !token) return

    const source = new EventSource(`/api/stream?token=${encodeURIComponent(token)}`)

    source.addEventListener('notification', () => {
      qc.invalidateQueries({ queryKey: QK.notifications })
    })
    source.addEventListener('chat_message', () => {
      qc.invalidateQueries({ queryKey: QK.chatConversations(user?.id) })
      qc.invalidateQueries({ queryKey: ['chat-messages'] })
    })
    source.addEventListener('booking_updated', () => {
      qc.invalidateQueries({ queryKey: QK.bookings })
      qc.invalidateQueries({ queryKey: QK.userPackages })
    })
    source.addEventListener('rating_updated', () => {
      qc.invalidateQueries({ queryKey: ['player-ratings'] })
      qc.invalidateQueries({ queryKey: QK.users })
    })
    source.addEventListener('goal_updated', () => {
      qc.invalidateQueries({ queryKey: ['player-goals'] })
    })
    source.addEventListener('ladder_updated', () => {
      qc.invalidateQueries({ queryKey: QK.ladder })
    })
    source.addEventListener('trial_updated', () => {
      qc.invalidateQueries({ queryKey: QK.trialRequests })
    })

    return () => {
      source.close()
    }
  }, [session, user?.id, qc])
}

export function usePlayerGoals(playerId?: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.playerGoals(playerId),
    queryFn: () => api.get<PlayerGoal[]>(`/players/${playerId}/goals`),
    enabled: session && Boolean(playerId),
  })
}

export function usePlayerGoalMutations(playerId?: string) {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.playerGoals(playerId) })
    qc.invalidateQueries({ queryKey: QK.notifications })
  }
  return {
    createGoal: useMutation({
      mutationFn: (payload: Partial<PlayerGoal>) =>
        api.post<PlayerGoal>(`/players/${playerId}/goals`, payload),
      onSuccess: invalidate,
    }),
    updateGoal: useMutation({
      mutationFn: ({ goalId, data }: { goalId: string; data: Partial<PlayerGoal> }) =>
        api.put<PlayerGoal>(`/players/${playerId}/goals/${goalId}`, data),
      onSuccess: invalidate,
    }),
    deleteGoal: useMutation({
      mutationFn: (goalId: string) => api.delete(`/players/${playerId}/goals/${goalId}`),
      onSuccess: invalidate,
    }),
  }
}

export interface LadderPlayer {
  id: string
  full_name: string
  vip_tier: string
  knltb_rating?: number | null
  cic_rating: number
  wins: number
  losses: number
  matches_played: number
  win_rate: number
  rank: number
}

export interface LadderMatch {
  id: string
  challenger_id: string
  opponent_id: string
  challenger_name?: string
  challenger_vip?: string
  opponent_name?: string
  opponent_vip?: string
  club_id?: string | null
  club_name?: string | null
  proposed_date?: string | null
  challenger_score?: number | null
  opponent_score?: number | null
  winner_id?: string | null
  elo_delta?: number | null
  status: 'pending' | 'awaiting_confirmation' | 'confirmed' | 'declined'
  score_submitted_by?: string | null
  notes?: string | null
  created_at: string
  completed_at?: string | null
}

export interface LadderResponse {
  players: LadderPlayer[]
  matches: LadderMatch[]
}

export function useLadder() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.ladder,
    queryFn: () => api.get<LadderResponse>('/ladder'),
    enabled: session,
  })
}

export function useLadderMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.ladder })
    qc.invalidateQueries({ queryKey: QK.users })
    qc.invalidateQueries({ queryKey: ['player-ratings'] })
    qc.invalidateQueries({ queryKey: QK.notifications })
  }
  return {
    createChallenge: useMutation({
      mutationFn: (payload: {
        opponent_id: string
        challenger_id?: string
        club_id?: string
        proposed_date?: string
        notes?: string
      }) => api.post<LadderMatch>('/ladder/challenges', payload),
      onSuccess: invalidate,
    }),
    submitScore: useMutation({
      mutationFn: ({
        matchId,
        challenger_score,
        opponent_score,
      }: {
        matchId: string
        challenger_score: number
        opponent_score: number
      }) =>
        api.post<{ match: LadderMatch; rating_updates: TournamentRatingUpdate[] }>(
          `/ladder/matches/${matchId}/score`,
          { challenger_score, opponent_score },
        ),
      onSuccess: invalidate,
    }),
    confirmScore: useMutation({
      mutationFn: (matchId: string) =>
        api.post<{ match: LadderMatch; rating_updates: TournamentRatingUpdate[] }>(
          `/ladder/matches/${matchId}/confirm`,
          {},
        ),
      onSuccess: invalidate,
    }),
    declineMatch: useMutation({
      mutationFn: (matchId: string) =>
        api.post<LadderMatch>(`/ladder/matches/${matchId}/decline`, {}),
      onSuccess: invalidate,
    }),
  }
}

export interface TrialRequest {
  id: string
  full_name: string
  email: string
  phone?: string | null
  club_id?: string | null
  club_name?: string | null
  experience_level: 'beginner' | 'intermediate' | 'advanced' | 'competition'
  preferred_days: string[]
  notes?: string | null
  status: 'pending' | 'contacted' | 'converted' | 'archived'
  converted_user_id?: string | null
  created_at: string
}

export function useTrialRequests(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.trialRequests,
    queryFn: () => api.get<TrialRequest[]>('/trial-requests'),
    enabled: session && enabled,
  })
}

export function useTrialMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.trialRequests })
    qc.invalidateQueries({ queryKey: QK.users })
    qc.invalidateQueries({ queryKey: QK.notifications })
    qc.invalidateQueries({ queryKey: QK.adminSystem })
  }
  return {
    updateTrialStatus: useMutation({
      mutationFn: ({ id, status }: { id: string; status: 'pending' | 'contacted' | 'archived' }) =>
        api.put<TrialRequest>(`/trial-requests/${id}`, { status }),
      onSuccess: invalidate,
    }),
    convertTrial: useMutation({
      mutationFn: (id: string) =>
        api.post<{ trial: TrialRequest; user: User; temp_password: string }>(
          `/trial-requests/${id}/convert`,
          {},
        ),
      onSuccess: invalidate,
    }),
  }
}

// ─── Maéro-lidmaatschap ──────────────────────────────────────────────────────

export interface MembershipApplication {
  id: string
  full_name: string
  email: string
  tier: 'priority' | 'gold' | 'platinum'
  lang?: string | null
  status: 'pending' | 'approved' | 'rejected'
  user_id?: string | null
  account_id?: string | null
  decided_at?: string | null
  created_at: string
}

export function useMembershipApplications(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['membership-applications'],
    queryFn: () => api.get<MembershipApplication[]>('/memberships'),
    enabled: session && enabled,
  })
}

export function useMembershipMutations() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' }) =>
      api.post<{ ok: boolean; applied: boolean }>(`/memberships/${id}/${action}`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['membership-applications'] })
      qc.invalidateQueries({ queryKey: QK.users })
    },
  })
}

// ─── Phase 11: Drill Library & Family Links ──────────────────────────────────

export function useDrills(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.drills,
    queryFn: () => api.get<DrillTemplate[]>('/drills'),
    enabled: session && enabled,
  })
}

export function useDrillMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.drills })
    qc.invalidateQueries({ queryKey: QK.adminSystem })
  }
  return {
    createDrill: useMutation({
      mutationFn: (payload: {
        title: string
        category: string
        duration_minutes: number
        level: string
        description: string
      }) => api.post<DrillTemplate>('/drills', payload),
      onSuccess: invalidate,
    }),
    deleteDrill: useMutation({
      mutationFn: (id: string) => api.delete<{ success: boolean }>(`/drills/${id}`),
      onSuccess: invalidate,
    }),
  }
}

export interface FamilyChildSummary {
  id: string
  full_name: string
  email: string
  knltb_rating?: number
  cic_rating?: number
  vip_tier?: string
  relationship: string
}

export interface FamilyResponse {
  links: FamilyLink[]
  children: FamilyChildSummary[]
}

export function useFamily(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.family,
    queryFn: () => api.get<FamilyResponse>('/family'),
    enabled: session && enabled,
  })
}

export function useFamilyMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.family })
    qc.invalidateQueries({ queryKey: QK.bookings })
    qc.invalidateQueries({ queryKey: QK.invoices })
    qc.invalidateQueries({ queryKey: QK.userPackages })
    qc.invalidateQueries({ queryKey: QK.adminSystem })
  }
  return {
    linkFamily: useMutation({
      mutationFn: (payload: { parent_id: string; child_id: string; relationship?: string }) =>
        api.post<{ parent_id: string; child_id: string; relationship: string }>('/family', payload),
      onSuccess: invalidate,
    }),
    unlinkFamily: useMutation({
      mutationFn: ({ parentId, childId }: { parentId: string; childId: string }) =>
        api.delete<{ success: boolean }>(`/family/${parentId}/${childId}`),
      onSuccess: invalidate,
    }),
  }
}

// ─── Phase 12: Announcements, Skill Assessments, Stringing & Promo Codes ────

export function useAnnouncements(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.announcements,
    queryFn: () => api.get<Announcement[]>('/announcements'),
    enabled: session && enabled,
  })
}

export function useAnnouncementMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.announcements })
    qc.invalidateQueries({ queryKey: QK.notifications })
    qc.invalidateQueries({ queryKey: QK.adminSystem })
  }
  return {
    createAnnouncement: useMutation({
      mutationFn: (payload: {
        title: string
        body: string
        priority?: 'info' | 'warning' | 'urgent'
        club_id?: string
        pinned?: boolean
        broadcast?: boolean
      }) => api.post<Announcement>('/announcements', payload),
      onSuccess: invalidate,
    }),
    deleteAnnouncement: useMutation({
      mutationFn: (id: string) => api.delete<{ success: boolean }>(`/announcements/${id}`),
      onSuccess: invalidate,
    }),
  }
}

export function usePlayerAssessments(playerId?: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.playerAssessments(playerId),
    queryFn: () => api.get<PlayerAssessment[]>(`/players/${playerId}/assessments`),
    enabled: session && Boolean(playerId),
  })
}

export function useAddPlayerAssessment(playerId?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: {
      serve: number
      forehand: number
      backhand: number
      volley: number
      movement: number
      mental: number
      summary?: string
    }) => api.post<PlayerAssessment>(`/players/${playerId}/assessments`, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.playerAssessments(playerId) })
      qc.invalidateQueries({ queryKey: QK.notifications })
      qc.invalidateQueries({ queryKey: QK.adminSystem })
    },
  })
}

export function useStringingOrders(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.stringing,
    queryFn: () => api.get<StringingOrder[]>('/stringing'),
    enabled: session && enabled,
  })
}

export function useStringingMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.stringing })
    qc.invalidateQueries({ queryKey: QK.notifications })
    qc.invalidateQueries({ queryKey: QK.transactions })
    qc.invalidateQueries({ queryKey: QK.adminSystem })
  }
  return {
    createStringingOrder: useMutation({
      mutationFn: (payload: {
        user_id?: string
        club_id?: string
        racket_model: string
        string_type: string
        tension_kg: number
        price?: number
        notes?: string
      }) => api.post<StringingOrder>('/stringing', payload),
      onSuccess: invalidate,
    }),
    updateStringingOrder: useMutation({
      mutationFn: ({
        id,
        data,
      }: {
        id: string
        data: { status?: StringingStatus; price?: number; notes?: string; record_payment?: boolean }
      }) => api.put<StringingOrder>(`/stringing/${id}`, data),
      onSuccess: invalidate,
    }),
    deleteStringingOrder: useMutation({
      mutationFn: (id: string) => api.delete<{ success: boolean }>(`/stringing/${id}`),
      onSuccess: invalidate,
    }),
  }
}

export function usePromoCodes(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.promoCodes,
    queryFn: () => api.get<PromoCode[]>('/promo-codes'),
    enabled: session && enabled,
  })
}

export function usePromoMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.promoCodes })
    qc.invalidateQueries({ queryKey: QK.adminSystem })
  }
  return {
    createPromoCode: useMutation({
      mutationFn: (payload: {
        code: string
        discount_type: 'percent' | 'fixed'
        discount_value: number
        max_uses?: number
        expires_at?: string
      }) => api.post<PromoCode>('/promo-codes', payload),
      onSuccess: invalidate,
    }),
    deletePromoCode: useMutation({
      mutationFn: (id: string) => api.delete<{ success: boolean }>(`/promo-codes/${id}`),
      onSuccess: invalidate,
    }),
    validatePromoCode: useMutation({
      mutationFn: (payload: { code: string; package_id?: string; amount?: number }) =>
        api.post<{
          valid: boolean
          code: string
          discount_type: 'percent' | 'fixed'
          discount_value: number
          original_price: number
          discount_amount: number
          final_price: number
        }>('/promo-codes/validate', payload),
    }),
  }
}

// ─── Phase 13: Court Rentals, Videos, Achievements & Scheduled Backups ──────

export function useCourtRentals(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.courtRentals,
    queryFn: () => api.get<CourtRental[]>('/court-rentals'),
    enabled: session && enabled,
  })
}

export function useCourtRentalMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.courtRentals })
    qc.invalidateQueries({ queryKey: QK.invoices })
    qc.invalidateQueries({ queryKey: QK.transactions })
    qc.invalidateQueries({ queryKey: QK.notifications })
    qc.invalidateQueries({ queryKey: QK.adminSystem })
  }
  return {
    createCourtRental: useMutation({
      mutationFn: (payload: {
        user_id?: string
        club_id: string
        court_id: string
        date: string
        start_time: string
        duration: number
        notes?: string
      }) => api.post<{ rental: CourtRental; invoice: Invoice }>('/court-rentals', payload),
      onSuccess: invalidate,
    }),
    cancelCourtRental: useMutation({
      mutationFn: (id: string) => api.delete<{ success: boolean }>(`/court-rentals/${id}`),
      onSuccess: invalidate,
    }),
  }
}

export function usePlayerVideos(playerId?: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.playerVideos(playerId),
    queryFn: () => api.get<PlayerVideo[]>(`/players/${playerId}/videos`),
    enabled: session && Boolean(playerId),
  })
}

export function usePlayerVideoMutations(playerId?: string) {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.playerVideos(playerId) })
    qc.invalidateQueries({ queryKey: QK.playerAchievements(playerId) })
    qc.invalidateQueries({ queryKey: QK.notifications })
    qc.invalidateQueries({ queryKey: QK.adminSystem })
  }
  return {
    addPlayerVideo: useMutation({
      mutationFn: (payload: {
        title: string
        video_url: string
        category?: string
        timestamp_notes?: string
      }) => api.post<PlayerVideo>(`/players/${playerId}/videos`, payload),
      onSuccess: invalidate,
    }),
    deletePlayerVideo: useMutation({
      mutationFn: (videoId: string) =>
        api.delete<{ success: boolean }>(`/players/${playerId}/videos/${videoId}`),
      onSuccess: invalidate,
    }),
  }
}

export function usePlayerAchievements(playerId?: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.playerAchievements(playerId),
    queryFn: () => api.get<PlayerAchievements>(`/players/${playerId}/achievements`),
    enabled: session && Boolean(playerId),
  })
}

export function useRunBackup() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () =>
      api.post<{ filename: string; size_bytes: number; total_backups: number }>(
        '/admin/backups/run',
        {},
      ),
      onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.adminSystem })
    },
  })
}

// ─── Phase 14: KNLTB Competition Teams ───────────────────────────────────────

export function useTeams(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.teams,
    queryFn: () => api.get<CompetitionTeam[]>('/teams'),
    enabled: session && enabled,
  })
}

export function useTeamMutations() {
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: QK.teams })
    qc.invalidateQueries({ queryKey: QK.notifications })
    qc.invalidateQueries({ queryKey: QK.adminSystem })
  }
  return {
    createTeam: useMutation({
      mutationFn: (payload: {
        name: string
        division: string
        club_id?: string
        captain_id?: string
        season?: string
        member_ids?: string[]
      }) => api.post<CompetitionTeam>('/teams', payload),
      onSuccess: invalidate,
    }),
    deleteTeam: useMutation({
      mutationFn: (id: string) => api.delete<{ success: boolean }>(`/teams/${id}`),
      onSuccess: invalidate,
    }),
    addTeamMember: useMutation({
      mutationFn: ({ teamId, user_id, role }: { teamId: string; user_id: string; role?: string }) =>
        api.post<{ team_id: string; user_id: string; role: string }>(`/teams/${teamId}/members`, {
          user_id,
          role,
        }),
      onSuccess: invalidate,
    }),
    removeTeamMember: useMutation({
      mutationFn: ({ teamId, userId }: { teamId: string; userId: string }) =>
        api.delete<{ success: boolean }>(`/teams/${teamId}/members/${userId}`),
      onSuccess: invalidate,
    }),
    createFixture: useMutation({
      mutationFn: ({
        teamId,
        data,
      }: {
        teamId: string
        data: {
          match_date: string
          match_time?: string
          opponent_team: string
          is_home?: boolean
          location?: string
        }
      }) => api.post<TeamFixture>(`/teams/${teamId}/fixtures`, data),
      onSuccess: invalidate,
    }),
    setFixtureAvailability: useMutation({
      mutationFn: ({
        fixtureId,
        status,
        user_id,
        note,
      }: {
        fixtureId: string
        status: 'available' | 'reserve' | 'unavailable'
        user_id?: string
        note?: string
      }) => api.put(`/fixtures/${fixtureId}/availability`, { status, user_id, note }),
      onSuccess: invalidate,
    }),
    setFixtureScore: useMutation({
      mutationFn: ({
        fixtureId,
        home_score,
        away_score,
      }: {
        fixtureId: string
        home_score: number
        away_score: number
      }) => api.put<TeamFixture>(`/fixtures/${fixtureId}/score`, { home_score, away_score }),
      onSuccess: invalidate,
    }),
  }
}

// ─── Academy Billing & Gateway Settings ──────────────────────────────────────

export type BillingProfileId = 'lessons' | 'sales'

/** Company details per billing profile, as shown on invoices and mandate forms. */
export interface BillingProfilePublic {
  id: BillingProfileId
  label: string
  company_name: string
  company_address: string
  kvk_number: string
  vat_number: string
  iban: string
  sepa_creditor_id: string
  vat_rate: number
  invoice_footer: string
  online_payments: boolean
}

export interface BillingProfileAdmin extends Omit<BillingProfilePublic, 'online_payments'> {
  invoice_prefix: string
  payment_term_days: number
  online_payments: number
  next_invoice_seq: number
}

export interface AdminBillingSettings {
  payment_provider: 'auto' | 'mollie' | 'stripe' | 'tikkie' | 'direct'
  email_from: string
  mollie_configured: boolean
  mollie_masked: string
  stripe_configured: boolean
  stripe_masked: string
  resend_configured: boolean
  resend_masked: string
  tikkie_configured: boolean
  tikkie_masked: string
  tikkie_app_token_configured: boolean
  tikkie_sandbox: boolean
  tikkie_webhook_subscribed: boolean
  tikkie_webhook_error?: string
  active_payment_config: {
    provider: 'mollie' | 'stripe' | 'tikkie' | 'simulation'
    live: boolean
    supportedMethods: ('sepa' | 'wero' | 'ideal')[]
  }
}

export function useBillingProfiles() {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.billingProfiles,
    queryFn: () => api.get<BillingProfilePublic[]>('/billing-profiles'),
    enabled: session,
  })
}

export function useAdminBillingProfiles(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['admin-billing-profiles'],
    queryFn: () => api.get<BillingProfileAdmin[]>('/admin/billing-profiles'),
    enabled: session && enabled,
  })
}

export function useUpdateBillingProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: BillingProfileId; data: Partial<Omit<BillingProfileAdmin, 'online_payments'>> & { online_payments?: boolean } }) =>
      api.put<BillingProfileAdmin>(`/admin/billing-profiles/${id}`, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-billing-profiles'] })
      qc.invalidateQueries({ queryKey: QK.billingProfiles })
      qc.invalidateQueries({ queryKey: ['mandateTerms'] })
    },
  })
}

export function useAdminBillingSettings(enabled = true) {
  const { session } = useAuth()
  return useQuery({
    queryKey: QK.billingSettings,
    queryFn: () => api.get<AdminBillingSettings>('/admin/billing-settings'),
    enabled: session && enabled,
  })
}

export function useUpdateBillingSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: {
      payment_provider?: 'auto' | 'mollie' | 'stripe' | 'tikkie' | 'direct'
      email_from?: string
      mollie_api_key?: string
      stripe_secret_key?: string
      resend_api_key?: string
      clear_mollie_key?: boolean
      clear_stripe_key?: boolean
      clear_resend_key?: boolean
      tikkie_api_key?: string
      tikkie_app_token?: string
      tikkie_sandbox?: boolean
      clear_tikkie_key?: boolean
    }) => api.put<AdminBillingSettings>('/admin/billing-settings', payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.billingSettings })
      qc.invalidateQueries({ queryKey: QK.paymentConfig })
      qc.invalidateQueries({ queryKey: QK.adminSystem })
    },
  })
}
