import React, { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { format, addDays, addWeeks } from 'date-fns'
import toast from 'react-hot-toast'
import Button from '@/components/ui/Button'
import { availabilityApi } from '@/lib/api'
import { Availability, TimeOffRequest } from '@/types'
import { availabilityLabel } from '@/utils/availability'
import { isDateOnApprovedLeave } from '@/utils/timeOff'

interface CopyAvailabilityModalProps {
  userId: string
  /** Monday of the week being copied. */
  weekStart: Date
  availabilities: Availability[]
  approvedLeaveRequests: TimeOffRequest[]
  onClose: () => void
}

// Matches MAX_COPY_WEEKS on the server.
const MAX_WEEKS = 5

const ymd = (date: Date) => format(date, 'yyyy-MM-dd')
const plural = (n: number, noun: string) => `${n} ${noun}${n !== 1 ? 's' : ''}`
const weekDates = (monday: Date) => Array.from({ length: 7 }, (_, i) => ymd(addDays(monday, i)))

const CopyAvailabilityModal: React.FC<CopyAvailabilityModalProps> = ({
  userId,
  weekStart,
  availabilities,
  approvedLeaveRequests,
  onClose
}) => {
  const queryClient = useQueryClient()
  const [pickedWeeks, setPickedWeeks] = useState<string[]>([])
  const [replaceExisting, setReplaceExisting] = useState(false)

  const byDate = new Map(availabilities.map((a) => [a.date, a]))
  const onLeave = (date: string) => isDateOnApprovedLeave(date, approvedLeaveRequests)
  // Weekday positions (0 = Monday) that will be copied.
  const sourceDays = weekDates(weekStart).flatMap((date, index) => {
    const record = byDate.get(date)
    return record && !onLeave(date) ? [{ index, date, record }] : []
  })

  const todayYmd = ymd(new Date())
  const weeks = Array.from({ length: MAX_WEEKS }, (_, i) => {
    const monday = addWeeks(weekStart, i + 1)
    const dates = weekDates(monday)
    const targetDates = sourceDays.map((day) => dates[day.index])
    return {
      offset: i + 1,
      key: ymd(monday),
      name: `${format(monday, 'd MMM')} – ${format(addDays(monday, 6), 'd MMM yyyy')}`,
      isOver: dates[6] < todayYmd,
      alreadySet: targetDates.filter((date) => byDate.has(date) && !onLeave(date)).length,
      leaveDays: targetDates.filter(onLeave).length
    }
  })
  const available = weeks.filter((week) => !week.isOver).map((week) => week.key)
  const allPicked = available.length > 0 && available.every((week) => pickedWeeks.includes(week))
  const picked = weeks.filter((week) => pickedWeeks.includes(week.key))
  const clashes = picked.reduce((sum, week) => sum + week.alreadySet, 0)
  const daysToCopy = picked.reduce(
    (sum, week) => sum + sourceDays.length - week.leaveDays - (replaceExisting ? 0 : week.alreadySet),
    0
  )

  const copy = useMutation({
    mutationFn: () =>
      availabilityApi.copyWeek({
        user_id: userId,
        week_start: ymd(weekStart),
        target_week_starts: picked.map((week) => week.key),
        replace_existing: replaceExisting
      }),
    onSuccess: ({ days_copied, days_kept, days_on_leave }) => {
      const extras = [
        days_kept > 0 && `${days_kept} already set and kept`,
        days_on_leave > 0 && `${days_on_leave} on approved leave`
      ].filter(Boolean)
      toast.success(`${plural(days_copied, 'day')} copied${extras.length ? ` (${extras.join(', ')})` : ''}`)
      onClose()
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.details || error.response?.data?.error || 'Failed to copy availability')
    },
    // A failed copy may still have saved some days.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['availabilities'] })
  })

  const toggleWeek = (week: string) =>
    setPickedWeeks((prev) => (prev.includes(week) ? prev.filter((w) => w !== week) : [...prev, week]))

  const title = 'Copy availability to other weeks'

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="bg-white dark:bg-neutral-800 rounded-lg shadow-xl max-w-lg w-full mx-4 max-h-[90vh] flex flex-col border border-neutral-200 dark:border-neutral-700"
      >
        <div className="px-6 py-4 border-b border-neutral-300 dark:border-neutral-700">
          <h2 className="text-lg font-semibold text-neutral-950 dark:text-neutral-100">{title}</h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            From {format(weekStart, 'd MMM')} – {format(addDays(weekStart, 6), 'd MMM yyyy')}
          </p>
        </div>

        <div className="px-6 py-4 space-y-4 overflow-y-auto">
          <ul className="text-sm text-neutral-700 dark:text-neutral-300 space-y-1">
            {sourceDays.map(({ date, record }) => (
              <li key={date}>
                <span className="inline-block w-12 font-medium">{format(new Date(`${date}T00:00:00`), 'EEE')}</span>
                {availabilityLabel(record)}
              </li>
            ))}
          </ul>
          <p className="text-xs text-neutral-600 dark:text-neutral-400">
            Preferred shifts and notes are copied too. Days with nothing set, or on approved leave, aren't copied.
          </p>

          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">Choose one or more weeks</span>
            {available.length > 0 && (
              <button
                type="button"
                className="text-xs text-primary-600 dark:text-primary-400 hover:underline"
                onClick={() => setPickedWeeks(allPicked ? [] : available)}
              >
                {allPicked ? 'Clear' : 'Select all'}
              </button>
            )}
          </div>
          <div className="space-y-1" role="group" aria-label="Weeks to copy to">
            {weeks.map((week) => {
              const isPicked = pickedWeeks.includes(week.key)
              const details = [
                week.alreadySet > 0 && `${plural(week.alreadySet, 'day')} already set`,
                week.leaveDays > 0 && `${plural(week.leaveDays, 'day')} on leave`
              ].filter(Boolean)
              return (
                <button
                  key={week.key}
                  type="button"
                  role="checkbox"
                  aria-checked={isPicked}
                  disabled={week.isOver}
                  title={week.isOver ? 'This week is over' : undefined}
                  onClick={() => toggleWeek(week.key)}
                  className={`w-full flex flex-wrap items-center justify-between gap-x-3 rounded-md border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                    isPicked
                      ? 'border-primary-500 bg-primary-50 text-primary-800 dark:bg-primary-950/40 dark:text-primary-200'
                      : 'border-neutral-300 text-neutral-700 enabled:hover:border-primary-400 dark:border-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  <span>
                    <span className="inline-block w-5" aria-hidden="true">{isPicked ? '✓' : ''}</span>
                    <span className="font-medium">{week.name}</span>
                    <span className="text-xs ml-2">{plural(week.offset, 'week')} ahead</span>
                  </span>
                  <span className="text-xs">{details.join(' · ')}</span>
                </button>
              )
            })}
          </div>

          {clashes > 0 && (
            <label className="flex items-start gap-2 text-sm text-neutral-800 dark:text-neutral-200">
              <input
                type="checkbox"
                className="mt-1"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
              />
              <span>
                Replace the {plural(clashes, 'day')} already set
                <span className="block text-xs text-neutral-600 dark:text-neutral-400">
                  Otherwise they are kept as they are.
                </span>
              </span>
            </label>
          )}
          {picked.length > 0 && (
            <p className="text-sm text-neutral-700 dark:text-neutral-300">
              {daysToCopy > 0 ? `${plural(daysToCopy, 'day')} will be set.` : 'There is nothing new to copy.'}
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-neutral-300 dark:border-neutral-700 flex justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={copy.isPending}>Cancel</Button>
          <Button variant="primary" onClick={() => copy.mutate()} disabled={copy.isPending || daysToCopy === 0}>
            {copy.isPending ? 'Copying…' : picked.length > 0 ? `Copy to ${plural(picked.length, 'week')}` : 'Copy'}
          </Button>
        </div>
      </div>
    </div>
  )
}

export default CopyAvailabilityModal
