import React, { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/hooks/useAuth'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/Card'
import Badge from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import Button from '@/components/ui/Button'
import {
  ClockIcon,
  CurrencyDollarIcon,
  CalendarIcon,
  ExclamationTriangleIcon,
  MoonIcon,
  CheckBadgeIcon,
  ChevronDownIcon,
} from '@heroicons/react/24/outline'
import { shiftsApi, overtimeApi, homesApi } from '@/lib/api'
import { format, startOfWeek, endOfWeek, addWeeks, subWeeks } from 'date-fns'
import { Shift, OvertimeRequest, BreakPolicy, formatShiftTypeLabel } from '@/types'
import {
  computeShiftPaidWithBreaks,
  countSleepNights,
  effectiveBreakTiers,
  shiftHomeId,
  workedHourBreakdown,
} from '@/lib/shiftHours'
import PageHeader from '@/components/common/PageHeader'
import WeekNavigator from '@/components/common/WeekNavigator'
import KpiTile from '@/components/common/KpiTile'

interface PaidHoursData {
  rosteredHours: number
  totalSleepNights: number
  paidHours: number
  breakDeductions: number
  // Approved overtime hours this week (added on top of paid hours).
  overtimeHours: number
  // Actual clocked time this week, split into regular work vs sleep-night sleep-in.
  workedRegularHours: number
  sleepNightsWorked: number
  shifts: Array<Shift & {
    rosteredHours: number
    paidHours: number
    breakDeduction: number
    deductionReason: string
    sleepInHours: number
    paidWorkBeforeBreak: number
    overtimeHours: number
  }>
}

/** "1 hour deduction for break", "30 minutes deduction for break", ... */
function formatBreak(hours: number): string {
  if (!(hours > 0)) return 'No break deduction'
  const mins = Math.round(hours * 60)
  const label =
    mins % 60 === 0 ? `${mins / 60} hour${mins === 60 ? '' : 's'}` : `${mins} minutes`
  return `${label} deduction for break`
}

// Standard flat sleep-in allowance per sleeping night (payroll default; an admin can
// set a different figure on a payroll run). Keep in step with SLEEP_NIGHT_FLAT_PAY_GBP
// in MyRotaProNode/routes/payroll.js.
const SLEEP_NIGHT_ALLOWANCE_GBP = 55
// Paid hours credited per approved paid leave day (LEAVE_PAID_HOURS_PER_DAY in payroll).
const LEAVE_HOURS_PER_DAY = 7.5

const gbp = (n: number) => `£${n.toFixed(2)}`

const EARNINGS_GUIDE_KEY = 'myHours.earningsGuide'
const BREAK_RULES_KEY = 'myHours.breakRules'

/** Step-by-step guide to turning this page's figures into earnings, with an estimate. */
const EarningsGuide: React.FC<{ paidHours: number; sleepNights: number }> = ({ paidHours, sleepNights }) => {
  const [rateInput, setRateInput] = useState('')
  const rate = Number(rateInput)
  const hasRate = rateInput.trim() !== '' && Number.isFinite(rate) && rate > 0
  const hoursPay = hasRate ? paidHours * rate : 0
  const sleepPay = sleepNights * SLEEP_NIGHT_ALLOWANCE_GBP

  // Hidden by default; the viewer's choice is remembered on this device.
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(EARNINGS_GUIDE_KEY) === 'shown'
    } catch {
      return false
    }
  })
  const toggle = () => {
    setOpen((prev) => {
      const next = !prev
      try {
        localStorage.setItem(EARNINGS_GUIDE_KEY, next ? 'shown' : 'hidden')
      } catch {
        /* storage unavailable: the toggle still works for this visit */
      }
      return next
    })
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>How to calculate your earnings</CardTitle>
            <CardDescription>
              Use the figures on this page to work out roughly what you will be paid for the week
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={toggle}
            aria-expanded={open}
            aria-controls="earnings-guide-content"
            className="shrink-0 gap-1"
          >
            {open ? 'Hide' : 'Show'}
            <ChevronDownIcon className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </Button>
        </div>
      </CardHeader>
      {open && (
      <CardContent id="earnings-guide-content" className="space-y-5">
        <ol className="list-decimal pl-5 space-y-2 text-sm text-neutral-700 dark:text-neutral-300">
          <li>
            <span className="font-medium text-neutral-950 dark:text-neutral-100">Paid hours × your hourly rate.</span>{' '}
            Breaks and sleep-in are already removed; approved overtime is included.
          </li>
          <li>
            <span className="font-medium text-neutral-950 dark:text-neutral-100">+ {gbp(SLEEP_NIGHT_ALLOWANCE_GBP)} per sleep night.</span>
          </li>
          <li>
            <span className="font-medium text-neutral-950 dark:text-neutral-100">+ {LEAVE_HOURS_PER_DAY}h per paid leave day</span>{' '}
            at your rate. Leave isn't shown on this page; check Availability/Leave.
          </li>
          <li>
            <span className="font-medium text-neutral-950 dark:text-neutral-100">25 Dec &amp; 1 Jan hours are paid double.</span>{' '}
            Only hours on the day itself; sleep-in and leave pay aren't doubled.
          </li>
        </ol>

        <div className="rounded-lg border border-neutral-300 bg-neutral-50 dark:bg-neutral-900/40 p-4 text-sm space-y-1">
          <p className="font-medium text-neutral-950 dark:text-neutral-100">The formula</p>
          <p className="font-mono text-neutral-700 dark:text-neutral-300 break-words">
            Earnings = (Paid hours × hourly rate) + (Sleep nights × {gbp(SLEEP_NIGHT_ALLOWANCE_GBP)}) + (Leave
            days × {LEAVE_HOURS_PER_DAY} × hourly rate) + holiday extra
          </p>
          <p className="text-neutral-600 dark:text-neutral-400">
            Example: 30 paid hours at £12.50 with 2 sleep nights = 30 × £12.50 + 2 × {gbp(SLEEP_NIGHT_ALLOWANCE_GBP)} ={' '}
            {gbp(30 * 12.5 + 2 * SLEEP_NIGHT_ALLOWANCE_GBP)}.
          </p>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium text-neutral-950 dark:text-neutral-100">Estimate this week</p>
          <div className="max-w-xs">
            <Input
              label="Your hourly rate (£)"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="e.g. 12.50"
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
            />
          </div>
          <div className="text-sm text-neutral-700 dark:text-neutral-300 space-y-1">
            <p>
              Hours: {paidHours.toFixed(1)}h × {hasRate ? gbp(rate) : 'your rate'} ={' '}
              <span className="font-medium">{hasRate ? gbp(hoursPay) : '—'}</span>
            </p>
            <p>
              Sleep-in: {sleepNights} × {gbp(SLEEP_NIGHT_ALLOWANCE_GBP)} ={' '}
              <span className="font-medium">{gbp(sleepPay)}</span>
            </p>
            <p className="text-base font-semibold text-success-700 dark:text-success-300">
              Estimated total: {hasRate ? gbp(hoursPay + sleepPay) : '—'}
            </p>
          </div>
        </div>

        <p className="text-xs text-neutral-600 dark:text-neutral-400">
          Estimate of gross pay (before tax, NI and pension). It can change during the week as your
          clock-in times replace rostered times. Your payslip is the final figure, and can differ if your
          manager makes a payroll correction or uses a different sleep-in rate.
        </p>
      </CardContent>
      )}
    </Card>
  )
}

