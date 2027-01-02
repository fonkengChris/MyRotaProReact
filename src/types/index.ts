// User types
export interface User {
  id: string
  name: string
  email: string
  phone: string
  role: UserRole
  homes: Array<{
    home_id: string | { id: string; name?: string }
    is_default: boolean
  }>
  default_home_id?: string
  // Homes reached through the key worker's service users (from /auth/me).
  service_user_home_ids?: string[]
  // Effective key worker access (from /auth/me and login). Absent for other roles.
  access?: KeyWorkerAccess
  // Per-person access exceptions. Only returned to admins.
  key_worker_access?: Partial<KeyWorkerAccess>
  type: 'fulltime' | 'parttime' | 'bank'
  min_hours_per_week: number
  annual_leave_entitlement_days?: number
  // Individual hourly pay (GBP). Only returned to admins.
  hourly_rate?: number
  is_active: boolean
  skills: Skill[]
  preferred_shift_types: ShiftType[]
  max_hours_per_week: number
  // Set after an admin password reset; the user is sent to Settings › Password.
  must_change_password?: boolean
  created_at: string
  updated_at: string
}

export type UserRole = 'admin' | 'key_worker' | 'senior_staff' | 'support_worker'

export type KeyWorkerAccessLevel = 'hidden' | 'view' | 'full'
export type KeyWorkerPageVisibility = 'hidden' | 'visible'

export interface KeyWorkerAccess {
  staff: KeyWorkerAccessLevel
  weekly_schedules: KeyWorkerAccessLevel
  rota: KeyWorkerAccessLevel
  shift_selection: KeyWorkerPageVisibility
  shift_swaps: KeyWorkerPageVisibility
  my_hours: KeyWorkerPageVisibility
  clock_for_others: KeyWorkerPageVisibility
  service_users: 'all' | 'own'
  home_scope: 'all' | 'own'
}

export interface KeyWorkerAccessResponse {
  settings: KeyWorkerAccess
  defaults: KeyWorkerAccess
}

