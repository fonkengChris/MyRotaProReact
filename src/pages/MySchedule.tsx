import React, { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/hooks/useAuth'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/Card'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import {
  CalendarIcon,
  ClockIcon,
  MapPinIcon,
  ArrowLeftCircleIcon,
  ArrowRightCircleIcon,
  ChevronDownIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/common/PageHeader'
import WeekNavigator from '@/components/common/WeekNavigator'
import ClockInOutCard from '@/components/ClockInOutCard'
import ShiftHandoverModal, { HandoverDirection } from '@/components/ShiftHandoverModal'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { shiftsApi, homesApi, servicesApi } from '@/lib/api'
import { format, addWeeks, subWeeks, startOfWeek, endOfWeek, addDays } from 'date-fns'
import { extractUserDefaultHomeId, Location, Shift, StaffAssignment, extractServiceId, extractServiceName, formatShiftTypeLabel, isKeyWorkerShift } from '@/types'
import KeyWorkerVisitsStrip from '@/components/KeyWorkerVisitsStrip'
import { computeShiftPaidWithBreaks } from '@/lib/shiftHours'

// How early (minutes) staff may clock in — mirrors ClockInOutCard / server EARLY_CLOCK_IN_MINUTES.
const EARLY_CLOCK_IN_MINUTES = 15

/** Build a Date from a shift's YYYY-MM-DD date + HH:MM time in the browser's local zone. */
function shiftDateTime(dateStr: string, timeStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  const [hh, mm] = timeStr.split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm, 0, 0)
}

function shiftStartDate(shift: Shift): Date {
  return shiftDateTime(shift.date, shift.start_time)
}

function shiftEndDate(shift: Shift): Date {
  const start = shiftStartDate(shift)
  const end = shiftDateTime(shift.date, shift.end_time)
  if (end <= start) end.setDate(end.getDate() + 1) // overnight shift
  return end
}

const MySchedule: React.FC = () => {
  const { user } = useAuth()

  // Which shift's clock-in/out card is currently open (null = card hidden).
  const [openCardShiftId, setOpenCardShiftId] = useState<string | null>(null)

  // Handover popup: which shift, and whether we're looking back (previous) or ahead (next).
  const [handover, setHandover] = useState<{ shift: Shift; direction: HandoverDirection } | null>(null)

  // Tick so clock-in buttons enable/disable as their windows open and close.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])

  // Parse week start date from URL or use current week
  const [currentWeekStart, setCurrentWeekStart] = useState(() => {
    return startOfWeek(new Date(), { weekStartsOn: 1 }) // Monday start
  })

  const currentWeekEnd = endOfWeek(currentWeekStart, { weekStartsOn: 1 })

  // Fetch user's assigned shifts for the current week
  const { data: shifts = [], isLoading: shiftsLoading } = useQuery({
    queryKey: ['myShifts', format(currentWeekStart, 'yyyy-MM-dd'), user?.id],
    queryFn: () => shiftsApi.getAll({
      start_date: format(currentWeekStart, 'yyyy-MM-dd'),
      end_date: format(currentWeekEnd, 'yyyy-MM-dd')
    }),
    enabled: !!user?.id,
    select: (data) => Array.isArray(data) ? data : []
  })

  // Get user's home ID (for services fetching)
  const userHomeId = user ? extractUserDefaultHomeId(user) : undefined

  // Fetch services for shift details
  const { data: services = [] } = useQuery({
    queryKey: ['services', userHomeId],
    queryFn: () => servicesApi.getAll(userHomeId!),
    enabled: !!userHomeId,
    select: (data) => Array.isArray(data) ? data : []
  })

  // Filter shifts to only show those assigned to the current user
  const myShifts = shifts.filter(shift => 
    shift.assigned_staff?.some(assignment => assignment.user_id === user?.id)
  ) || []

  // Get unique home IDs from shifts
  const uniqueHomeIds = [...new Set(myShifts.map(shift => {
    if (typeof shift.home_id === 'string') {
      return shift.home_id
    } else if (shift.home_id && typeof shift.home_id === 'object' && shift.home_id.id) {
      return shift.home_id.id
    }
    return null
  }).filter(Boolean))]

  // Fetch homes data for all shifts
  const { data: homes = [] } = useQuery({
    queryKey: ['homes', uniqueHomeIds],
    queryFn: async () => {
      if (uniqueHomeIds.length === 0) return []
      const homesData = await Promise.all(
        uniqueHomeIds.map(homeId => homesApi.getById(homeId!))
      )
      return homesData.filter(Boolean)
    },
    enabled: uniqueHomeIds.length > 0,
    select: (data) => Array.isArray(data) ? data : []
  })

  const formatHomeAddress = (location?: Partial<Location>) =>
    [location?.address, location?.city, location?.postcode].filter(Boolean).join(', ')

  // Get home information from shift data
  const getHomeFromShift = (shift: Shift) => {
    // If home_id is already a populated object
    if (shift.home_id && typeof shift.home_id === 'object' && shift.home_id.name) {
      return {
        name: shift.home_id.name,
        address: formatHomeAddress(shift.home_id.location)
      }
    }
    
    // If home_id is a string ID, find the home in the fetched homes data
    if (typeof shift.home_id === 'string') {
      const home = homes.find(h => h.id === shift.home_id)
      if (home) {
        return {
          name: home.name,
          address: formatHomeAddress(home.location)
        }
      }
    }
    
    return null
  }

  // Get service name by ID
  const getServiceName = (serviceId: string | { id: string; name: string; category: string }): string => {
    // The shifts API populates service_id, so this covers shifts at any home; the
    // services list below only holds the user's default home's services.
    const populatedName = extractServiceName(serviceId)
    if (populatedName) return populatedName

    const serviceIdStr = extractServiceId(serviceId)
    if (serviceIdStr) {
      const service = services?.find(s => s.id === serviceIdStr)
      return service?.name || 'Unknown Service'
    }
    return 'Unknown Service'
  }

  // Navigation functions
  const goToPreviousWeek = () => {
    setCurrentWeekStart(subWeeks(currentWeekStart, 1))
  }

  const goToNextWeek = () => {
    setCurrentWeekStart(addWeeks(currentWeekStart, 1))
  }

  const goToCurrentWeek = () => {
    const now = new Date()
    const weekStart = startOfWeek(now, { weekStartsOn: 1 })
    setCurrentWeekStart(weekStart)
  }

  // Generate week days
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(currentWeekStart, i))

  // Get shifts for a specific date
  const getShiftsForDate = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd')
    return myShifts.filter(shift => shift.date === dateStr)
  }

  // The current user's (non-declined) assignment on a shift.
  const getMyAssignment = (shift: Shift): StaffAssignment | undefined =>
    shift.assigned_staff?.find(a => a.user_id === user?.id && a.status !== 'declined')

  // Toggle the clock-in/out card for a shift: show it, or hide it if already open.
  const toggleClockCard = (shiftId: string) =>
    setOpenCardShiftId(prev => (prev === shiftId ? null : shiftId))

  if (!user) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner size="lg" />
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
        title="My Schedule"
        subtitle="View your weekly work schedule and assigned shifts"
      />

      {/* Week Navigation */}
      <WeekNavigator
        weekStart={currentWeekStart}
        weekEnd={currentWeekEnd}
        onPrev={goToPreviousWeek}
        onNext={goToNextWeek}
        onToday={goToCurrentWeek}
        subLabel={`${format(currentWeekStart, 'EEEE, MMMM d')} to ${format(currentWeekEnd, 'EEEE, MMMM d, yyyy')}`}
      />

      {/* Key workers coming in to the viewer's homes (key workers see every home) */}
      <KeyWorkerVisitsStrip weekStart={currentWeekStart} showHome />

      {/* Weekly Schedule Grid */}
      <Card className="overflow-hidden">
        <CardHeader className="pb-4">
          <CardTitle className="text-xl">Weekly Schedule</CardTitle>
          <CardDescription>
            Your assigned shifts for this week
          </CardDescription>
        </CardHeader>
        <CardContent className="px-8 py-6">
          {myShifts.length === 0 ? (
            <div className="text-center py-12">
              <CalendarIcon className="mx-auto h-12 w-12 text-neutral-500 mb-4" />
              <h3 className="text-lg font-medium text-neutral-950 mb-2">No Shifts This Week</h3>
              <p className="text-neutral-600">
                You don't have any shifts assigned for this week.
              </p>
            </div>
          ) : (
            <div className="w-full overflow-x-hidden md:overflow-x-auto">
              <div className="grid grid-cols-1 md:grid-cols-7 gap-6 w-full md:min-w-[2000px]">
                {weekDays.map((day) => {
                  const dayShifts = getShiftsForDate(day)
                  const isToday = format(day, 'yyyy-MM-dd') === format(new Date(), 'yyyy-MM-dd')
                  
                  return (
                    <div key={day.toISOString()} className="min-h-[300px] w-full md:min-w-[280px]">
                    <div className={`text-center p-4 rounded-t-lg border-b-2 ${
                      isToday ? 'bg-primary-100 text-primary-900 border-primary-300' : 'bg-neutral-100 text-neutral-800 border-neutral-300'
                    }`}>
                      {/* Compact day + date (md+ week strip) */}
                      <div className="hidden md:block">
                        <div className="font-bold text-lg mb-1">
                          {format(day, 'EEE')}
                        </div>
                        <div className="text-base font-medium">
                          {format(day, 'MMM d')}
                        </div>
                      </div>
                      {/* Full day + date on small screens */}
                      <div className="md:hidden space-y-1">
                        <div className="font-bold text-lg">
                          {format(day, 'EEEE')}
                        </div>
                        <div className="text-base font-medium text-neutral-700 dark:text-neutral-300">
                          {format(day, 'd MMMM yyyy')}
                        </div>
                      </div>
                      {isToday && (
                        <div className="text-sm mt-2 font-bold bg-primary-200 text-primary-800 px-2 py-1 rounded-full inline-block">Today</div>
                      )}
                    </div>
                    
                    <div className="border border-neutral-300 rounded-b-lg p-3 min-h-[250px]">
                      {dayShifts.length === 0 ? (
                        <div className="text-center text-neutral-500 py-12">
                          <div className="mx-auto w-16 h-16 bg-neutral-200 rounded-full flex items-center justify-center mb-3">
                            <ClockIcon className="h-8 w-8 text-neutral-500" />
                          </div>
                          <p className="text-sm font-medium text-neutral-600">No shift today</p>
                          <p className="text-xs text-neutral-500 mt-1">Enjoy your day off!</p>
                        </div>
                      ) : (
                        <div className="space-y-4">
                                                      {dayShifts.map((shift) => {
                              const assignment = getMyAssignment(shift)
                              const attendance = assignment?.attendance_status || 'not_started'
                              const clockWindowOpen = new Date(
                                shiftStartDate(shift).getTime() - EARLY_CLOCK_IN_MINUTES * 60000
                              )
                              const shiftHasEnded = now > shiftEndDate(shift)
                              const canClockIn = now >= clockWindowOpen && !shiftHasEnded
                              return (
                              <div
                                key={shift.id}
                                className="bg-gradient-to-br from-primary-100 to-primary-200 border-2 border-primary-300 rounded-xl p-4 shadow-sm hover:shadow-lg hover:border-primary-400 transition-all duration-300 transform hover:-translate-y-1 dark:from-primary-950/40 dark:to-primary-900/30 dark:border-primary-700 dark:hover:border-primary-600"
                              >
                                {/* Shift details — click for handover options */}
                                <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  className="block w-full text-left rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                                  aria-label="Shift handover options"
                                >
                                {/* Time Header */}
                                <div className="flex items-center justify-between mb-5">
                                  <div className="flex items-center space-x-3">
                                    <div className="p-3 bg-gradient-to-br from-primary-200 to-primary-300 rounded-xl shadow-sm">
                                      <ClockIcon className="h-6 w-6 text-primary-800" />
                                    </div>
                                    <div>
                                      <div className="text-xl font-bold text-primary-900 mb-1">
                                        {shift.start_time.substring(0, 5)} - {shift.end_time.substring(0, 5)}
                                      </div>
                                      <div className="text-sm text-primary-600 font-medium bg-primary-100 px-2 py-1 rounded-full">
                                        {(() => {
                                          const start = new Date(`2000-01-01T${shift.start_time}`)
                                          const end = new Date(`2000-01-01T${shift.end_time}`)
                                          const diffMs = end.getTime() - start.getTime()
                                          const diffHours = Math.round(diffMs / (1000 * 60 * 60) * 10) / 10
                                          return `${diffHours} hours`
                                        })()}
                                      </div>
                                    </div>
                                  </div>
                                  <Badge variant="primary" className="text-sm px-3 py-1.5 bg-primary-600 border-primary-700">
                                    {shift.required_staff_count || 1} Staff
                                  </Badge>
                                </div>
                                
                                {/* Service Information */}
                                <div className="mb-4">
                                  <div className="flex items-center space-x-2 mb-2">
                                    <div className="w-2 h-2 bg-primary-400 rounded-full"></div>
                                    <span className="text-sm font-semibold text-primary-800 uppercase tracking-wide">
                                      Service
                                    </span>
                                  </div>
                                  <div className="text-base font-medium text-primary-900 bg-white/80 backdrop-blur-sm rounded-lg px-3 py-2.5 border border-white/20">
                                    {getServiceName(shift.service_id)}
                                  </div>
                                </div>
                                
                                {/* Address Information */}
                                {getHomeFromShift(shift) && (
                                  <div className="mb-4">
                                    <div className="flex items-center space-x-2 mb-2">
                                      <div className="w-2 h-2 bg-primary-400 rounded-full"></div>
                                      <span className="text-sm font-semibold text-primary-800 uppercase tracking-wide">
                                        Location
                                      </span>
                                    </div>
                                    <div className="flex items-start space-x-2 bg-white/80 backdrop-blur-sm rounded-lg px-3 py-2.5 border border-white/20">
                                      <MapPinIcon className="h-4 w-4 text-primary-600 mt-0.5 flex-shrink-0" />
                                      <div className="text-sm text-primary-900">
                                        <div className="font-medium">{getHomeFromShift(shift)?.name}</div>
                                        <div className="text-primary-700">
                                          {getHomeFromShift(shift)?.address}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                )}
                                
                                {/* Shift Type Badge + handover hint */}
                                <div className="flex items-center justify-between pt-2">
                                  <span className="flex items-center gap-1 text-xs font-medium text-primary-700">
                                    Handover
                                    <ChevronDownIcon className="h-3.5 w-3.5" />
                                  </span>
                                  <Badge
                                    variant="secondary"
                                    className="text-xs px-3 py-1.5 bg-gradient-to-r from-primary-100 to-primary-200 text-primary-800 border border-primary-300 font-medium"
                                  >
                                    {isKeyWorkerShift(shift) ? 'Key worker visit' : formatShiftTypeLabel(shift.shift_type)}
                                  </Badge>
                                </div>
                                </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className="w-56">
                                  <DropdownMenuLabel>Shift handover</DropdownMenuLabel>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onSelect={() => setHandover({ shift, direction: 'previous' })}>
                                    <ArrowLeftCircleIcon />
                                    Taking over from
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onSelect={() => setHandover({ shift, direction: 'next' })}>
                                    <ArrowRightCircleIcon />
                                    Handing over to
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                                </DropdownMenu>

                                {/* Clock in / out — reveals the ClockInOutCard for this shift */}
                                <div className="pt-4">
                                  {attendance === 'clocked_in' ? (
                                    <Button
                                      variant="danger"
                                      className="w-full"
                                      onClick={() => toggleClockCard(shift.id)}
                                    >
                                      {openCardShiftId === shift.id ? 'Hide clock out' : 'Open clock out'}
                                    </Button>
                                  ) : attendance === 'clocked_out' ? (
                                    <Button variant="outline" className="w-full" disabled>
                                      Completed
                                    </Button>
                                  ) : attendance === 'missed' || shiftHasEnded ? (
                                    <Button variant="outline" className="w-full" disabled>
                                      {attendance === 'missed' ? 'Missed' : 'Shift ended'}
                                    </Button>
                                  ) : (
                                    <Button
                                      className="w-full"
                                      disabled={!canClockIn}
                                      onClick={() => toggleClockCard(shift.id)}
                                    >
                                      {!canClockIn
                                        ? `Clock-in opens ${format(clockWindowOpen, 'HH:mm')}`
                                        : openCardShiftId === shift.id
                                        ? 'Hide clock in'
                                        : 'Open clock in'}
                                    </Button>
                                  )}
                                </div>

                                {/* Clock in / out card, shown under the shift that opened it. It closes
                                    itself after a successful clock-in; "Open clock out" reopens it. */}
                                {openCardShiftId === shift.id && (
                                  <div className="pt-4">
                                    <ClockInOutCard
                                      shiftId={shift.id}
                                      onClockInSuccess={() => setOpenCardShiftId(null)}
                                    />
                                  </div>
                                )}
                              </div>
                            )})}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
                </div>
              </div>
            )}
        </CardContent>
      </Card>

      {handover && (
        <ShiftHandoverModal
          shift={handover.shift}
          direction={handover.direction}
          onClose={() => setHandover(null)}
        />
      )}

      {/* Summary Stats */}
      {myShifts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card>
            <CardContent className="p-4">
              <div className="text-center">
                <p className="text-2xl font-bold text-primary-600">{myShifts.length}</p>
                <p className="text-sm text-neutral-700">Total Shifts</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="text-center">
                <p className="text-2xl font-bold text-success-600">
                  {myShifts
                    .reduce(
                      (total, shift) =>
                        total + computeShiftPaidWithBreaks(shift, undefined, undefined, myShifts).paidHours,
                      0
                    )
                    .toFixed(1)}
                </p>
                <p className="text-sm text-neutral-700">Paid hours</p>
                <p className="text-xs text-neutral-600 mt-1">excl. sleep-in; after breaks</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="text-center">
                <p className="text-2xl font-bold text-secondary-600">
                  {myShifts.filter(shift => 
                    format(new Date(shift.date + 'T00:00:00'), 'yyyy-MM-dd') === format(new Date(), 'yyyy-MM-dd')
                  ).length}
                </p>
                <p className="text-sm text-neutral-700">Shifts Today</p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}

export default MySchedule
