export type UserRole = 'trainee' | 'coach' | 'manager' | 'owner' | 'beta_tester';
export type VIPTier = 'standard' | 'priority' | 'gold' | 'platinum';
export type BookingStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled';
export type EventType = 'tournament' | 'masterclass' | 'clinic' | 'social';
export type EventStatus = 'draft' | 'open' | 'restricted' | 'full' | 'in_progress' | 'completed' | 'cancelled';
export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue' | 'cancelled';
export type MandateStatus = 'active' | 'pending' | 'cancelled';
export type PackageType = 'one_time' | 'recurring';
export type PaymentMethod = 'sepa' | 'wero';

export interface UserPaymentConfig {
  user_id: string;
  allowed_methods: PaymentMethod[];
  preferred_method?: PaymentMethod;
  wero_phone?: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  phone?: string;
  date_of_birth?: string;
  role: UserRole;
  vip_tier: VIPTier;
  knltb_rating?: number;
  cic_rating?: number;
  avatar_url?: string;
  created_at: string;
  last_login?: string;
  is_active?: boolean;
  stripe_connect_id?: string;
  club_ids?: string[];
  allowed_payment_methods?: PaymentMethod[];
}

export interface Club {
  id: string;
  name: string;
  location: string;
  courts_day: number;
  courts_evening: number;
  facilities: string[];
  hourly_rate: number;
  evening_rate: number;
  sort_order?: number;
  created_at: string;
}

export interface Package {
  id: string;
  name: string;
  description: string;
  price: number;
  lessons: number;
  validity_days: number;
  lesson_duration: number;
  available_days: string[];
  available_times: string[];
  package_type: PackageType;
  club_id?: string;
  vip_tier_required?: VIPTier;
  vip_tier_upgrade?: VIPTier;
  active: boolean;
  no_membership?: boolean;
  age_group?: 'youth' | 'adult' | null;
  group_size?: string | null;
  weeks?: number | null;
  location?: string | null;
  court_type?: 'indoor' | 'outdoor' | null;
  course_code?: string | null;
  lesson_time?: string | null;
  private_lesson?: boolean;
  duo_lesson?: boolean;
  created_at: string;
}

export interface UserPackage {
  id: string;
  user_id: string;
  user_name?: string;
  package_id: string;
  package?: Package;
  lessons_remaining: number;
  lessons_total: number;
  expires_at: string;
  purchased_at: string;
  active: boolean;
}

export interface Court {
  id: string;
  club_id: string;
  name: string;
  surface: string;
  indoor: boolean;
  has_lighting: boolean;
  status: 'active' | 'maintenance';
}

export interface RatingEntry {
  id: string;
  user_id: string;
  knltb_rating?: number | null;
  cic_rating?: number | null;
  notes?: string | null;
  recorded_by?: string | null;
  recorded_at: string;
}

export type GoalCategory = 'technique' | 'tactics' | 'fitness' | 'mental' | 'matchplay';