// A person supported by the organisation. Lives in one home; supported by key workers,
// who gain access to that home (and its staff) through them.
export interface ServiceUser {
  id: string
  name: string
  home_id: string | Home
  key_worker_ids: Array<string | Pick<User, 'id' | 'name' | 'email' | 'phone' | 'role'>>
  // Allocated 1:1 support hours per week (differs per person).
  one_to_one_hours_per_week?: number | null
  notes?: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface ServiceUserFormData {
  name: string
  home_id: string
  key_worker_ids: string[]
  one_to_one_hours_per_week?: number | null
  notes?: string
  is_active: boolean
}

// One home in a key worker's caseload: the home, their service users there, and its staff.
export interface KeyWorkerCaseloadEntry {
  home: Home
  service_users: ServiceUser[]
  staff: User[]
}

// `long_shift`: may work shifts over 8 working hours (e.g. 12h days); without it staff are limited to 8h shifts.
export type Skill = 'medication' | 'personal_care' | 'domestic_support' | 'social_support' | 'specialist_care' | 'long_shift'

/**
 * Must match `shift_type` enum on the Shift model (`MyRotaProNode/models/Shift.js`).
 * - `night-wake`: waking night — full shift length counts as regular paid hours (no sleep-in deduction)
 * - `night-sleep`: sleeping night — the last N hours (default 9, admin-editable) are sleep-in, excluded from paid work; any earlier hours are regular paid hours
 * - `night` (legacy): treated like waking night for hours (full span = paid work)
 * - `one_to_one`: admin-created support for one service user (never templated). Every other
 *   type is a "background" shift. A 1-to-1 inside the staff member's own background shift
 *   adds no paid hours; only time outside their background shifts counts.
 */
export type ShiftType =
  | 'morning'
  | 'day'
  | 'afternoon'
  | 'evening'
  | 'night-wake'
  | 'night-sleep'
  | 'night' // legacy; use night-wake or night-sleep for new shifts
  | 'overtime'
  | 'long_day'
  | 'one_to_one'
  | 'none'
  | 'split'

/** Human-readable labels for UI (selects, badges). */
export const SHIFT_TYPE_LABELS: Record<ShiftType, string> = {
  morning: 'Morning',
  day: 'Day',
  afternoon: 'Afternoon',
  evening: 'Evening',
  'night-wake': 'Waking night',
  'night-sleep': 'Sleeping night',
  night: 'Night',
  overtime: 'Overtime',
  long_day: 'Long day',
  one_to_one: '1-to-1',
  none: 'None',
  split: 'Split',
}

export function formatShiftTypeLabel(shiftType: string | undefined | null): string {
  if (!shiftType) return 'Standard'
  if (Object.prototype.hasOwnProperty.call(SHIFT_TYPE_LABELS, shiftType)) {
    return SHIFT_TYPE_LABELS[shiftType as ShiftType]
  }
  return shiftType
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

// Authentication types
export interface LoginCredentials {
  email: string
  password: string
}

// Payload for an admin creating a new user (there is no public self-registration).
export interface CreateUserData {
  name: string
  email: string
  phone: string
  password: string
  role: UserRole
  type?: 'fulltime' | 'parttime' | 'bank'
  annual_leave_entitlement_days?: number
  hourly_rate?: number
  home_id?: string
}

export interface AuthResponse {
  user: User
  token: string
  permissions: UserPermissions
}

export interface UserPermissions {
  can_manage_users: boolean
  can_manage_rotas: boolean
  can_approve_requests: boolean
  can_view_all_homes: boolean
  can_manage_homes: boolean
  can_use_ai_solver: boolean
  can_allocate_homes: boolean
}

// Direct messages (1:1)
export interface Message {
  id: string
  from_user_id: string
  to_user_id: string
  body: string
  // Button under the body on system notifications (e.g. "Open shift on rota"); url is an app path.
  link?: { url: string; label: string } | null
  read_at: string | null
  created_at: string | null
  edited_at?: string | null
  // Set when the sender deleted the message; body is then empty.
  deleted_at?: string | null
}

export interface MessageUserBrief {
  id: string
  name: string
  email: string
  role: UserRole
}

export interface MessageConversationSummary {
  other_user: MessageUserBrief
  last_body: string
  last_at: string
  last_from_me: boolean
  last_deleted?: boolean
  unread_count: number
}

export interface MessageThreadResponse {
  other_user: MessageUserBrief
  messages: Message[]
}

// Home types
export type HomeServiceType = 'supported_living' | 'community_outreach' | 'day_centre'

export interface Home {
  id: string
  name: string
  location: Location
  manager_id: string | { id: string; name: string; email: string }
  contact_info: ContactInfo
  capacity: number
  operating_hours: OperatingHours
  break_policy?: BreakPolicy
  service_type?: HomeServiceType
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface BreakDeductionTier {
  min_hours: number
  deduction_hours: number
}

export interface BreakPolicy {
  enabled: boolean
  tiers: BreakDeductionTier[]
}

export interface Location {
  address: string
  city: string
  postcode: string
  coordinates?: {
    lat: number
    lng: number
  }
}

export interface ContactInfo {
  phone: string
  email: string
}

// Company-wide settings (help/emergency contacts + shift-start checklist),
// managed by admins and shown to staff on their profile.
export interface OrgContact {
  label: string
  number: string
  notes?: string
}

export interface ShiftTips {
  core: string[]
  day: string[]
  night: string[]
  escalation: string[]
}

// Recurring key-worker responsibilities shown on Key Worker Home (static prompts).
export interface KeyWorkerTasks {
  daily: string[]
  weekly: string[]
  monthly: string[]
}

export interface OrganizationSettings {
  company_contacts: OrgContact[]
  emergency_contacts: OrgContact[]
  shift_tips: ShiftTips
  key_worker_tasks?: KeyWorkerTasks
  updated_at?: string
}

export interface OperatingHours {
  start: string
  end: string
}

// Service types
export interface Service {
  id: string
  name: string
  description: string
  home_ids: string[]
  category: ServiceCategory
  required_skills: Skill[]
  min_staff_count: number
  max_staff_count: number
  duration_hours: number
  is_24_hour: boolean
  priority_level: PriorityLevel
  is_active: boolean
  created_at: string
  updated_at: string
}

export type ServiceCategory = 'personal_care' | 'medical' | 'domestic' | 'social' | 'specialist'

export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical'

// Shift types
export interface Shift {
  id: string
  home_id: string | { id: string; name: string; location: Location }
  service_id: string | { id: string; name: string; category: string }
  date: string
  start_time: string
  end_time: string
  shift_type: ShiftType
  /** Only on `one_to_one` shifts; populated with the name by list/detail endpoints. */
  service_user_id?: string | { _id?: string; id?: string; name: string } | null
  /** Which rota: 'staff' (default, the home rota) or 'key_worker' (a key worker's visit). */
  rota?: ShiftRota
  /** Key worker visits only: optional service users the visit is for (populated on rota reads). */
  service_user_ids?: Array<string | { _id?: string; id?: string; name: string }>
  required_staff_count: number
  assigned_staff: StaffAssignment[]
  is_urgent: boolean
  notes?: string
  is_active: boolean
  created_at: string
  updated_at: string
  duration_hours: number
  /** Set by API for sleeping-night shifts: unpaid sleep-in portion. */
  sleep_in_hours?: number
  /** Paid working hours before break rules (excludes sleep-in on night-sleep). */
  paid_work_hours?: number
  status: ShiftStatus
}

/** Service user id of a 1-to-1 shift, whether or not the API populated it. */
export function shiftServiceUserId(shift: Pick<Shift, 'service_user_id'>): string | null {
  const su = shift.service_user_id
  if (!su) return null
  if (typeof su === 'string') return su
  return su.id || su._id || null
}

/** Service user name of a populated 1-to-1 shift. */
export function shiftServiceUserName(shift: Pick<Shift, 'service_user_id'>): string | null {
  const su = shift.service_user_id
  return su && typeof su === 'object' ? su.name : null
}

export type ShiftRota = 'staff' | 'key_worker'

/** Key worker rota shift (a key worker's visit), kept out of home staffing. */
export function isKeyWorkerShift(shift: Pick<Shift, 'rota'> | null | undefined): boolean {
  return shift?.rota === 'key_worker'
}

export type KeyWorkerPatternShiftType = 'morning' | 'day' | 'afternoon' | 'evening' | 'night-wake' | 'night-sleep' | 'night' | 'long_day' | 'split'

/** One repeating visit in a key worker's weekly pattern. weekday: 1 = Monday ... 7 = Sunday. */
export interface KeyWorkerPatternEntry {
  _id?: string
  weekday: number
  home_id: string
  service_id?: string | null
  start_time: string
  end_time: string
  shift_type: KeyWorkerPatternShiftType
  service_user_ids: string[]
  notes?: string
}

export interface KeyWorkerPattern {
  user_id: string
  entries: KeyWorkerPatternEntry[]
  effective_from: string | null
  effective_to: string | null
  is_active: boolean
}

export interface KeyWorkerPatternRow {
  user: { _id: string; name: string; email: string }
  pattern: KeyWorkerPattern
}

/** Key worker rota shift as returned by GET /key-worker-rota/week (relations populated). */
export interface KeyWorkerRotaShift extends Omit<Shift, 'home_id' | 'assigned_staff' | 'service_user_ids'> {
  _id: string
  home_id: { _id: string; id?: string; name: string; service_type?: string }
  service_user_ids: Array<{ _id: string; id?: string; name: string }>
  assigned_staff: Array<Omit<StaffAssignment, 'user_id'> & { user_id: { _id: string; id?: string; name: string } | null }>
}

export interface KeyWorkerRotaWeek {
  start: string
  end: string
  has_drafts: boolean
  shifts: KeyWorkerRotaShift[]
}

/** A published key worker visit, as shown to staff at the home. */
export interface KeyWorkerVisit {
  shift_id: string
  date: string
  start_time: string
  end_time: string
  home_id: string
  home_name: string
  key_worker_id: string
  key_worker_name: string
}

export interface ApplyKeyWorkerPatternsResult {
  shifts_created: number
  skipped: Array<{ user_id: string; date: string; reason: string }>
}

export function isOneToOneShift(shift: Pick<Shift, 'shift_type'> | null | undefined): boolean {
  return shift?.shift_type === 'one_to_one'
}

export interface HandoverStaff {
  id: string
  name: string
  phone: string | null
  is_you: boolean
}

export interface HandoverSide {
  shifts: Array<Pick<Shift, 'id' | 'date' | 'start_time' | 'end_time' | 'shift_type'>>
  staff: HandoverStaff[]
}

export interface ShiftHandover {
  previous: HandoverSide
  next: HandoverSide
}

export interface StaffAssignment {
  user_id: string
  status: AssignmentStatus
  assigned_at: string
  note?: string
  rest_exception_status?: RestExceptionStatus
  hours_cap_exception_status?: RestExceptionStatus
  hours_cap_exception_hours?: number | null
  clock_in_time?: string | null
  clock_out_time?: string | null
  attendance_status?: AttendanceStatus
  /** Unpublished auto-generated assignment: only rota editors see it, staff aren't told yet. */
  is_draft?: boolean
  /** The timetable whose publish allocates this draft; null for Rota Editor drafts. */
  draft_timetable_id?: string | null
}

export type RestExceptionStatus = 'none' | 'pending' | 'confirmed'

// Held pending admin review (short rest or over the weekly hours limit): shown as
// "Pending" on the rota and can't be clocked into until approved.
export function isAwaitingApproval(assignment: Pick<StaffAssignment, 'rest_exception_status' | 'hours_cap_exception_status'> | null | undefined): boolean {
  return assignment?.rest_exception_status === 'pending' || assignment?.hours_cap_exception_status === 'pending'
}

export type AssignmentStatus = 'assigned' | 'pending' | 'swapped' | 'declined'

export type AttendanceStatus = 'not_started' | 'clocked_in' | 'clocked_out' | 'missed'

export type ShiftStatus = 'unassigned' | 'understaffed' | 'fully_staffed' | 'overstaffed'

// Overtime request types
export interface OvertimeRequest {
  id: string
  _id?: string
  shift_id: string | Shift
  user_id: string | { id: string; name: string; email?: string; role?: string }
  home_id: string
  scheduled_end: string
  actual_clock_out: string
  requested_minutes: number
  reason?: string
  status: 'pending' | 'approved' | 'denied'
  approved_by?: string | { id: string; name: string }
  approved_at?: string
  denial_reason?: string
  submitted_at: string
}

// One flagged rest-exception assignment awaiting admin review (from /shifts/rest-exceptions).
export interface RestException {
  shift_id: string
  user: { id?: string; _id?: string; name?: string; email?: string; role?: string } | string
  date: string
  start_time: string
  end_time: string
  shift_type: ShiftType
  home_id: string
  service?: { id?: string; name?: string } | string | null
  rest_exception_status: RestExceptionStatus
  assigned_at: string
}

// A self-selected shift that takes a full-timer over the weekly cap, awaiting admin
// approval (from /shifts/hours-cap-exceptions).
export interface HoursCapException extends Omit<RestException, 'rest_exception_status'> {
  hours_cap_exception_status: RestExceptionStatus
  projected_weekly_hours: number | null
}

export interface ClockOutResponse {
  shift: Shift
  overtime_eligible: boolean
  extra_minutes: number
  scheduled_end: string
}

// Attendance / clock-in analysis types
export interface AttendanceLog {
  shift_id: string
  user_id: string
  user_name: string
  user_email: string | null
  user_role: string | null
  home_name: string | null
  service_name: string | null
  date: string
  start_time: string
  end_time: string
  shift_type: string
  scheduled_start: string
  scheduled_end: string
  scheduled_minutes: number
  attendance_status: AttendanceStatus
  clock_in_time: string | null
  clock_out_time: string | null
  worked_minutes: number | null
  minutes_late: number
  minutes_over: number
  is_late: boolean
  /** Held until an admin approves the shift; nobody can start it yet. */
  awaiting_approval: boolean
  /** A 1-to-1 inside their background shift: nothing to start (today view only). */
  covered_by_background: boolean
  /** Who started/ended the shift for the staff member, and why. Null = staff did it. */
  clock_in_recorded_by: string | null
  clock_in_recorded_reason: string | null
  clock_out_recorded_by: string | null
  clock_out_recorded_reason: string | null
}

/** Sent when someone starts or ends a shift for a staff member. */
export interface ClockForStaffRequest {
  user_id: string
  /** ISO instant; defaults to now on the server. */
  time?: string
  reason: string
}

export interface AttendanceSummary {
  total: number
  clocked_in: number
  clocked_out: number
  not_started: number
  missed: number
  late: number
}

export interface AttendanceLogsResponse {
  logs: AttendanceLog[]
  summary: AttendanceSummary
}

// Shift Swap types
export interface ShiftSwap {
  _id: string
  requester_shift_id: string | Shift
  target_shift_id: string | Shift
  requester_id: string | User
  target_user_id: string | User
  status: ShiftSwapStatus
  requester_message?: string
  response_message?: string
  /** Minimum-rest breaches this swap causes; both staff must consent to them. */
  rest_warnings?: string[]
  requester_rest_consent_at?: string | null
  target_rest_consent_at?: string | null
  conflict_check: {
    has_conflict: boolean
    conflict_details: Array<{
      type: string
      conflict_type?: string
      message: string
      user?: string
      conflictingShiftId?: string
      timeOffRequestId?: string
      existingSwapId?: string
      restPeriodMinutes?: number
    }>
  }
  requested_at: string
  responded_at?: string
  completed_at?: string
  expires_at: string
  home_id: string | Home
  created_at: string
  updated_at: string
  isExpired: boolean
  isActive: boolean
}

export type ShiftSwapStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'completed' | 'expired'

export interface ShiftSwapRequest {
  requester_shift_id: string
  target_shift_id: string
  /** Colleague on the target shift to swap with (required when it has several). */
  target_user_id?: string
  /** Consent to the swap's minimum-rest breaches (required when it has any). */
  rest_consent?: boolean
  requester_message?: string
}

export interface ShiftSwapResponse {
  response_message?: string
  rest_consent?: boolean
}

export interface AvailableSwap {
  user_shift: Shift
  target_shift: Shift
  potential_swappers: Array<{
    user_id: string
    name: string
    email: string
    /** Minimum-rest breaches swapping with this colleague would cause (needs consent). */
    rest_warnings?: string[]
  }>
}

export interface ShiftSwapStats {
  total: number
  pending: number
  approved: number
  rejected: number
  cancelled: number
  completed: number
  expired: number
}

// Weekly Schedule types
export interface WeeklyScheduleShift {
  service_id: string | { id: string; name: string; category: string }
  start_time: string
  end_time: string
  shift_type: ShiftType
  required_staff_count: number
  notes?: string
}

export interface WeeklyScheduleDay {
  is_active: boolean
  shifts: WeeklyScheduleShift[]
}

export interface WeeklySchedule {
  _id: string
  id: string
  home_id: string | { _id: string; name: string; location: { city: string } }
  schedule: {
    monday: WeeklyScheduleDay
    tuesday: WeeklyScheduleDay
    wednesday: WeeklyScheduleDay
    thursday: WeeklyScheduleDay
    friday: WeeklyScheduleDay
    saturday: WeeklyScheduleDay
    sunday: WeeklyScheduleDay
  }
  is_active: boolean
  totalWeeklyHours: number
  totalWeeklyShifts: number
  created_at: string
  updated_at: string
}

// Rota types
export interface Rota {
  id: string
  home_id: string
  service_id: string
  week_start_date: string
  week_end_date: string
  status: RotaStatus
  created_by: string
  shifts: string[]
  total_hours: number
  total_shifts: number
  notes?: string
  published_at?: string
  archived_at?: string
  created_at: string
  updated_at: string
  week_number: number
}

export type RotaStatus = 'draft' | 'published' | 'archived'

// Availability types
// available = any time; unavailable = not at all; partial = only start_time–end_time.
export type AvailabilityStatus = 'available' | 'unavailable' | 'partial'

export interface Availability {
  id: string
  user_id: string
  date: string
  status: AvailabilityStatus
  // Set only on partial days. An end at or before the start runs past midnight.
  start_time?: string
  end_time?: string
  is_available: boolean
  preferred_shift_type?: ShiftType
  notes?: string
  submitted_at: string
  updated_at: string
}

// Time off types
export interface TimeOffRequest {
  id: string
  user_id: string | User
  start_date: string
  end_date: string
  reason: string
  request_type: TimeOffType
  status: RequestStatus
  approved_by?: string | User
  approved_at?: string
  denial_reason?: string
  is_urgent: boolean
  home_leave_limit_warning?: HomeLeaveLimitWarning
  home_leave_limit_override?: { approved_by: string | User; approved_at: string }
  submitted_at: string
  updated_at: string
  duration_days: number
}

// Present when granting the leave would put more than `limit` staff from one home on
// leave at once; such requests need an admin to approve them.
export interface HomeLeaveLimitWarning {
  home_id: string
  home_name: string
  date: string
  staff_on_leave: string[]
  limit: number
  message: string
}

export type TimeOffType = 'annual_leave' | 'sick_leave' | 'personal_leave' | 'bereavement' | 'other'

export type RequestStatus = 'pending' | 'approved' | 'denied'

// AI Solver types
export interface AIGenerationRequest {
  week_start_date: string
  week_end_date: string
  home_ids: string | string[] // Support single home ID or array of home IDs
  service_id: string
  existing_shifts?: Shift[]
}

export interface AIGenerationResult {
  message: string
  data: {
    success: boolean
    assignments: RotaAssignment[]
    total_penalty: number
    constraints_violated: ConstraintViolation[]
    employment_distribution?: {
      fulltime: { total_hours: number; staff_count: number; average_hours: number }
      parttime: { total_hours: number; staff_count: number; average_hours: number }
      bank: { total_hours: number; staff_count: number; average_hours: number }
    }
    homes_processed?: number
    total_homes_considered?: number
    error?: string
  }
  summary?: string
}

export interface RotaAssignment {
  shift: Shift
  assignments: StaffAssignment[]
}

export interface ShiftAssignment {
  id: string
  shift_id: string
  user_id: string
  status: AssignmentStatus
  assigned_at: string
  note?: string
}

export interface ConstraintViolation {
  type: string
  shift: string
  message: string
}

// Constraint types
// Org-wide AI solver rules (GET/PUT /ai-solver/constraints). Mirrors
// MyRotaProNode/models/SolverSettings.js.
export type EmploymentType = 'fulltime' | 'parttime' | 'bank'

export interface SolverHoursRule {
  hard_max: number
  target_min: number
  band_upper: number
  over_penalty_threshold: number
  priority_soft_max: number
  below_target_bonus: number
  in_band_bonus: number
  over_penalty: number
  default_home_bonus: number
}

export interface SolverSettings {
  auto_assignable_roles: string[]
  min_rest_hours: number
  outreach_min_rest_hours: number
  consecutive_days_enabled: boolean
  max_consecutive_days: number
  same_shift_limit_enabled: boolean
  max_same_shift_in_a_row: number
  hours: Record<EmploymentType, SolverHoursRule>
  manual_assign_cap: { fulltime_hours: number; approver_roles: string[] }
  scoring: {
    non_preferred_shift_type_penalty: number
    default_home_sort_boost: number
  }
  fairness: {
    weekend_penalty_per_prior: number
    weekend_penalty_cap: number
    distribution_penalty_per_prior: number
    distribution_penalty_cap: number
  }
  type_mix: {
    fulltime_share: number
    fulltime_max_per_head: number
    parttime_share: number
    parttime_max_per_head: number
  }
  leave_limit: { max_staff_per_home: number }
  sleep_in: { sleep_hours: number; cap_hours: number }
  updated_at?: string
}

export interface SolverLockedRule {
  key: string
  name: string
  description: string
}

export interface SolverConstraintsResponse {
  settings: SolverSettings
  defaults: SolverSettings
  locked_rules: SolverLockedRule[]
  roles: string[]
}

export interface ConstraintWeight {
  id: string
  name: string
  description: string
  category: 'hard' | 'soft'
  weight: number
  is_active: boolean
  applies_to: 'all' | 'specific_home' | 'specific_service' | 'specific_role'
  target_id?: string
  constraint_type: ConstraintType
  parameters: Record<string, any>
  created_by: string
  created_at: string
  updated_at: string
}

export type ConstraintType = 
  | 'no_double_booking'
  | 'respect_time_off'
  | 'min_staff_required'
  | 'max_hours_per_week'
  | 'consecutive_days_limit'
  | 'preferred_shift_types'
  | 'skill_requirements'
  | 'even_distribution'
  | 'avoid_overtime'
  | 'preferred_services'

// API Response types
export interface ApiResponse<T> {
  data?: T
  message: string
  error?: string
  details?: any[]
}

export interface PaginatedResponse<T> {
  data: T[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

// Form types
export interface FormField {
  name: string
  label: string
  type: 'text' | 'email' | 'password' | 'select' | 'textarea' | 'date' | 'time' | 'number'
  required?: boolean
  options?: { value: string; label: string }[]
  placeholder?: string
  validation?: any
}

// UI types
export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'accent' | 'success' | 'ghost'
export type ButtonSize = 'sm' | 'md' | 'lg'
export type BadgeVariant = 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'accent' | 'neutral'
export type LoadingSize = 'sm' | 'md' | 'lg'

// Utility functions
export const extractHomeId = (homeId: string | { id: string; name?: string } | undefined): string | undefined => {
  if (!homeId) return undefined
  if (typeof homeId === 'string') return homeId
  // Handle ObjectId objects by converting to string
  if (typeof homeId === 'object' && homeId !== null) {
    return homeId.id || String(homeId)
  }
  return undefined
}

export const extractUserDefaultHomeId = (user: User | undefined): string | undefined => {
  if (!user || !user.homes || user.homes.length === 0) return undefined
  
  // First try to find a default home
  const defaultHome = user.homes.find(home => home.is_default)
  if (defaultHome) {
    const homeId = defaultHome.home_id
    // Handle both string and object cases
    if (typeof homeId === 'string') return homeId
    if (homeId && typeof homeId === 'object' && homeId.id) return String(homeId.id)
    return String(homeId)
  }
  
  // If no default home, use the first home
  if (user.homes.length > 0) {
    const homeId = user.homes[0].home_id
    // Handle both string and object cases
    if (typeof homeId === 'string') return homeId
    if (homeId && typeof homeId === 'object' && homeId.id) return String(homeId.id)
    return String(homeId)
  }
  
  return undefined
}

export const extractServiceId = (serviceId: string | { id: string; name: string; category: string } | undefined): string | undefined => {
  if (!serviceId) return undefined
  return typeof serviceId === 'string' ? serviceId : serviceId.id
}

export const extractServiceName = (serviceId: string | { id: string; name: string; category: string } | undefined): string | undefined => {
  if (!serviceId) return undefined
  return typeof serviceId === 'string' ? undefined : serviceId.name
}

export const extractManagerId = (managerId: string | { id: string; name: string; email: string } | undefined): string | undefined => {
  if (!managerId) return undefined
  return typeof managerId === 'string' ? managerId : managerId.id
}

// Timetable types
export interface Timetable {
  id: string
  name: string
  description?: string
  home_ids: string[]
  /** Set when timetable is scoped to one service; omitted for all-services timetables */
  service_id?: string | null
  start_date: string
  end_date: string
  total_weeks: number
  status: 'draft' | 'generating' | 'generated' | 'published' | 'archived'
  generated_by: string
  weekly_rotas: WeeklyRota[]
  total_shifts: number
  total_hours: number
  total_assignments: number
  average_weekly_hours: number
  generation_started_at?: string
  generation_completed_at?: string
  generation_duration_ms?: number
  conflicts_detected: number
  generation_errors: GenerationError[]
  /** Set when the timetable is published (locked) */
  published_at?: string
  is_public: boolean
  accessible_by_roles: UserRole[]
  accessible_by_users: string[]
  created_at: string
  updated_at: string
}

/**
 * Generated timetables are drafts until published: their assignments are hidden from staff.
 * 'draft' covers both "not generated yet" and "generated but has conflicts to fix".
 */
export function timetableStatusLabel(timetable: Pick<Timetable, 'status' | 'generation_completed_at'>): string {
  switch (timetable.status) {
    case 'draft': return timetable.generation_completed_at ? 'Draft – has conflicts' : 'Not generated'
    case 'generating': return 'Generating'
    case 'generated': return 'Draft – ready to publish'
    case 'published': return 'Published'
    case 'archived': return 'Archived'
    default: return timetable.status
  }
}

/** A generated timetable whose draft can still be edited in the Rota Editor. */
export function isEditableTimetableDraft(timetable: Pick<Timetable, 'status' | 'generation_completed_at'>): boolean {
  return timetable.status === 'generated' || (timetable.status === 'draft' && !!timetable.generation_completed_at)
}

export interface WeeklyRota {
  week_start_date: string
  week_end_date: string
  week_number: number
  shifts: TimetableShift[]
  total_shifts: number
  total_hours: number
  total_assignments: number
  employment_distribution?: EmploymentDistribution
}

export interface TimetableShift {
  shift_id: string
  home_id: string
  service_id: string
  date: string
  start_time: string
  end_time: string
  shift_type: ShiftType
  required_staff_count: number
  assigned_staff: TimetableStaffAssignment[]
  notes?: string
  duration_hours: number
}

export interface TimetableStaffAssignment {
  user_id: string
  name: string
  role: UserRole
  type: 'fulltime' | 'parttime' | 'bank'
  status: string
  assigned_at: string
}

export interface EmploymentDistribution {
  fulltime: {
    total_hours: number
    staff_count: number
    average_hours: number
  }
  parttime: {
    total_hours: number
    staff_count: number
    average_hours: number
  }
  bank: {
    total_hours: number
    staff_count: number
    average_hours: number
  }
}

export interface GenerationError {
  week: number
  error: string
  timestamp: string
}

export interface TimetableCreateRequest {
  name: string
  description?: string
  home_ids: string[]
  /** Optional legacy field; omit to generate across all services for the selected homes */
  service_id?: string
  start_date: string
  end_date: string
  total_weeks: number
}

export interface TimetableGenerationStatus {
  status: 'draft' | 'generating' | 'generated' | 'published' | 'archived'
  generation_started_at?: string
  generation_completed_at?: string
  generation_duration_ms?: number
  conflicts_detected: number
  generation_errors: GenerationError[]
}

export interface PayrollRecord {
  id?: string
  user_id?: string
  name: string
  role?: UserRole | string
  day_hours: number
  night_hours: number
  paid_hours: number
  break_deductions?: number
  sleep_night_shifts?: number
  sleep_in_pay: number
  leave_days?: number
  leave_pay: number
  hourly_rate?: number
  gross_pay?: number
  home_name?: string
  // Final mode only: count of this staff member's shifts paid on rostered time
  // because no clock-out was recorded. Always 0 in draft mode.
  needs_review?: number
  // Hours paid for 1-to-1 shifts outside the staff member's background shifts
  // (already included in day_hours).
  one_to_one_hours?: number
  // Paid hours worked on Christmas Day / New Year's Day (already in day/night hours)
  // and the extra pay they earn for being paid at double time (already in gross_pay).
  holiday_hours?: number
  holiday_premium?: number
  // Final mode only: flat GBP total of manual adjustments (already in gross_pay).
  // Their hours/nights/leave days are already folded into the fields above.
  adjustment_amount?: number
  adjustments?: PayrollAdjustment[]
}

// Manual admin correction applied on top of final payroll. All values are signed deltas.
export interface PayrollAdjustment {
  id: string
  user_id: string
  user_name?: string
  home_id?: string | null
  date: string
  day_hours: number
  night_hours: number
  sleep_nights: number
  leave_days: number
  amount: number
  reason: string
  created_by?: string
  created_by_name?: string
  created_at?: string
  updated_at?: string
}

export type PayrollAdjustmentInput = Pick<
  PayrollAdjustment,
  'date' | 'day_hours' | 'night_hours' | 'sleep_nights' | 'leave_days' | 'amount' | 'reason'
>

export interface PayrollReportResponse {
  start_date: string
  end_date: string
  mode?: 'draft' | 'final'
  records: PayrollRecord[]
  totals?: {
    total_day_hours?: number
    total_night_hours?: number
    total_paid_hours?: number
    total_sleep_nights?: number
    total_sleep_in_pay?: number
    total_leave_pay?: number
    total_gross_pay?: number
    total_needs_review?: number
    total_one_to_one_hours?: number
    total_holiday_hours?: number
    total_holiday_premium?: number
    total_adjustment_amount?: number
    total_adjustments?: number
  }
}
