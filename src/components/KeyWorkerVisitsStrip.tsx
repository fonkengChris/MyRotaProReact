import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { addDays, format } from 'date-fns'
import { IdentificationIcon } from '@heroicons/react/24/outline'
import { keyWorkerRotaApi } from '@/lib/api'

/**
 * Read-only "who's visiting" line for a week: published key worker visits (the key worker
 * rota), so staff and rota editors know when a key worker is coming in. The server limits
 * staff to their own homes. Renders nothing when there are no visits.
 */
const KeyWorkerVisitsStrip: React.FC<{ weekStart: Date; homeId?: string; showHome?: boolean }> = ({ weekStart, homeId, showHome }) => {
  const start = format(weekStart, 'yyyy-MM-dd')
  const { data: visits = [] } = useQuery({
    queryKey: ['key-worker-rota', 'visits', start, homeId || 'mine'],
    queryFn: () => keyWorkerRotaApi.getVisits(start, homeId),
    select: (data) => (Array.isArray(data) ? data : []),
  })
  if (!visits.length) return null

  const days = Array.from({ length: 7 }, (_, i) => format(addDays(weekStart, i), 'yyyy-MM-dd'))
  return (
    <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-4 py-3">
      <div className="flex items-center gap-2 mb-2 text-sm font-medium text-neutral-800 dark:text-neutral-200">
        <IdentificationIcon className="h-4 w-4" />
        Key workers visiting this week
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {days.map((date) => {
          const today = visits.filter((v) => v.date === date)
          return (
            <div key={date} className="min-w-0">
              <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{format(new Date(`${date}T00:00:00`), 'EEE d')}</div>
              {today.length === 0 ? (
                <div className="text-xs text-neutral-400">—</div>
              ) : (
                today.map((v) => (
                  <div key={`${v.shift_id}-${v.key_worker_id}`} className="text-xs text-neutral-800 dark:text-neutral-200 truncate">
                    <span className="font-medium">{v.key_worker_name}</span>{' '}
                    <span className="tabular-nums text-neutral-600 dark:text-neutral-400">{v.start_time}–{v.end_time}</span>
                    {showHome && <span className="text-neutral-500"> · {v.home_name}</span>}
                  </div>
                ))
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default KeyWorkerVisitsStrip
