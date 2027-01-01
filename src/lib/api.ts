import axios, { AxiosResponse } from 'axios'
import { KeyWorkerAccess, KeyWorkerAccessResponse,
  KeyWorkerPattern,
  KeyWorkerPatternRow,
  KeyWorkerRotaWeek,
  KeyWorkerVisit,
  ApplyKeyWorkerPatternsResult,
  User,
  LoginCredentials,
  CreateUserData,
  AuthResponse,
  Home,
  Service,
  Shift,
  Rota,
  Availability,
  TimeOffRequest,
  AIGenerationRequest,
  AIGenerationResult,
  SolverSettings,
  SolverConstraintsResponse,
  WeeklySchedule,
  ShiftSwap,
  ShiftSwapRequest,
  ShiftSwapResponse,
  AvailableSwap,
  ShiftSwapStats,
  Timetable,
  TimetableCreateRequest,
  TimetableGenerationStatus,
  Message,
  MessageConversationSummary,
  MessageThreadResponse,
  MessageUserBrief,
  PayrollReportResponse,
  PayrollAdjustment,
  PayrollAdjustmentInput,
  OvertimeRequest,
  RestException,
  HoursCapException,
  ClockOutResponse,
  ClockForStaffRequest,
  AttendanceLogsResponse,
  OrganizationSettings,
  ServiceUser,
  ServiceUserFormData,
  KeyWorkerCaseloadEntry,
  ShiftHandover,
} from '@/types'
import toast from 'react-hot-toast';
import { getAppConfig, isDebugMode } from './env';

// Create base axios instance
const api = axios.create({
  baseURL: getAppConfig().apiBaseUrl,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Request interceptor
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token')
    
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }

    // Debug logging in development
    if (isDebugMode()) {
      console.log(`🚀 API Request: ${config.method?.toUpperCase()} ${config.url}`)
    }

    return config
  },
  (error) => {
    if (isDebugMode()) {
      console.error('❌ API Request Error:', error)
    }
    return Promise.reject(error)
  }
)

// Response interceptor
api.interceptors.response.use(
  (response: AxiosResponse) => {
    // Debug logging in development
    if (isDebugMode()) {
      console.log(`✅ API Response: ${response.status} ${response.config.url}`)
    }
    return response
  },
  (error) => {
    // Debug logging in development
    if (isDebugMode()) {
      console.error(`❌ API Error: ${error.response?.status} ${error.config?.url}`, error.response?.data)
    }

    // Handle authentication errors only for protected routes
    if (error.response?.status === 401) {
      // Only redirect if we're not on a public page AND we have a token
      const currentPath = window.location.pathname
      const publicPaths = ['/login', '/setup', '/forgot-password', '/reset-password']
      const hasToken = localStorage.getItem('token')
      
      if (!publicPaths.includes(currentPath) && hasToken) {
        localStorage.removeItem('token')
        localStorage.removeItem('user')
        
        // Use window.location.href for now, but we'll improve this
        window.location.href = '/login'
        toast.error('Session expired. Please login again.')
      }
    }

    return Promise.reject(error)
  }
)

// Authentication API
export const authApi = {
  login: async (credentials: LoginCredentials): Promise<AuthResponse> => {
    const response = await api.post<AuthResponse>('/auth/login', credentials)
    return response.data
  },

  getCurrentUser: async (): Promise<User> => {
    const response = await api.get<{ user: User; permissions: any }>('/auth/me')
    return response.data.user
  },

  changePassword: async (currentPassword: string, newPassword: string): Promise<{ message: string }> => {
    const response = await api.post<{ message: string; token?: string }>('/auth/change-password', {
      currentPassword,
      newPassword,
    })
    // Changing the password revokes older tokens, so keep this session on the new one.
    if (response.data.token) localStorage.setItem('token', response.data.token)
    return response.data
  },

  forgotPassword: async (email: string): Promise<{ message: string }> => {
    const response = await api.post<{ message: string }>('/auth/forgot-password', { email })
    return response.data
  },

  resetPassword: async (token: string, newPassword: string): Promise<{ message: string }> => {
    const response = await api.post<{ message: string }>('/auth/reset-password', { token, newPassword })
    return response.data
  },

  logout: async (): Promise<{ message: string }> => {
    const response = await api.post<{ message: string }>('/auth/logout')
    return response.data
  },

  updateProfile: async (data: Partial<User>): Promise<User> => {
    const response = await api.put<User>(`/users/${data.id}`, data)
    return response.data
  },
}

// Homes API
export const homesApi = {
  getAll: async (): Promise<Home[]> => {
    const response = await api.get<Home[]>('/homes')
    return response.data
  },

  getById: async (id: string): Promise<Home> => {
    const response = await api.get<Home>(`/homes/${id}`)
    return response.data
  },

  create: async (data: Omit<Home, 'id' | 'created_at' | 'updated_at'>): Promise<Home> => {
    const response = await api.post<Home>('/homes', data)
    return response.data
  },

  update: async (id: string, data: Partial<Home>): Promise<Home> => {
    const response = await api.put<Home>(`/homes/${id}`, data)
    return response.data
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(`/homes/${id}`)
    return response.data
  },
}

