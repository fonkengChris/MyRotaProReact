import React, { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { addWeeks, format, startOfWeek } from 'date-fns'
import toast from 'react-hot-toast'
import Button from '@/components/ui/Button'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { timetablesApi } from '@/lib/api'

interface OutreachPdfModalProps {
  onClose: () => void
}

// Matches OUTREACH_MAX_WEEKS on the server.
const MAX_WEEKS = 8

const mondayYmd = (date: Date) => format(startOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd')

/**
 * Download a combined outreach timetable for one city: every community outreach home in the
 * city on one grid per week. Built live from the rota; nothing is saved.
 */
const OutreachPdfModal: React.FC<OutreachPdfModalProps> = ({ onClose }) => {
  const { data: cities = [], isLoading, error } = useQuery({
    queryKey: ['outreach-cities'],
    queryFn: timetablesApi.getOutreachCities,
  })
  const [city, setCity] = useState('')
  const [weekStart, setWeekStart] = useState(() => mondayYmd(new Date()))
  const [weeks, setWeeks] = useState(1)
  const [downloading, setDownloading] = useState<string | null>(null)

  useEffect(() => {
    if (!city && cities.length) setCity(cities[0].city)
  }, [cities, city])

  const selected = cities.find((c) => c.city === city)
  const start = mondayYmd(new Date(`${weekStart}T00:00:00`))
  const end = format(addWeeks(new Date(`${start}T00:00:00`), weeks), 'yyyy-MM-dd')

  const download = async (target: string) => {
    setDownloading(target)
    try {
      await timetablesApi.downloadOutreachPdf({ city: target, start_date: start, weeks })
      toast.success(`${target} outreach PDF downloaded`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to download PDF')
    } finally {
      setDownloading(null)
    }
  }

  const downloadAll = async () => {
    for (const c of cities) {
      // One file per city, one after another so the browser doesn't block them.
      await download(c.city)
    }
  }

  const fieldClass =
    'w-full rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100'

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Outreach timetable PDF"
        className="bg-white dark:bg-neutral-800 rounded-lg shadow-xl max-w-md w-full mx-4 max-h-[90vh] flex flex-col border border-neutral-200 dark:border-neutral-700"
      >
        <div className="px-6 py-4 border-b border-neutral-300 dark:border-neutral-700">
          <h2 className="text-lg font-semibold text-neutral-950 dark:text-neutral-100">Outreach timetable PDF</h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            All outreach homes in a city on one grid, one page per week. Built from the current rota; nothing is saved.
          </p>
        </div>

        <div className="px-6 py-4 space-y-4 overflow-y-auto">
          {isLoading ? (
            <div className="flex justify-center py-6"><LoadingSpinner /></div>
          ) : error ? (
            <p className="text-sm text-red-600">Could not load outreach cities.</p>
          ) : cities.length === 0 ? (
            <p className="text-sm text-neutral-700 dark:text-neutral-300">
              No homes are marked as community outreach. Set the service type on the Homes page first.
            </p>
          ) : (
            <>
              <div>
                <label htmlFor="outreach-city" className="block text-sm font-medium text-neutral-800 dark:text-neutral-200 mb-1">City</label>
                <select id="outreach-city" className={fieldClass} value={city} onChange={(e) => setCity(e.target.value)}>
                  {cities.map((c) => (
                    <option key={c.city} value={c.city}>{c.city}</option>
                  ))}
                </select>
                {selected && (
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                    Includes: {selected.homes.map((h) => h.name).join(', ')}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="outreach-week" className="block text-sm font-medium text-neutral-800 dark:text-neutral-200 mb-1">Week starting</label>
                  <input
                    id="outreach-week"
                    type="date"
                    className={fieldClass}
                    value={weekStart}
                    onChange={(e) => e.target.value && setWeekStart(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="outreach-weeks" className="block text-sm font-medium text-neutral-800 dark:text-neutral-200 mb-1">Weeks</label>
                  <select id="outreach-weeks" className={fieldClass} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
                    {Array.from({ length: MAX_WEEKS }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                Mon {format(new Date(`${start}T00:00:00`), 'd MMM yyyy')} to Sun{' '}
                {format(new Date(new Date(`${end}T00:00:00`).getTime() - 86400000), 'd MMM yyyy')}
              </p>
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-neutral-300 dark:border-neutral-700 flex justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={!!downloading}>Close</Button>
          {cities.length > 1 && (
            <Button variant="outline" onClick={downloadAll} disabled={!!downloading}>
              All cities
            </Button>
          )}
          <Button variant="primary" onClick={() => download(city)} disabled={!city || !!downloading}>
            {downloading ? `Downloading ${downloading}…` : 'Download PDF'}
          </Button>
        </div>
      </div>
    </div>
  )
}

export default OutreachPdfModal
