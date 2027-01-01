import React, { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { shiftsApi } from '@/lib/api'
import type { AttendanceLog } from '@/types'

// Start or end a shift for a staff member who can't (flat phone, no signal...). The time
// defaults to now and can be changed; payroll uses it. Backend: POST /shifts/:id/clock-in|out.

export type ClockAction = 'start' | 'end'

// Mirrors EARLY_CLOCK_IN_MINUTES / OVERTIME_ELIGIBLE_MINUTES in MyRotaProNode/utils/shiftTime.js.
const EARLY_START_MINUTES = 15
const OVERTIME_MINUTES = 15

const toInput = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm")

interface ClockForStaffModalProps {
  log: AttendanceLog | null
  action: ClockAction
  onClose: () => void
  onDone: (message: string) => void
}

const ClockForStaffModal: React.FC<ClockForStaffModalProps> = ({ log, action, onClose, onDone }) => {
  const [time, setTime] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!log) return
    setTime(toInput(new Date()))
    setReason('')
    setError(null)
  }, [log, action])

  if (!log) return null

  const now = new Date()
  const scheduledStart = new Date(log.scheduled_start)
  const scheduledEnd = new Date(log.scheduled_end)
  const isStart = action === 'start'

  // The same limits the server checks, so the picker can't offer a time it will refuse.
  const min = isStart
    ? new Date(scheduledStart.getTime() - EARLY_START_MINUTES * 60000)
    : log.clock_in_time
      ? new Date(new Date(log.clock_in_time).getTime() + 60000)
      : scheduledStart
  const max = isStart ? new Date(Math.min(now.getTime(), scheduledEnd.getTime())) : now

  const chosen = time ? new Date(time) : null
  const overtime =
    !isStart && chosen && chosen.getTime() > scheduledEnd.getTime() + OVERTIME_MINUTES * 60000
  const canSave = !!chosen && !Number.isNaN(chosen.getTime()) && reason.trim().length > 0 && !saving

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSave || !chosen) return
    setSaving(true)
    setError(null)
    try {
      const body = { user_id: log.user_id, time: chosen.toISOString(), reason: reason.trim() }
      if (isStart) await shiftsApi.clockIn(log.shift_id, body)
      else await shiftsApi.clockOut(log.shift_id, body)
      onDone(`${isStart ? 'Started' : 'Ended'} ${log.user_name}'s shift at ${format(chosen, 'HH:mm')}`)
      onClose()
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || `Failed to ${action} the shift`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex min-h-full items-end justify-center p-4 text-center sm:items-center sm:p-0">
        <div className="fixed inset-0 bg-neutral-1000 bg-opacity-75 transition-opacity" onClick={onClose} />
        <div className="relative transform overflow-hidden rounded-lg bg-white dark:bg-neutral-800 text-left shadow-xl border border-neutral-200 dark:border-neutral-700 transition-all sm:my-8 sm:w-full sm:max-w-md">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{isStart ? 'Start shift' : 'End shift'} for {log.user_name}</CardTitle>
                <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={onClose} aria-label="Close">
                  <XMarkIcon className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                {log.home_name || 'Shift'} · {format(new Date(`${log.date}T00:00:00`), 'EEE d MMM')} ·{' '}
                {log.start_time}–{log.end_time}
                {!isStart && log.clock_in_time && <> · started {format(new Date(log.clock_in_time), 'HH:mm')}</>}
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1" htmlFor="clock-time">
                    {isStart ? 'Start time' : 'End time'}
                  </label>
                  <input
                    id="clock-time"
                    type="datetime-local"
                    value={time}
                    min={toInput(min)}
                    max={toInput(max)}
                    onChange={(e) => setTime(e.target.value)}
                    className="input w-full"
                  />
                  <p className="text-xs text-neutral-500 mt-1">
                    Payroll uses this time. Change it if they {isStart ? 'started' : 'finished'} earlier.
                  </p>
                  {overtime && (
                    <p className="text-xs text-warning-600 mt-1">
                      This is more than {OVERTIME_MINUTES} minutes after the scheduled end. Extra time is only paid
                      once an overtime request is approved.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1" htmlFor="clock-reason">
                    Reason (required)
                  </label>
                  <textarea
                    id="clock-reason"
                    rows={2}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Phone battery died on arrival"
                    className="input w-full"
                  />
                  <p className="text-xs text-neutral-500 mt-1">{log.user_name} will get a message with the time and reason.</p>
                </div>

                {error && <p className="text-sm text-danger-600">{error}</p>}

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant={isStart ? 'success' : 'danger'}
                    size="sm"
                    loading={saving}
                    disabled={!canSave}
                  >
                    {isStart ? 'Start shift' : 'End shift'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

export default ClockForStaffModal