// Service users API (admins manage; key workers read their own caseload)
export const serviceUsersApi = {
  getAll: async (params?: { home_id?: string; key_worker_id?: string; is_active?: boolean }): Promise<ServiceUser[]> => {
    const response = await api.get<ServiceUser[]>('/service-users', { params })
    return response.data
  },

  getById: async (id: string): Promise<ServiceUser> => {
    const response = await api.get<ServiceUser>(`/service-users/${id}`)
    return response.data
  },

  getMyCaseload: async (keyWorkerId?: string): Promise<KeyWorkerCaseloadEntry[]> => {
    const params = keyWorkerId ? { key_worker_id: keyWorkerId } : {}
    const response = await api.get<KeyWorkerCaseloadEntry[]>('/service-users/my-caseload', { params })
    return response.data
  },

  create: async (data: ServiceUserFormData): Promise<ServiceUser> => {
    const response = await api.post<ServiceUser>('/service-users', data)
    return response.data
  },

  update: async (id: string, data: Partial<ServiceUserFormData>): Promise<ServiceUser> => {
    const response = await api.put<ServiceUser>(`/service-users/${id}`, data)
    return response.data
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(`/service-users/${id}`)
    return response.data
  },
}

// Organization settings API (company-wide help/emergency contacts + shift tips)
export const organizationSettingsApi = {
  get: async (): Promise<OrganizationSettings> => {
    const response = await api.get<OrganizationSettings>('/organization-settings')
    return response.data
  },

  update: async (data: Partial<OrganizationSettings>): Promise<OrganizationSettings> => {
    const response = await api.put<OrganizationSettings>('/organization-settings', data)
    return response.data
  },
}

// Key worker rota: key workers' visits to homes, separate from the staff rota (admins manage)
export const keyWorkerRotaApi = {
  getPatterns: async (): Promise<KeyWorkerPatternRow[]> => {
    const response = await api.get<KeyWorkerPatternRow[]>('/key-worker-rota/patterns')
    return response.data
  },

  savePattern: async (userId: string, pattern: Omit<KeyWorkerPattern, 'user_id'>): Promise<KeyWorkerPattern> => {
    const response = await api.put<KeyWorkerPattern>(`/key-worker-rota/patterns/${userId}`, pattern)
    return response.data
  },

  getWeek: async (start: string, homeId?: string): Promise<KeyWorkerRotaWeek> => {
    const response = await api.get<KeyWorkerRotaWeek>('/key-worker-rota/week', { params: { start, home_id: homeId } })
    return response.data
  },

  /** Published visits for a week, limited server-side to the viewer's homes. */
  getVisits: async (start: string, homeId?: string): Promise<KeyWorkerVisit[]> => {
    const response = await api.get<KeyWorkerVisit[]>('/key-worker-rota/visits', { params: { start, home_id: homeId } })
    return response.data
  },

  applyPatterns: async (weekStart: string, userId?: string): Promise<ApplyKeyWorkerPatternsResult> => {
    const response = await api.post<ApplyKeyWorkerPatternsResult>('/key-worker-rota/week/apply-patterns', { week_start: weekStart, user_id: userId })
    return response.data
  },

  publishWeek: async (weekStart: string): Promise<{ assignments_published: number }> => {
    const response = await api.post<{ assignments_published: number }>('/key-worker-rota/week/publish', { week_start: weekStart })
    return response.data
  },

  discardWeek: async (weekStart: string): Promise<{ assignments_discarded: number }> => {
    const response = await api.post<{ assignments_discarded: number }>('/key-worker-rota/week/discard', { week_start: weekStart })
    return response.data
  },
}

// Key worker access: what key workers can reach, set by admins
export const keyWorkerAccessApi = {
  get: async (): Promise<KeyWorkerAccessResponse> => {
    const response = await api.get<KeyWorkerAccessResponse>('/key-worker-access')
    return response.data
  },

  update: async (settings: KeyWorkerAccess): Promise<KeyWorkerAccessResponse> => {
    const response = await api.put<KeyWorkerAccessResponse>('/key-worker-access', settings)
    return response.data
  },

  reset: async (): Promise<KeyWorkerAccessResponse> => {
    const response = await api.post<KeyWorkerAccessResponse>('/key-worker-access/reset')
    return response.data
  },

  setForUser: async (userId: string, overrides: Partial<KeyWorkerAccess>): Promise<void> => {
    await api.put(`/users/${userId}/key-worker-access`, overrides)
  },
}

// Services API
export const servicesApi = {
  getAll: async (homeId?: string): Promise<Service[]> => {
    const params = homeId ? { home_id: homeId } : {}
    const response = await api.get<Service[]>('/services', { params })
    return response.data
  },

  getById: async (id: string): Promise<Service> => {
    const response = await api.get<Service>(`/services/${id}`)
    return response.data
  },

  create: async (data: Omit<Service, 'id' | 'created_at' | 'updated_at'>): Promise<Service> => {
    const response = await api.post<Service>('/services', data)
    return response.data
  },

  update: async (id: string, data: Partial<Service>): Promise<Service> => {
    const response = await api.put<Service>(`/services/${id}`, data)
    return response.data
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(`/services/${id}`)
    return response.data
  },
}

// Shifts API
export interface PublishDraftsResult {
  assignments_published: number
  /** Set when the week also holds drafts of an unpublished timetable (published from Timetables). */
  timetable: { id: string; name: string } | null
}

/** A shift, or a person on a shift, left off a week copy. */
export interface DuplicateWeekSkip {
  source_shift_id: string
  target_week_start: string
  user_id: string | null
  date: string
  start_time: string
  end_time: string
  shift_type: string
  staff_name: string | null
  reason: string
  /** Every rule broken, where `reason` is only the first. */
  messages: string[]
  conflict_types: string[]
  /** The current user may approve this conflict and copy the person anyway. */
  overridable: boolean
}

