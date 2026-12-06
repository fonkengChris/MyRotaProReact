import React, { useEffect, useState } from 'react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { payrollApi } from '@/lib/api'
import { PayrollAdjustment } from '@/types'

export interface StaffOption {
  id: string
  name: string
}

interface PayrollAdjustmentModalProps {
  isOpen: boolean
  onClose: () => void
  onSaved: () => void
  periodStart: string
  periodEnd: string
  homeId?: string
  // Staff member being adjusted (row "Adjust" button). When absent, staffOptions is
  // shown as a picker so staff missing from the table can be added.
  staff?: StaffOption
  staffOptions?: StaffOption[]
  adjustment?: PayrollAdjustment | null
}

type NumericField = 'day_hours' | 'night_hours' | 'sleep_nights' | 'leave_days' | 'amount'

const FIELDS: { key: NumericField; label: string; step: string; hint: string }[] = [
  { key: 'day_hours', label: 'Day hours', step: '0.25', hint: 'Paid at their hourly rate' },
  { key: 'night_hours', label: 'Night hours', step: '0.25', hint: 'Paid at their hourly rate' },
  { key: 'sleep_nights', label: 'Sleep nights', step: '1', hint: 'Paid at the sleep-night rate' },
  { key: 'leave_days', label: 'Leave days', step: '0.5', hint: '7.5 paid hours per day' },
  { key: 'amount', label: 'Amount (GBP)', step: '0.01', hint: 'Bonus, expenses or deduction' },
]

const emptyValues = (): Record<NumericField, string> => ({
  day_hours: '',
  night_hours: '',
  sleep_nights: '',
  leave_days: '',
  amount: '',
})

const PayrollAdjustmentModal: React.FC<PayrollAdjustmentModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  periodStart,
  periodEnd,
  homeId,
  staff,
  staffOptions = [],
  adjustment,
}) => {
  const [staffId, setStaffId] = useState('')
  const [date, setDate] = useState(periodEnd)
  const [values, setValues] = useState(emptyValues)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setError(null)
    setStaffId(staff?.id ?? adjustment?.user_id ?? '')
    if (adjustment) {
      setDate(adjustment.date)
      setReason(adjustment.reason)
      const next = emptyValues()
      for (const f of FIELDS) next[f.key] = adjustment[f.key] ? String(adjustment[f.key]) : ''
      setValues(next)
    } else {
      setDate(periodEnd)
      setReason('')
      setValues(emptyValues())
    }
  }, [isOpen, adjustment, staff, periodEnd])

  if (!isOpen) return null

  const staffName = staff?.name ?? adjustment?.user_name
  const numbers = Object.fromEntries(
    FIELDS.map((f) => [f.key, Number(values[f.key]) || 0])
  ) as Record<NumericField, number>
  const hasChange = FIELDS.some((f) => numbers[f.key] !== 0)
  const canSave = !!staffId && !!date && hasChange && reason.trim().length > 0 && !saving

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      const payload = { ...numbers, date, reason: reason.trim() }
      if (adjustment) {
        await payrollApi.updateAdjustment(adjustment.id, payload)
      } else {
        await payrollApi.createAdjustment({ ...payload, user_id: staffId, home_id: homeId })
      }
      onSaved()
      onClose()
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Failed to save adjustment')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex min-h-full items-end justify-center p-4 text-center sm:items-center sm:p-0">
        <div className="fixed inset-0 bg-neutral-1000 bg-opacity-75 transition-opacity" onClick={onClose} />
        <div className="relative transform overflow-hidden rounded-lg bg-white dark:bg-neutral-800 text-left shadow-xl border border-neutral-200 dark:border-neutral-700 transition-all sm:my-8 sm:w-full sm:max-w-lg">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{adjustment ? 'Edit payroll adjustment' : 'Adjust payroll'}</CardTitle>
                <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={onClose} aria-label="Close">
                  <XMarkIcon className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Add or take away from what the system calculated. Use a minus sign to reduce a value.
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 mb-1">Staff member</label>
                    {staffName || adjustment ? (
                      <p className="input w-full bg-neutral-50 dark:bg-neutral-900">{staffName || 'Unknown'}</p>
                    ) : (
                      <select
                        aria-label="Staff member"
                        value={staffId}
                        onChange={(e) => setStaffId(e.target.value)}
                        className="input w-full"
                      >
                        <option value="">Select staff…</option>
                        {staffOptions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 mb-1" htmlFor="adj-date">
                      Applies to date
                    </label>
                    <input
                      id="adj-date"
                      type="date"
                      value={date}
                      min={periodStart}
                      max={periodEnd}
                      onChange={(e) => setDate(e.target.value)}
                      className="input w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {FIELDS.map((f) => (
                    <div key={f.key}>
                      <label className="block text-sm font-medium text-neutral-700 mb-1" htmlFor={`adj-${f.key}`}>
                        {f.label}
                      </label>
                      <input
                        id={`adj-${f.key}`}
                        type="number"
                        step={f.step}
                        placeholder="0"
                        value={values[f.key]}
                        onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                        className="input w-full"
                      />
                      <p className="text-xs text-neutral-500 mt-0.5">{f.hint}</p>
                    </div>
                  ))}
                </div>

                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1" htmlFor="adj-reason">
                    Reason (required)
                  </label>
                  <textarea
                    id="adj-reason"
                    rows={2}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Forgot to clock in on 12 Nov, worked full shift"
                    className="input w-full"
                  />
                </div>

                {!hasChange && (
                  <p className="text-sm text-neutral-500">Enter at least one value to change.</p>
                )}
                {error && <p className="text-sm text-red-600">{error}</p>}

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" loading={saving} disabled={!canSave}>
                    {adjustment ? 'Save changes' : 'Add adjustment'}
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

export default PayrollAdjustmentModal