export interface PlayerGoal {
  id: string;
  user_id: string;
  coach_id?: string | null;
  title: string;
  category: GoalCategory;
  target_date?: string | null;
  progress: number;
  status: 'active' | 'completed';
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookingParticipant {
  user_id: string;
  full_name: string;
  attendance?: string;
}

export interface Booking {
  id: string;
  user_id: string;
  coach_id: string;
  club_id: string;
  court_id?: string;
  court_name?: string;
  court_surface?: string;
  court_indoor?: boolean;
  user_package_id?: string;
  date: string;
  start_time: string;
  end_time: string;
  duration: number;
  status: BookingStatus;
  lesson_type?: 'private' | 'group';
  max_participants?: number;
  recurrence_group_id?: string;
  notes?: string;
  coach_notes?: string;
  attendance?: string;
  drill_template_id?: string;
  drill_title?: string;
  drill_description?: string;
  participants?: BookingParticipant[];
  user?: User;
  coach?: User;
  club?: Club;
  created_at: string;
}

export interface DrillTemplate {
  id: string;
  title: string;
  category: string;
  duration_minutes: number;
  level: string;
  description: string;
  created_by?: string;
  created_at?: string;
}

export interface FamilyLink {
  id?: string;
  parent_id: string;
  child_id: string;
  relationship: string;
  parent_name?: string;
  child_name?: string;
  child_email?: string;
  child_knltb_rating?: number;
  child_cic_rating?: number;
  created_at?: string;
}

export interface CoachAvailability {
  id: string;
  coach_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  club_id?: string;
}

export interface Event {
  id: string;
  title: string;
  description: string;
  event_type: EventType;
  date: string;
  start_time: string;
  end_time: string;
  location: string;
  club_id?: string;
  capacity: number;
  registered_count: number;
  ticket_price: number;
  member_discount: number;
  divisions: string[];
  entry_requirements?: string;
  junior_only: boolean;
  vip_only: boolean;
  status: EventStatus;
  created_by: string;
  created_at: string;
}

export interface EventRegistration {
  id: string;
  event_id: string;
  user_id: string;
  division?: string;
  paid: boolean;
  registered_at: string;
  user?: User;
}

export interface TournamentMatch {
  id: string;
  event_id: string;
  round: number;
  match_number: number;
  player1_id?: string;
  player2_id?: string;
  player1_score?: number;
  player2_score?: number;
  winner_id?: string;
  scheduled_at?: string;
  player1?: User;
  player2?: User;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  user_id: string;
  amount: number;
  vat_amount: number;
  description: string;
  status: InvoiceStatus;
  due_date: string;
  billing_profile_id?: 'lessons' | 'sales';
  /** Invoice lines; absent on single-line invoices. amount is incl. VAT. */
  lines?: { description: string; amount: number; vat_rate: number; vat_amount: number }[];
  in_sepa_batch?: boolean;
  paid_at?: string;
  created_at: string;
  user?: User;
}

export interface SepaMandate {
  id: string;
  user_id: string;
  iban: string;
  account_holder: string;
  status: MandateStatus;
  created_at: string;
  approved_at?: string;
  reference?: string;
  billing_profile_id?: 'lessons' | 'sales';
  mandate_type?: 'recurring' | 'one_off';
  one_off_invoice_id?: string;
  place?: string;
  /** Set when the member agreed online; only these mandates are collected. */
  consent_at?: string;
  consent_text?: string;
  user?: User;
}

export interface Transaction {
  id: string;
  user_id: string;
  amount: number;
  type: 'income' | 'expense';
  description: string;
  category: string;
  reference_id?: string;
  created_at: string;
}

export interface CoachPayout {
  id: string;
  coach_id: string;
  amount: number;
  status: 'pending' | 'approved' | 'paid' | 'rejected';
  period_start: string;
  period_end: string;
  lessons_count: number;
  requested_at: string;
  processed_at?: string;
  coach?: User;
}

export interface ChatConversation {
  id: string;
  name?: string;
  is_group: boolean;
  created_by: string;
  created_at: string;
  last_message?: ChatMessage;
  participants?: ChatParticipant[];
  unread_count?: number;
}

export interface ChatParticipant {
  id: string;
  conversation_id: string;
  user_id: string;
  joined_at: string;
  user?: User;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  read_by: string[];
  sender?: User;
}

export interface Group {
  id: string;
  name: string;
  description?: string;
  created_by: string;
  conversation_id?: string;
  members: GroupMember[];
  created_at: string;
}

export interface GroupMember {
  id: string;
  group_id: string;
  user_id: string;
  user?: User;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  link?: string;
  created_at: string;
}

export interface NotificationPreferences {
  booking_confirmations: boolean;
  booking_reminders: boolean;
  chat_messages: boolean;
  event_announcements: boolean;
  invoice_reminders: boolean;
  payment_confirmations: boolean;
  schedule_changes: boolean;
  tournament_updates: boolean;
  package_expiration: boolean;
  marketing_emails: boolean;
}

export interface TraineePreferences {
  skill_level: string;
  strengths: string[];
  preferred_days: string[];
  preferred_times: string[];
  preferred_clubs: string[];
  notes?: string;
}

export interface ClubFinancials {
  club_id: string;
  total_income: number;
  total_expenses: number;
  court_rental: number;
  vat: number;
  net_profit: number;
  profitable: boolean;
}

export interface ReportData {
  total_revenue: number;
  total_expenses: number;
  net_income: number;
  vat_total: number;
  active_users: number;
  vip_members: number;
  invoices_paid: number;
  invoices_pending: number;
  invoices_overdue: number;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  priority: 'info' | 'warning' | 'urgent';
  club_id?: string | null;
  club_name?: string | null;
  author_name?: string | null;
  pinned: boolean;
  active: boolean;
  created_by?: string | null;
  expires_at?: string | null;
  created_at: string;
}

export interface PlayerAssessment {
  id: string;
  user_id: string;
  coach_id?: string | null;
  coach_name?: string | null;
  serve: number;
  forehand: number;
  backhand: number;
  volley: number;
  movement: number;
  mental: number;
  summary?: string | null;
  recorded_at: string;
}

export type StringingStatus = 'queued' | 'in_progress' | 'ready' | 'picked_up';

export interface StringingOrder {
  id: string;
  user_id: string;
  user_name?: string;
  club_id?: string | null;
  club_name?: string | null;
  racket_model: string;
  string_type: string;
  tension_kg: number;
  price: number;
  status: StringingStatus;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PromoCode {
  id: string;
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  max_uses?: number | null;
  uses_count: number;
  expires_at?: string | null;
  active: boolean;
  created_at: string;
}

export interface CourtRental {
  id: string;
  user_id: string;
  user_name?: string;
  club_id: string;
  club_name?: string;
  court_id: string;
  court_name?: string;
  court_surface?: string;
  court_indoor?: boolean;
  date: string;
  start_time: string;
  end_time: string;
  duration: number;
  price: number;
  status: 'confirmed' | 'cancelled';
  invoice_id?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface PlayerVideo {
  id: string;
  user_id: string;
  coach_id?: string | null;
  coach_name?: string | null;
  title: string;
  video_url: string;
  category: string;
  timestamp_notes?: string | null;
  recorded_at: string;
}

export interface PlayerAchievementBadge {
  id: string;
  unlocked: boolean;
  progress: number;
  target: number;
}

export interface PlayerAchievements {
  user_id: string;
  xp: number;
  level: number;
  next_level_xp: number;
  active_weeks: number;
  completed_lessons: number;
  ladder_wins: number;
  goals_completed: number;
  assessments_count: number;
  videos_count: number;
  court_rentals_count: number;
  badges: PlayerAchievementBadge[];
}

export interface TeamMember {
  team_id: string;
  user_id: string;
  role: 'captain' | 'player' | string;
  full_name: string;
  knltb_rating?: number | null;
  cic_rating?: number | null;
}

export interface FixtureAvailability {
  fixture_id: string;
  user_id: string;
  user_name?: string;
  status: 'available' | 'reserve' | 'unavailable';
  note?: string | null;
  updated_at?: string;
}

export interface TeamFixture {
  id: string;
  team_id: string;
  match_date: string;
  match_time: string;
  opponent_team: string;
  is_home: boolean;
  location?: string | null;
  home_score?: number | null;
  away_score?: number | null;
  status: 'scheduled' | 'completed';
  availability: FixtureAvailability[];
}

export interface CompetitionTeam {
  id: string;
  name: string;
  division: string;
  club_id?: string | null;
  club_name?: string | null;
  captain_id?: string | null;
  captain_name?: string | null;
  season: string;
  members: TeamMember[];
  fixtures: TeamFixture[];
  created_at: string;
}