export interface DuplicateWeekOverride {
  source_shift_id: string
  target_week_start: string
  user_id: string
  /** The rules the user was shown; any other rule still blocks. */
  conflict_types: string[]
}

export interface CopyWeeksParams {
  home_id: string
  /** Monday of the week copied from. */
  week_start: string
  /** Mondays of the weeks copied into, up to 5 weeks either side. */
  target_week_starts: string[]
  include_unassigned?: boolean
  overrides?: DuplicateWeekOverride[]
  /** Report what would happen without saving anything. */
  preview?: boolean
}

export interface CopyWeeksResult {
  preview: boolean
  source_week_start: string
  /** One per target week, earliest first. */
  weeks: DuplicateWeekResult[]
}

export interface DuplicateWeekResult {
  preview: boolean
  source_week_start: string
  target_week_start: string
  target_existing_shifts: number
  assignments_overridden: number
  draft_assignments: number
  source_shifts: number
  shifts_created: number
  shifts_updated: number
  assignments_copied: number
  skipped: DuplicateWeekSkip[]
}

export const shiftsApi = {
  getAll: async (params?: {
    home_id?: string
    service_id?: string
    date?: string
    start_date?: string
    end_date?: string
    user_id?: string
    service_user_id?: string
    /** `one_to_one` → only 1-to-1 shifts; `background` → staff-rota non-1:1; `key_worker` → key worker visits. */
    kind?: 'background' | 'one_to_one' | 'key_worker'
    /** `staff` → the home rota (excludes key worker visits); `key_worker` → key worker visits only. */
    rota?: 'staff' | 'key_worker'
    /** Include draft (unpublished) assignments; honoured for rota editors only. */
    include_drafts?: boolean
  }): Promise<Shift[]> => {
    const response = await api.get<Shift[]>('/shifts', { params })
    return response.data
  },

  getById: async (id: string): Promise<Shift> => {
    const response = await api.get<Shift>(`/shifts/${id}`)
    return response.data
  },

  /** Who the viewer takes this shift over from (previous) and hands over to (next). */
  getHandover: async (id: string): Promise<ShiftHandover> => {
    const response = await api.get<ShiftHandover>(`/shifts/${id}/handover`)
    return response.data
  },

  create: async (data: Omit<Shift, 'id' | 'created_at' | 'updated_at'>): Promise<Shift> => {
    const response = await api.post<Shift>('/shifts', data)
    return response.data
  },

  update: async (id: string, data: Partial<Shift>): Promise<Shift> => {
    const response = await api.put<Shift>(`/shifts/${id}`, data)
    return response.data
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(`/shifts/${id}`)
    return response.data
  },

  assignStaff: async (
    shiftId: string,
    userId: string,
    note?: string,
    override?: boolean
  ): Promise<AssignStaffResult> => {
    const response = await api.post<AssignStaffResult>(
      `/shifts/${shiftId}/assign`,
      { user_id: userId, note, override }
    )
    return response.data
  },

  removeStaff: async (shiftId: string, userId: string): Promise<Shift> => {
    const response = await api.delete<Shift>(`/shifts/${shiftId}/assign/${userId}`)
    return response.data
  },

  // Rest-exception review (admin): assignments flagged when a support worker self-selected a
  // shift breaking the minimum-rest rule (SolverSettings.min_rest_hours).
  listRestExceptions: async (params?: { status?: string; home_id?: string }): Promise<RestException[]> => {
    const response = await api.get<RestException[]>('/shifts/rest-exceptions', { params })
    return response.data
  },

  confirmRestException: async (shiftId: string, userId: string): Promise<Shift> => {
    const response = await api.post<Shift>(`/shifts/${shiftId}/rest-exception/${userId}/confirm`)
    return response.data
  },

  removeRestException: async (shiftId: string, userId: string): Promise<Shift> => {
    const response = await api.post<Shift>(`/shifts/${shiftId}/rest-exception/${userId}/remove`)
    return response.data
  },

  // What selecting each shift for yourself would do (same rules as assignStaff).
  previewSelection: async (shiftIds: string[]): Promise<Record<string, SelectionPreview>> => {
    const response = await api.post<Record<string, SelectionPreview>>('/shifts/assign-preview', { shift_ids: shiftIds })
    return response.data
  },

  // Copy a home's week of shifts and staff to one or more weeks, or preview doing so.
  // Every person is checked in every week, so a busy week takes longer than the usual timeout.
  copyWeeks: async (params: CopyWeeksParams): Promise<CopyWeeksResult> => {
    const response = await api.post<CopyWeeksResult>('/shifts/copy-weeks', params, { timeout: 120000 })
    return response.data
  },

  // Allocate a home's week of Rota Editor drafts (admin). Timetable drafts publish with their timetable.
  publishDrafts: async (homeId: string, weekStart: string): Promise<PublishDraftsResult> => {
    const response = await api.post<PublishDraftsResult>('/shifts/publish-drafts', { home_id: homeId, week_start: weekStart })
    return response.data
  },

  // Remove a home's week of draft assignments (rota editors). Live assignments are kept.
  discardDrafts: async (homeId: string, weekStart: string): Promise<{ assignments_discarded: number }> => {
    const response = await api.post<{ assignments_discarded: number }>('/shifts/discard-drafts', { home_id: homeId, week_start: weekStart })
    return response.data
  },

  listHoursCapExceptions: async (params?: { status?: string; home_id?: string }): Promise<HoursCapException[]> => {
    const response = await api.get<HoursCapException[]>('/shifts/hours-cap-exceptions', { params })
    return response.data
  },

  confirmHoursCapException: async (shiftId: string, userId: string): Promise<Shift> => {
    const response = await api.post<Shift>(`/shifts/${shiftId}/hours-cap-exception/${userId}/confirm`)
    return response.data
  },

  removeHoursCapException: async (shiftId: string, userId: string): Promise<Shift> => {
    const response = await api.post<Shift>(`/shifts/${shiftId}/hours-cap-exception/${userId}/remove`)
    return response.data
  },

  // Pass `forStaff` to start/end the shift for someone else (admins, or key workers with
  // clock_for_others).
  clockIn: async (shiftId: string, forStaff?: ClockForStaffRequest): Promise<Shift> => {
    const response = await api.post<Shift>(`/shifts/${shiftId}/clock-in`, forStaff)
    return response.data
  },

  clockOut: async (shiftId: string, forStaff?: ClockForStaffRequest): Promise<ClockOutResponse> => {
    const response = await api.post<ClockOutResponse>(`/shifts/${shiftId}/clock-out`, forStaff)
    return response.data
  },

  // Clock-in / clock-out logs across all staff (admin analysis page).
  attendanceLogs: async (params?: {
    home_id?: string
    start_date?: string
    end_date?: string
    status?: string
    view?: 'today'
  }): Promise<AttendanceLogsResponse> => {
    const response = await api.get<AttendanceLogsResponse>('/shifts/attendance/logs', { params })
    return response.data
  },

  // Check for scheduling conflicts
  checkConflicts: async (params: {
    home_id: string
    start_date: string
    end_date: string
  }): Promise<any> => {
    const response = await api.get('/shifts/conflicts/check', { params })
    return response.data
  },

  // Get available shifts for staff selection
  getAvailable: async (params: {
    user_id: string
    start_date: string
    end_date: string
    home_ids?: string
  }): Promise<Shift[]> => {
    const response = await api.get<Shift[]>('/shifts/available', { params })
    return response.data
  },
}