const MyHours: React.FC = () => {
  const { user, isLoading } = useAuth()
  const [selectedWeek, setSelectedWeek] = useState(() => new Date())

  // Break deduction rules: hidden by default; the choice is remembered on this device.
  const [breakRulesOpen, setBreakRulesOpen] = useState(() => {
    try {
      return localStorage.getItem(BREAK_RULES_KEY) === 'shown'
    } catch {
      return false
    }
  })
  const toggleBreakRules = () => {
    setBreakRulesOpen((prev) => {
      const next = !prev
      try {
        localStorage.setItem(BREAK_RULES_KEY, next ? 'shown' : 'hidden')
      } catch {
        /* storage unavailable: the toggle still works for this visit */
      }
      return next
    })
  }

  const weekStart = startOfWeek(selectedWeek, { weekStartsOn: 1 })
  const weekEnd = endOfWeek(selectedWeek, { weekStartsOn: 1 })

  // Fetch shifts for the selected week
  const { data: shifts = [], isLoading: shiftsLoading, error: shiftsError } = useQuery({
    queryKey: ['shifts', 'paid-hours', format(weekStart, 'yyyy-MM-dd'), user?.id],
    queryFn: () => shiftsApi.getAll({
      user_id: user?.id,
      start_date: format(weekStart, 'yyyy-MM-dd'),
      end_date: format(weekEnd, 'yyyy-MM-dd')
    }),
    enabled: !!user?.id,
    select: (data) => Array.isArray(data) ? data : []
  })

  // The caller's own overtime requests (the API auto-scopes staff to themselves),
  // used to flag shifts that have overtime and show its approval status.
  const { data: overtimeRequests = [] } = useQuery({
    queryKey: ['overtime', 'mine', user?.id],
    queryFn: () => overtimeApi.list(),
    enabled: !!user?.id,
    select: (data) => Array.isArray(data) ? data : [],
  })

  // The user's homes, for each home's break deduction policy (the API scopes
  // non-admins to their own homes). Payroll deducts breaks per home, so must we.
  const { data: homes = [] } = useQuery({
    queryKey: ['homes'],
    queryFn: () => homesApi.getAll(),
    enabled: !!user?.id,
    select: (data) => Array.isArray(data) ? data : [],
  })

  const breakPolicyByHomeId = useMemo(() => {
    const map = new Map<string, BreakPolicy | undefined>()
    for (const h of homes) map.set(String(h.id), h.break_policy)
    return map
  }, [homes])

  const overtimeByShiftId = useMemo(() => {
    const map = new Map<string, OvertimeRequest>()
    for (const ot of overtimeRequests) {
      const raw = ot.shift_id as unknown
      const sid =
        typeof raw === 'string' ? raw : (raw as { id?: string; _id?: string })?.id ?? (raw as { _id?: string })?._id
      if (sid) map.set(String(sid), ot)
    }
    return map
  }, [overtimeRequests])

  // Calculate paid hours with break deductions
  const paidHoursData = useMemo((): PaidHoursData => {
    const userShifts = shifts.filter(shift => 
      shift.assigned_staff?.some(assignment => 
        assignment.user_id === user?.id
      )
    )

    let rosteredHours = 0
    let paidHours = 0
    let totalBreakDeductions = 0
    let overtimeHours = 0
    let workedRegularHours = 0
    let sleepNightsWorked = 0

    const now = Date.now()

    const shiftsWithPaidHours = userShifts.map(shift => {
      const assignment = shift.assigned_staff?.find(a => a.user_id === user?.id)
      // Paid hours use actual clamped clock time once a shift is clocked into
      // (late arrival / early leaving reduce pay; `now` values an in-progress
      // shift by elapsed time); otherwise the rostered estimate.
      // A 1-to-1 only pays time outside the user's background shifts.
      const homeId = shiftHomeId(shift)
      const breakPolicy = homeId ? breakPolicyByHomeId.get(homeId) : undefined
      const c = computeShiftPaidWithBreaks(shift, assignment, now, userShifts, breakPolicy)

      // Only approved overtime counts toward paid hours (matches the payroll backend).
      const ot = overtimeByShiftId.get(shift.id)
      const shiftOvertimeHours =
        ot?.status === 'approved' ? Math.max(0, (ot.requested_minutes || 0) / 60) : 0

      rosteredHours += c.rosteredHours
      paidHours += c.paidHours + shiftOvertimeHours
      overtimeHours += shiftOvertimeHours
      totalBreakDeductions += c.breakDeduction

      // Actual clocked time clamped to the scheduled window, including elapsed time
      // so far on a shift the user is currently clocked into. Split into regular
      // work vs the sleep-in portion of sleeping-night shifts.
      if (assignment?.clock_in_time) {
        const wb = workedHourBreakdown(shift, assignment, now)
        if (wb != null && wb.duration_hours > 0) {
          workedRegularHours += wb.paid_work_hours + shiftOvertimeHours
          if (shift.shift_type === 'night-sleep') sleepNightsWorked += 1
        }
      }

      return {
        ...shift,
        rosteredHours: c.rosteredHours,
        // Paid hours for this shift include approved overtime on top.
        paidHours: c.paidHours + shiftOvertimeHours,
        breakDeduction: c.breakDeduction,
        deductionReason: c.deductionReason,
        sleepInHours: c.sleepInHours,
        paidWorkBeforeBreak: c.paidWorkBeforeBreak,
        overtimeHours: shiftOvertimeHours,
      }
    })

    return {
      rosteredHours,
      totalSleepNights: countSleepNights(userShifts),
      paidHours,
      breakDeductions: totalBreakDeductions,
      overtimeHours,
      workedRegularHours,
      sleepNightsWorked,
      shifts: shiftsWithPaidHours
    }
  }, [shifts, user?.id, overtimeByShiftId, breakPolicyByHomeId])

  // Navigation functions
  const goToPreviousWeek = () => {
    setSelectedWeek(subWeeks(selectedWeek, 1))
  }

  const goToNextWeek = () => {
    setSelectedWeek(addWeeks(selectedWeek, 1))
  }

  const goToCurrentWeek = () => {
    setSelectedWeek(new Date())
  }

  // Safety check - don't render if user is not loaded
  if (isLoading || !user) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  // Show error if there's an error loading shifts
  if (shiftsError) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <h3 className="text-lg font-medium text-danger-900 dark:text-danger-300 mb-2">Error Loading Hours</h3>
          <p className="text-sm text-danger-600 dark:text-danger-400 mb-4">
            There was an error loading your hours data.
          </p>
          <p className="text-sm text-neutral-600">
            Error: {(shiftsError as any)?.message || 'Unknown error'}
          </p>
        </div>
      </div>
    )
  }

  if (shiftsLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title="My Paid Hours"
        subtitle="Sleeping-night shifts: the sleep-in (the last hours of the shift) is excluded from paid work; breaks apply to paid hours only."
      />

      {/* Week Navigation */}
      <WeekNavigator
        weekStart={weekStart}
        weekEnd={weekEnd}
        onPrev={goToPreviousWeek}
        onNext={goToNextWeek}
        onToday={goToCurrentWeek}
        subLabel={`${format(weekStart, 'EEEE, MMMM d')} to ${format(weekEnd, 'EEEE, MMMM d, yyyy')}`}
      />

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
        <KpiTile
          icon={CheckBadgeIcon}
          tone="accent"
          label="Worked (regular)"
          value={`${paidHoursData.workedRegularHours.toFixed(1)}h`}
          caption="Actual clocked work this week (excl. sleep-in)"
        />
        <KpiTile
          icon={MoonIcon}
          tone="secondary"
          label="Sleep nights worked"
          value={`${paidHoursData.sleepNightsWorked}`}
          caption="Sleeping-night shifts clocked this week"
        />
        <KpiTile
          icon={ClockIcon}
          tone="primary"
          label="Rostered hours"
          value={`${paidHoursData.rosteredHours.toFixed(1)}h`}
          caption="Total time on shift (incl. sleep-in), this week"
        />
        <KpiTile
          icon={MoonIcon}
          tone="secondary"
          label="Rostered sleep nights"
          value={`${paidHoursData.totalSleepNights}`}
          caption="From sleeping-night shifts (not paid as work)"
        />
        <KpiTile
          icon={CurrencyDollarIcon}
          tone="success"
          label="Paid hours"
          value={`${paidHoursData.paidHours.toFixed(1)}h`}
          caption={
            paidHoursData.overtimeHours > 0
              ? `Incl. ${paidHoursData.overtimeHours.toFixed(1)}h approved overtime`
              : 'After sleep-in split & breaks'
          }
        />
        <KpiTile
          icon={ExclamationTriangleIcon}
          tone="warning"
          label="Break deductions"
          value={`-${paidHoursData.breakDeductions.toFixed(1)}h`}
        />
      </div>

      {/* How to turn the figures above into earnings */}
      <EarningsGuide
        paidHours={paidHoursData.paidHours}
        sleepNights={paidHoursData.totalSleepNights}
      />

      {/* Break Deduction Rules Info */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle>Break Deduction Rules</CardTitle>
              <CardDescription>
                Break deductions set for your home, based on paid work hours per shift
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={toggleBreakRules}
              aria-expanded={breakRulesOpen}
              aria-controls="break-rules-content"
              className="shrink-0 gap-1"
            >
              {breakRulesOpen ? 'Hide' : 'Show'}
              <ChevronDownIcon className={`h-4 w-4 transition-transform ${breakRulesOpen ? 'rotate-180' : ''}`} />
            </Button>
          </div>
        </CardHeader>
        {breakRulesOpen && (
        <CardContent id="break-rules-content">
          {homes.length === 0 ? (
            <p className="text-sm text-neutral-600">No home break policy available.</p>
          ) : (
            <div className="space-y-5">
              {homes.map((home) => {
                const tiers = effectiveBreakTiers(home.break_policy)
                return (
                  <div key={home.id} className="space-y-2">
                    {homes.length > 1 && (
                      <p className="text-sm font-medium text-neutral-900">{home.name}</p>
                    )}
                    {tiers.length === 0 ? (
                      <div className="flex items-center space-x-3">
                        <Badge variant="success" className="text-xs">Any length</Badge>
                        <span className="text-sm text-neutral-700">No break deduction</span>
                      </div>
                    ) : (
                      <>
                        {[...tiers].reverse().map((tier, i) => {
                          const next = tiers[tiers.length - i]
                          return (
                            <div key={`${tier.min_hours}-${i}`} className="flex items-center space-x-3">
                              <Badge variant={i === 0 ? 'danger' : 'warning'} className="text-xs">
                                {next ? `${tier.min_hours}–${next.min_hours} hours` : `${tier.min_hours}+ hours`}
                              </Badge>
                              <span className="text-sm text-neutral-700">
                                {formatBreak(tier.deduction_hours)}
                              </span>
                            </div>
                          )
                        })}
                        {tiers[0].min_hours > 0 && (
                          <div className="flex items-center space-x-3">
                            <Badge variant="success" className="text-xs">&lt; {tiers[0].min_hours} hours</Badge>
                            <span className="text-sm text-neutral-700">No break deduction</span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
        )}
      </Card>

      {/* Detailed Shift Breakdown */}
      <Card>
        <CardHeader>
          <CardTitle>Shift Breakdown</CardTitle>
          <CardDescription>
            Detailed breakdown of your shifts and paid hours for the selected week
          </CardDescription>
        </CardHeader>
        <CardContent>
          {paidHoursData.shifts.length === 0 ? (
            <div className="text-center py-8">
              <CalendarIcon className="mx-auto h-12 w-12 text-neutral-500" />
              <h3 className="mt-2 text-sm font-medium text-neutral-950 dark:text-neutral-100">
                No shifts this week
              </h3>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                You have not been assigned to any shifts this week
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {paidHoursData.shifts.map((shift) => (
                <div
                  key={shift.id}
                  className="border border-neutral-300 rounded-lg p-4"
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-3">
                      <div className="h-10 w-10 bg-primary-100 rounded-full flex items-center justify-center">
                        <CalendarIcon className="h-5 w-5 text-primary-600" />
                      </div>
                      <div>
                        <h3 className="text-lg font-medium text-neutral-950 dark:text-neutral-100">
                          {format(new Date(shift.date), 'EEEE, MMM d')}
                        </h3>
                        <p className="text-sm text-neutral-600 dark:text-neutral-400">
                          {shift.start_time} - {shift.end_time}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <Badge variant="secondary" className="text-xs">
                            {formatShiftTypeLabel(shift.shift_type)}
                          </Badge>
                          {(() => {
                            const ot = overtimeByShiftId.get(shift.id)
                            if (!ot) return null
                            const variant =
                              ot.status === 'approved' ? 'success' : ot.status === 'denied' ? 'danger' : 'warning'
                            const label =
                              ot.status === 'approved'
                                ? `Overtime approved · ${ot.requested_minutes}m`
                                : ot.status === 'denied'
                                  ? 'Overtime denied'
                                  : `Overtime pending · ${ot.requested_minutes}m`
                            return (
                              <Badge variant={variant} className="text-xs">
                                {label}
                              </Badge>
                            )
                          })()}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="flex flex-wrap items-start justify-end gap-4 sm:gap-6">
                        <div>
                          <p className="text-sm text-neutral-600 dark:text-neutral-400">Rostered</p>
                          <p className="text-lg font-semibold text-neutral-950 dark:text-neutral-100">
                            {shift.rosteredHours.toFixed(1)}h
                          </p>
                        </div>
                        {shift.shift_type === 'night-sleep' && (
                          <div>
                            <p className="text-sm text-neutral-600 dark:text-neutral-400">Sleep night</p>
                            <p className="text-lg font-semibold text-secondary-700 dark:text-secondary-300">
                              1
                            </p>
                          </div>
                        )}
                        {shift.paidWorkBeforeBreak !== shift.rosteredHours && shift.paidWorkBeforeBreak >= 0 && (
                          <div>
                            <p className="text-sm text-neutral-600 dark:text-neutral-400">Paid work</p>
                            <p className="text-lg font-semibold text-neutral-950 dark:text-neutral-100">
                              {shift.paidWorkBeforeBreak.toFixed(1)}h
                            </p>
                          </div>
                        )}
                        {shift.breakDeduction > 0 && (
                          <div>
                            <p className="text-sm text-warning-600 dark:text-warning-400">Break Deduction</p>
                            <p className="text-lg font-semibold text-warning-700 dark:text-warning-300">
                              -{shift.breakDeduction.toFixed(1)}h
                            </p>
                          </div>
                        )}
                        {shift.overtimeHours > 0 && (
                          <div>
                            <p className="text-sm text-success-600 dark:text-success-400">Overtime</p>
                            <p className="text-lg font-semibold text-success-700 dark:text-success-300">
                              +{shift.overtimeHours.toFixed(1)}h
                            </p>
                          </div>
                        )}
                        <div>
                          <p className="text-sm text-success-600 dark:text-success-400">Paid Hours</p>
                          <p className="text-xl font-bold text-success-700 dark:text-success-300">
                            {shift.paidHours.toFixed(1)}h
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  {shift.breakDeduction > 0 && (
                    <div className="bg-warning-50 border border-warning-200 dark:bg-warning-900/20 dark:border-warning-800 rounded p-3">
                      <p className="text-sm text-warning-800 dark:text-warning-300">
                        <ExclamationTriangleIcon className="h-4 w-4 inline mr-1" />
                        {shift.deductionReason}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default MyHours
