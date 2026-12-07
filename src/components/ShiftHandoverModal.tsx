import React, { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { PhoneIcon, UserIcon, XMarkIcon } from '@heroicons/react/24/outline'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { shiftsApi } from '@/lib/api'
import { formatShiftTypeLabel, Shift } from '@/types'

export type HandoverDirection = 'previous' | 'next'

interface ShiftHandoverModalProps {
  shift: Shift
  direction: HandoverDirection
  onClose: () => void
}

const TITLES: Record<HandoverDirection, string> = {
  previous: 'Taking over from',
  next: 'Handing over to',
}

const hhmm = (t: string) => t.substring(0, 5)

/** Shows who the viewer takes a shift over from, or hands it over to, with phone numbers. */
const ShiftHandoverModal: React.FC<ShiftHandoverModalProps> = ({ shift, direction, onClose }) => {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['shiftHandover', shift.id],
    queryFn: () => shiftsApi.getHandover(shift.id),
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const side = data?.[direction]
  const neighbour = side?.shifts[0]

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="handover-title">
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="fixed inset-0 bg-neutral-1000 bg-opacity-75" onClick={onClose} />
        <div className="relative w-full max-w-sm bg-white dark:bg-neutral-800 rounded-lg p-6 shadow-xl border border-neutral-200 dark:border-neutral-700">
          <div className="flex items-start justify-between mb-1">
            <h2 id="handover-title" className="text-lg font-semibold text-neutral-950">
              {TITLES[direction]}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-md text-neutral-500 hover:text-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700"
              aria-label="Close"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
          <p className="text-sm text-neutral-600 mb-4">
            Your shift: {format(new Date(`${shift.date}T00:00:00`), 'EEE d MMM')}, {hhmm(shift.start_time)}–{hhmm(shift.end_time)}
          </p>

          {isLoading ? (
            <div className="flex justify-center py-6">
              <LoadingSpinner size="md" />
            </div>
          ) : isError || !side ? (
            <p className="text-sm text-danger-600 py-4">Couldn't load handover details. Please try again.</p>
          ) : (
            <>
              {neighbour && (
                <p className="text-xs font-medium uppercase tracking-wide text-neutral-600 mb-2">
                  {formatShiftTypeLabel(neighbour.shift_type)} · {format(new Date(`${neighbour.date}T00:00:00`), 'EEE d MMM')},{' '}
                  {hhmm(neighbour.start_time)}–{hhmm(neighbour.end_time)}
                </p>
              )}
              {side.staff.length === 0 ? (
                <div className="flex items-center gap-3 rounded-lg border border-dashed border-neutral-300 px-4 py-3 text-neutral-600">
                  <UserIcon className="h-5 w-5" />
                  <span className="font-medium">No Staff</span>
                </div>
              ) : (
                <ul className="space-y-2">
                  {side.staff.map((person) => (
                    <li
                      key={person.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-neutral-200 dark:border-neutral-700 px-4 py-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserIcon className="h-5 w-5 flex-shrink-0 text-primary-600" />
                        <span className="font-medium text-neutral-950 truncate">
                          {person.name}
                          {person.is_you && <span className="text-neutral-600 font-normal"> (you)</span>}
                        </span>
                      </div>
                      {person.phone ? (
                        <a
                          href={`tel:${person.phone}`}
                          className="flex items-center gap-1.5 text-sm text-primary-700 hover:underline whitespace-nowrap"
                        >
                          <PhoneIcon className="h-4 w-4" />
                          {person.phone}
                        </a>
                      ) : (
                        <span className="text-sm text-neutral-500 whitespace-nowrap">No phone</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default ShiftHandoverModal