// Rotas API
export const rotasApi = {
  getAll: async (params?: {
    home_id?: string
    service_id?: string
    status?: string
    week_start_date?: string
    week_end_date?: string
  }): Promise<Rota[]> => {
    const response = await api.get<Rota[]>('/rotas', { params })
    return response.data
  },

  getById: async (id: string): Promise<Rota> => {
    const response = await api.get<Rota>(`/rotas/${id}`)
    return response.data
  },

  create: async (data: Omit<Rota, 'id' | 'created_at' | 'updated_at'>): Promise<Rota> => {
    const response = await api.post<Rota>('/rotas', data)
    return response.data
  },

  update: async (id: string, data: Partial<Rota>): Promise<Rota> => {
    const response = await api.put<Rota>(`/rotas/${id}`, data)
    return response.data
  },

  delete: async (id: string): Promise<{ message: string; shifts_unassigned?: number }> => {
    const response = await api.delete<{ message: string; shifts_unassigned?: number }>(`/rotas/${id}`)
    return response.data
  },

  publish: async (id: string): Promise<Rota> => {
    const response = await api.post<Rota>(`/rotas/${id}/publish`)
    return response.data
  },

  archive: async (id: string): Promise<Rota> => {
    const response = await api.post<Rota>(`/rotas/${id}/archive`)
    return response.data
  },

  revertToDraft: async (id: string): Promise<Rota> => {
    const response = await api.post<Rota>(`/rotas/${id}/revert`)
    return response.data
  },
}

// Availability API
export interface CopyAvailabilityParams {
  user_id: string
  week_start: string
  target_week_starts: string[]
  replace_existing: boolean
}

export interface CopyAvailabilityResult {
  days_copied: number
  /** Left as they were because they were already set. */
  days_kept: number
  /** Left as they were because they are approved leave. */
  days_on_leave: number
}

export const availabilityApi = {
  getAll: async (params?: {
    user_id?: string
    date?: string
    start_date?: string
    end_date?: string
  }): Promise<Availability[]> => {
    const response = await api.get<Availability[]>('/availability', { params })
    return response.data
  },

  getById: async (id: string): Promise<Availability> => {
    const response = await api.get<Availability>(`/availability/${id}`)
    return response.data
  },

  create: async (data: Omit<Availability, 'id' | 'submitted_at' | 'updated_at'>): Promise<Availability> => {
    const response = await api.post<Availability>('/availability', data)
    return response.data
  },

  update: async (id: string, data: Partial<Availability>): Promise<Availability> => {
    const response = await api.put<Availability>(`/availability/${id}`, data)
    return response.data
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(`/availability/${id}`)
    return response.data
  },

  // Copy a person's week to one or more of the next five. Approved leave days are never changed.
  copyWeek: async (params: CopyAvailabilityParams): Promise<CopyAvailabilityResult> => {
    const response = await api.post<CopyAvailabilityResult>('/availability/copy-week', params)
    return response.data
  },

  getUserAvailability: async (userId: string, startDate: string, endDate: string): Promise<Availability[]> => {
    const response = await api.get<Availability[]>(`/availability/user/${userId}`, {
      params: { start_date: startDate, end_date: endDate }
    })
    return response.data
  },
}

// Time Off API
export const timeOffApi = {
  getAll: async (params?: {
    user_id?: string
    home_id?: string
    status?: string
    start_date?: string
    end_date?: string
  }): Promise<TimeOffRequest[]> => {
    const response = await api.get<TimeOffRequest[]>('/timeoff', { params })
    return response.data
  },

  getById: async (id: string): Promise<TimeOffRequest> => {
    const response = await api.get<TimeOffRequest>(`/timeoff/${id}`)
    return response.data
  },

  create: async (data: Omit<TimeOffRequest, 'id' | 'submitted_at' | 'updated_at'>): Promise<TimeOffRequest> => {
    const response = await api.post<TimeOffRequest>('/timeoff', data)
    return response.data
  },

  // Admin only: creates the leave already approved for the given staff member.
  book: async (data: Record<string, unknown>, overrideHomeLeaveLimit = false): Promise<TimeOffRequest> => {
    const response = await api.post<TimeOffRequest>(
      '/timeoff/book',
      overrideHomeLeaveLimit ? { ...data, override_home_leave_limit: true } : data
    )
    return response.data
  },

  update: async (id: string, data: Partial<TimeOffRequest>): Promise<TimeOffRequest> => {
    const response = await api.put<TimeOffRequest>(`/timeoff/${id}`, data)
    return response.data
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(`/timeoff/${id}`)
    return response.data
  },

  approve: async (id: string, overrideHomeLeaveLimit = false): Promise<TimeOffRequest> => {
    const response = await api.post<TimeOffRequest>(
      `/timeoff/${id}/approve`,
      overrideHomeLeaveLimit ? { override_home_leave_limit: true } : {}
    )
    return response.data
  },

  deny: async (id: string, reason: string): Promise<TimeOffRequest> => {
    const response = await api.post<TimeOffRequest>(`/timeoff/${id}/deny`, { reason })
    return response.data
  },
}

type SelectionPreview = {
  outcome: 'ok' | 'pending' | 'blocked'
  message?: string
  reasons?: string[]
}

type AssignStaffResult = Shift & {
  covered_by_background?: boolean
  rest_exception_pending?: boolean
  hours_cap_exception_pending?: boolean
}

// AI Solver API
export const aiSolverApi = {
  generateRota: async (data: AIGenerationRequest): Promise<AIGenerationResult> => {
    const response = await api.post<AIGenerationResult>('/ai-solver/generate-rota', data)
    return response.data
  },

  optimizeRota: async (rotaId: string, optimizationType: string): Promise<any> => {
    const response = await api.post('/ai-solver/optimize-rota', { rota_id: rotaId, optimization_type: optimizationType })
    return response.data
  },

  validateRota: async (rotaData: any): Promise<any> => {
    const response = await api.post('/ai-solver/validate-rota', { rota_data: rotaData })
    return response.data
  },

  // Sleep-in length for night-sleep shifts; readable by every signed-in user.
  getSleepInHours: async (): Promise<number> => {
    const response = await api.get<{ sleep_hours: number }>('/ai-solver/sleep-in')
    return response.data.sleep_hours
  },

  getSolverSettings: async (): Promise<SolverConstraintsResponse> => {
    const response = await api.get<SolverConstraintsResponse>('/ai-solver/constraints')
    return response.data
  },

  updateSolverSettings: async (settings: Partial<SolverSettings>): Promise<SolverConstraintsResponse> => {
    const response = await api.put<SolverConstraintsResponse>('/ai-solver/constraints', settings)
    return response.data
  },

  resetSolverSettings: async (): Promise<SolverConstraintsResponse> => {
    const response = await api.post<SolverConstraintsResponse>('/ai-solver/constraints/reset')
    return response.data
  },

  getPerformance: async (params?: { home_id?: string; date_range?: string }): Promise<any> => {
    const response = await api.get('/ai-solver/performance', { params })
    return response.data
  },
}

// Users API
export const usersApi = {
  getAll: async (params?: {
    home_id?: string
    role?: string
    is_active?: boolean
    /** With home_id: also list every key worker (they can work in all homes). */
    include_key_workers?: boolean
  }): Promise<User[]> => {
    const response = await api.get<User[]>('/users', { params })
    return response.data
  },

  getById: async (id: string): Promise<User> => {
    const response = await api.get<User>(`/users/${id}`)
    return response.data
  },

  create: async (data: CreateUserData): Promise<User> => {
    const response = await api.post<User>('/users', data)
    return response.data
  },

  update: async (id: string, data: Partial<User>): Promise<User> => {
    const response = await api.put<User>(`/users/${id}`, data)
    return response.data
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(`/users/${id}`)
    return response.data
  },

  activate: async (id: string): Promise<User> => {
    const response = await api.post<User>(`/users/${id}/activate`)
    return response.data
  },

  deactivate: async (id: string): Promise<User> => {
    const response = await api.post<User>(`/users/${id}/deactivate`)
    return response.data
  },

  // Set a temporary password; the user must choose their own at next sign-in.
  resetPassword: async (id: string, newPassword: string): Promise<{ message: string }> => {
    const response = await api.post<{ message: string }>(`/users/${id}/reset-password`, { newPassword })
    return response.data
  },

  // Legacy methods for backward compatibility
  allocateHome: async (userId: string, homeId: string): Promise<User> => {
    const response = await api.post<User>(`/users/${userId}/add-home`, { home_id: homeId, is_default: false })
    return response.data
  },

  removeHomeAllocation: async (userId: string): Promise<User> => {
    // This method is deprecated - use removeHome instead
    const response = await api.delete<User>(`/users/${userId}/allocate-home`)
    return response.data
  },

  // New home management methods
  addHome: async (userId: string, data: { home_id: string; is_default: boolean }): Promise<User> => {
    const response = await api.post<User>(`/users/${userId}/add-home`, data)
    return response.data
  },

  removeHome: async (userId: string, homeId: string): Promise<User> => {
    const response = await api.delete<User>(`/users/${userId}/remove-home/${homeId}`)
    return response.data
  },

  setDefaultHome: async (userId: string, data: { home_id: string }): Promise<User> => {
    const response = await api.post<User>(`/users/${userId}/set-default-home`, data)
    return response.data
  },
}

// Direct messages (1:1)
export const messagesApi = {
  getRecipients: async (): Promise<MessageUserBrief[]> => {
    const response = await api.get<MessageUserBrief[]>('/messages/recipients')
    return response.data
  },

  getConversations: async (): Promise<MessageConversationSummary[]> => {
    const response = await api.get<MessageConversationSummary[]>('/messages/conversations')
    return response.data
  },

  getThread: async (otherUserId: string): Promise<MessageThreadResponse> => {
    const response = await api.get<MessageThreadResponse>(`/messages/thread/${otherUserId}`)
    return response.data
  },

  send: async (to_user_id: string, body: string): Promise<Message> => {
    const response = await api.post<Message>('/messages', { to_user_id, body })
    return response.data
  },

  edit: async (messageId: string, body: string): Promise<Message> => {
    const response = await api.patch<Message>(`/messages/${messageId}`, { body })
    return response.data
  },

  remove: async (messageId: string): Promise<Message> => {
    const response = await api.delete<Message>(`/messages/${messageId}`)
    return response.data
  },

  sendBulk: async (to_user_ids: string[], body: string): Promise<{ sent: number; messages: Message[] }> => {
    const response = await api.post<{ sent: number; messages: Message[] }>('/messages/bulk', { to_user_ids, body })
    return response.data
  },
}

// Weekly Schedule API
export const weeklySchedulesApi = {
  getAll: async (): Promise<WeeklySchedule[]> => {
    const response = await api.get('/weekly-schedules');
    return response.data;
  },

  getByHome: async (homeId: string): Promise<WeeklySchedule> => {
    const response = await api.get(`/weekly-schedules/home/${homeId}`);
    return response.data;
  },

  create: async (data: Omit<WeeklySchedule, '_id' | 'created_at' | 'updated_at'>): Promise<WeeklySchedule> => {
    const response = await api.post('/weekly-schedules', data);
    return response.data;
  },

  update: async (id: string, data: Partial<WeeklySchedule>): Promise<WeeklySchedule> => {
    const response = await api.put(`/weekly-schedules/${id}`, data);
    return response.data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/weekly-schedules/${id}`);
  },

  addShiftToDay: async (scheduleId: string, dayName: string, shiftData: any): Promise<WeeklySchedule> => {
    const response = await api.post(`/weekly-schedules/${scheduleId}/days/${dayName}/shifts`, shiftData);
    return response.data;
  },

  removeShiftFromDay: async (scheduleId: string, dayName: string, shiftIndex: number): Promise<WeeklySchedule> => {
    const response = await api.delete(`/weekly-schedules/${scheduleId}/days/${dayName}/shifts/${shiftIndex}`);
    return response.data;
  },

  toggleDayStatus: async (scheduleId: string, dayName: string): Promise<WeeklySchedule> => {
    const response = await api.patch(`/weekly-schedules/${scheduleId}/days/${dayName}/toggle`);
    return response.data;
  }
};

// Shift Swap API
export const shiftSwapsApi = {
  // Get all shift swaps for the current user
  getAll: async (params?: { status?: string; type?: 'sent' | 'received' }): Promise<ShiftSwap[]> => {
    const response = await api.get('/shift-swaps', { params });
    return response.data;
  },

  // Get pending swap requests (where user needs to respond)
  getPending: async (): Promise<ShiftSwap[]> => {
    const response = await api.get('/shift-swaps/pending');
    return response.data;
  },

  // Get shift swap by ID
  getById: async (id: string): Promise<ShiftSwap> => {
    const response = await api.get(`/shift-swaps/${id}`);
    return response.data;
  },

  // Create a new shift swap request
  create: async (data: ShiftSwapRequest): Promise<ShiftSwap> => {
    const response = await api.post('/shift-swaps', data);
    return response.data;
  },

  // Approve a shift swap request
  approve: async (id: string, data?: ShiftSwapResponse): Promise<ShiftSwap> => {
    const response = await api.post(`/shift-swaps/${id}/approve`, data);
    return response.data;
  },

  // Reject a shift swap request
  reject: async (id: string, data?: ShiftSwapResponse): Promise<ShiftSwap> => {
    const response = await api.post(`/shift-swaps/${id}/reject`, data);
    return response.data;
  },

  // Cancel a shift swap request (by requester)
  cancel: async (id: string): Promise<ShiftSwap> => {
    const response = await api.post(`/shift-swaps/${id}/cancel`);
    return response.data;
  },

  // Get available shifts for swapping
  getAvailableShifts: async (
    userId: string, 
    params?: { start_date?: string; end_date?: string; home_id?: string }
  ): Promise<AvailableSwap[]> => {
    const response = await api.get(`/shift-swaps/available-shifts/${userId}`, { params });
    return response.data;
  },

  // Get swap statistics for a user
  getStats: async (userId: string): Promise<ShiftSwapStats> => {
    const response = await api.get(`/shift-swaps/stats/${userId}`);
    return response.data;
  }
};

// Timetables API
export interface OutreachCity {
  city: string
  homes: { _id: string; name: string }[]
}

/** GET a PDF and save it via the browser; JSON error bodies become thrown Errors. */
const downloadPdfFile = async (
  path: string,
  params: Record<string, unknown> | undefined,
  defaultName: string
): Promise<void> => {
  try {
    const response = await api.get(path, {
      params,
      responseType: 'blob',
      timeout: 120000,
    });
    const blob = response.data as Blob;
    const contentType = String(response.headers['content-type'] || '');
    if (!contentType.includes('pdf')) {
      const text = await blob.text();
      let msg = 'Failed to download PDF';
      try {
        const j = JSON.parse(text) as { error?: string };
        if (j?.error) msg = j.error;
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dispo = response.headers['content-disposition'];
    let fname = defaultName;
    if (dispo) {
      const star = /filename\*=UTF-8''([^;\n]+)/i.exec(dispo);
      if (star) {
        fname = decodeURIComponent(star[1].trim());
      } else {
        const plain = /filename="([^"]+)"/i.exec(dispo) || /filename=([^;\n]+)/i.exec(dispo);
        if (plain) fname = plain[1].trim().replace(/^"|"$/g, '');
      }
    }
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  } catch (err: unknown) {
    const ax = err as { response?: { data?: Blob } };
    const blobErr = ax.response?.data;
    if (blobErr instanceof Blob) {
      const text = await blobErr.text();
      if (text.trimStart().startsWith('{')) {
        try {
          const j = JSON.parse(text) as { error?: string };
          if (typeof j?.error === 'string') throw new Error(j.error);
        } catch (e) {
          if (!(e instanceof SyntaxError)) throw e;
        }
      }
    }
    if (err instanceof Error) throw err;
    throw new Error('Failed to download PDF');
  }
}

export const timetablesApi = {
  // Get all accessible timetables
  getAll: async (params?: {
    status?: string;
    home_id?: string;
    start_date?: string;
    end_date?: string;
    user_access?: boolean;
  }): Promise<Timetable[]> => {
    const response = await api.get('/timetables', { params });
    return response.data;
  },

  // Get timetable by ID
  getById: async (id: string): Promise<Timetable> => {
    const response = await api.get(`/timetables/${id}`);
    return response.data;
  },

  // Create new timetable (draft)
  create: async (data: TimetableCreateRequest): Promise<Timetable> => {
    const response = await api.post('/timetables', data);
    return response.data;
  },

  // Update timetable (only draft status)
  update: async (id: string, data: Partial<Timetable>): Promise<Timetable> => {
    const response = await api.put(`/timetables/${id}`, data);
    return response.data;
  },

  // Delete timetable and linked shifts (server removes shifts in timetable scope + rota refs)
  delete: async (id: string): Promise<{ message?: string; shifts_deleted?: number }> => {
    const response = await api.delete(`/timetables/${id}`);
    return response.data;
  },

  // Generate timetable from existing rotas
  generate: async (id: string): Promise<{ message: string; timetable_id: string; status: string }> => {
    const response = await api.post(`/timetables/${id}/generate`);
    return response.data;
  },

  // Check timetable generation status
  getStatus: async (id: string): Promise<TimetableGenerationStatus> => {
    const response = await api.get(`/timetables/${id}/status`);
    return response.data;
  },

  // Publish timetable
  // Throw away the generated draft (its draft assignments) so the timetable can be regenerated.
  discardDraft: async (id: string): Promise<Timetable & { assignments_discarded: number }> => {
    const response = await api.post(`/timetables/${id}/discard-draft`);
    return response.data;
  },

  // Allocate & publish: the timetable's draft assignments go live and staff are notified.
  publish: async (id: string): Promise<Timetable & { assignments_published?: number }> => {
    const response = await api.post(`/timetables/${id}/publish`);
    return response.data;
  },

  // Archive timetable
  archive: async (id: string): Promise<Timetable> => {
    const response = await api.post(`/timetables/${id}/archive`);
    return response.data;
  },

  // Unarchive timetable (back to published/generated; re-synced with the live rota)
  unarchive: async (id: string): Promise<Timetable> => {
    const response = await api.post(`/timetables/${id}/unarchive`);
    return response.data;
  },

  // Get timetable summary
  getSummary: async (id: string): Promise<any> => {
    const response = await api.get(`/timetables/${id}/summary`);
    return response.data;
  },

  // Get weekly breakdown
  getWeeklyBreakdown: async (id: string): Promise<any[]> => {
    const response = await api.get(`/timetables/${id}/weekly-breakdown`);
    return response.data;
  },

  /** Download PDF schedule for one home (blob save): every week, or just `week` (1-based). */
  downloadHomePdf: (timetableId: string, homeId: string, week?: number): Promise<void> =>
    downloadPdfFile(
      `/timetables/${timetableId}/homes/${homeId}/pdf`,
      week != null ? { week } : undefined,
      week != null ? `timetable_week${week}.pdf` : 'timetable.pdf'
    ),

  /** Cities with community outreach homes (for the combined outreach PDF). */
  getOutreachCities: async (): Promise<OutreachCity[]> => {
    const response = await api.get('/timetables/outreach/cities');
    return response.data;
  },

  /** Combined outreach timetable PDF for one city, built live from the rota (not stored). */
  downloadOutreachPdf: (params: { city: string; start_date: string; weeks: number }): Promise<void> =>
    downloadPdfFile('/timetables/outreach/pdf', params, `${params.city}_Outreach.pdf`),
};

export const payrollApi = {
  createAdjustment: async (
    data: PayrollAdjustmentInput & { user_id: string; home_id?: string }
  ): Promise<PayrollAdjustment> => {
    const response = await api.post<PayrollAdjustment>('/payroll/adjustments', data)
    return response.data
  },

  updateAdjustment: async (id: string, data: Partial<PayrollAdjustmentInput>): Promise<PayrollAdjustment> => {
    const response = await api.put<PayrollAdjustment>(`/payroll/adjustments/${id}`, data)
    return response.data
  },

  deleteAdjustment: async (id: string): Promise<void> => {
    await api.delete(`/payroll/adjustments/${id}`)
  },

  getReport: async (params: {
    start_date: string
    end_date: string
    home_id?: string
    sleep_night_pay?: number
    mode?: 'draft' | 'final'
  }): Promise<PayrollReportResponse | any[]> => {
    const cleanedParams = {
      start_date: params.start_date,
      end_date: params.end_date,
      ...(params.home_id && params.home_id !== 'null' && params.home_id !== 'undefined'
        ? { home_id: params.home_id }
        : {}),
      ...(typeof params.sleep_night_pay === 'number' ? { sleep_night_pay: params.sleep_night_pay } : {}),
      ...(params.mode ? { mode: params.mode } : {}),
    }
    const response = await api.get('/payroll', { params: cleanedParams })
    return response.data
  },

  downloadPdf: async (params: {
    start_date: string
    end_date: string
    home_id?: string
    sleep_night_pay?: number
    mode?: 'draft' | 'final'
  }): Promise<void> => {
    try {
      const cleanedParams = {
        start_date: params.start_date,
        end_date: params.end_date,
        ...(params.home_id && params.home_id !== 'null' && params.home_id !== 'undefined'
          ? { home_id: params.home_id }
          : {}),
        ...(typeof params.sleep_night_pay === 'number' ? { sleep_night_pay: params.sleep_night_pay } : {}),
        ...(params.mode ? { mode: params.mode } : {}),
      }
      const response = await api.get('/payroll/pdf', {
        params: cleanedParams,
        responseType: 'blob',
        timeout: 120000,
      })

      const blob = response.data as Blob
      const contentType = String(response.headers['content-type'] || '')
      if (!contentType.includes('pdf')) {
        const text = await blob.text()
        let msg = 'Failed to download payroll PDF'
        try {
          const j = JSON.parse(text) as { error?: string }
          if (j?.error) msg = j.error
        } catch {
          // ignore JSON parse errors
        }
        throw new Error(msg)
      }

      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      const dispo = response.headers['content-disposition']
      let fname = `payroll-${params.start_date}-to-${params.end_date}.pdf`
      if (dispo) {
        const star = /filename\*=UTF-8''([^;\n]+)/i.exec(dispo)
        if (star) {
          fname = decodeURIComponent(star[1].trim())
        } else {
          const plain = /filename="([^"]+)"/i.exec(dispo) || /filename=([^;\n]+)/i.exec(dispo)
          if (plain) fname = plain[1].trim().replace(/^"|"$/g, '')
        }
      }
      a.download = fname
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      window.URL.revokeObjectURL(url)
    } catch (err: unknown) {
      const ax = err as { response?: { data?: Blob } }
      const blobErr = ax.response?.data
      if (blobErr instanceof Blob) {
        const text = await blobErr.text()
        if (text.trimStart().startsWith('{')) {
          try {
            const j = JSON.parse(text) as { error?: string }
            if (typeof j?.error === 'string') throw new Error(j.error)
          } catch (e) {
            if (!(e instanceof SyntaxError)) throw e
          }
        }
      }
      if (err instanceof Error) throw err
      throw new Error('Failed to download payroll PDF')
    }
  },
}

export const overtimeApi = {
  list: async (params?: { status?: string; home_id?: string }): Promise<OvertimeRequest[]> => {
    const response = await api.get<OvertimeRequest[]>('/overtime', { params })
    return response.data
  },

  create: async (data: {
    shift_id: string
    requested_minutes: number
    reason?: string
  }): Promise<OvertimeRequest> => {
    const response = await api.post<OvertimeRequest>('/overtime', data)
    return response.data
  },

  approve: async (id: string): Promise<OvertimeRequest> => {
    const response = await api.post<OvertimeRequest>(`/overtime/${id}/approve`)
    return response.data
  },

  deny: async (id: string, denial_reason?: string): Promise<OvertimeRequest> => {
    const response = await api.post<OvertimeRequest>(`/overtime/${id}/deny`, { denial_reason })
    return response.data
  },
}

export const pushApi = {
  getVapidKey: async (): Promise<{ publicKey: string }> => {
    const response = await api.get<{ publicKey: string }>('/push/vapid-public-key')
    return response.data
  },

  subscribe: async (subscription: {
    endpoint: string
    keys: { p256dh: string; auth: string }
  }): Promise<{ success: boolean }> => {
    const response = await api.post<{ success: boolean }>('/push/subscribe', subscription)
    return response.data
  },

  unsubscribe: async (endpoint: string): Promise<{ success: boolean }> => {
    const response = await api.post<{ success: boolean }>('/push/unsubscribe', { endpoint })
    return response.data
  },
}

export default api
