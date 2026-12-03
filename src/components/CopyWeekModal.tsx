import React, { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format, addDays, addWeeks, startOfWeek } from 'date-fns'
import toast from 'react-hot-toast'
import Button from '@/components/ui/Button'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { shiftsApi, DuplicateWeekParams, DuplicateWeekResult, DuplicateWeekSkip } from '@/lib/api'

interface CopyWeekModalProps {
  homeId: string
  homeName?: string
  /** Monday of the week open in the Rota Editor. */
  weekStart: Date
  onClose: () => void
  onCopied: () => void
  onViewWeek: (weekStart: Date) => void
}

type Direction = 'to' | 'from'

// Matches MAX_COPY_WEEKS on the server.
const MAX_WEEKS = 5

const ymd = (date: Date) => format(date, 'yyyy-MM-dd')
const parseYmd = (value: string) => new Date(`${value}T00:00:00`)
const plural = (n: number, noun: string) => `${n} ${noun}${n !== 1 ? 's' : ''}`
const errorText = (error: any, fallback: string): string => error?.response?.data?.error || fallback
const skipKey = (item: DuplicateWeekSkip) => `${item.source_shift_id}|${item.user_id}`

const offsetLabel = (offset: number) =>
  offset > 0 ? `${plural(offset, 'week')} ahead` : `${plural(-offset, 'week')} behind`

const SkipDetails: React.FC<{ item: DuplicateWeekSkip }> = ({ item }) => (
  <div className="min-w-0">
    <span className="font-medium">
      {format(parseYmd(item.date), 'EEE d MMM')}, {item.start_time.substring(0, 5)}–{item.end_time.substring(0, 5)}
      {item.staff_name && ` · ${item.staff_name}`}
    </span>
    {item.messages.map((message, i) => (
      <div key={i}>{message}</div>
    ))}
  </div>
)

const amberBox =
  'text-sm text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-md px-3 py-2'

const CopyWeekModal: React.FC<CopyWeekModalProps> = ({ homeId, homeName, weekStart, onClose, onCopied, onViewWeek }) => {
  const [chosenDirection, setChosenDirection] = useState<Direction | null>(null)
  const [otherWeek, setOtherWeek] = useState<string | null>(null)
  const [includeUnassigned, setIncludeUnassigned] = useState(false)
  const [step, setStep] = useState<'choose' | 'preview'>('choose')
  // Conflicts the user has chosen to copy anyway, by shift and person.
  const [approved, setApproved] = useState<Map<string, DuplicateWeekSkip>>(new Map())
  const [isCopying, setIsCopying] = useState(false)
  const [result, setResult] = useState<DuplicateWeekResult | null>(null)

  const thisWeek = ymd(weekStart)
  const rangeStart = ymd(addWeeks(weekStart, -MAX_WEEKS))
  const rangeEnd = ymd(addDays(addWeeks(weekStart, MAX_WEEKS), 6))

  const { data: rangeShifts, isLoading, isError } = useQuery({
    queryKey: ['shifts', 'copy-week', homeId, rangeStart],
    queryFn: () =>
      shiftsApi.getAll({ home_id: homeId, start_date: rangeStart, end_date: rangeEnd, include_drafts: true }),
  })

  // What each week in range holds, keyed by its Monday.
  const weekCounts = useMemo(() => {
    const counts = new Map<string, { shifts: number; staffed: number; assignments: number }>()
    for (const shift of rangeShifts || []) {
      if (shift.is_active === false) continue
      const key = ymd(startOfWeek(parseYmd(shift.date), { weekStartsOn: 1 }))
      const count = counts.get(key) || { shifts: 0, staffed: 0, assignments: 0 }
      const assigned = (shift.assigned_staff || []).filter((a) => a.status !== 'declined').length
      count.shifts += 1
      count.assignments += assigned
      if (assigned > 0) count.staffed += 1
      counts.set(key, count)
    }
    return counts
  }, [rangeShifts])

  const countsFor = (week: string) => weekCounts.get(week) || { shifts: 0, staffed: 0, assignments: 0 }
  const canCopyFrom = (week: string) => {
    const counts = countsFor(week)
    return (includeUnassigned ? counts.shifts : counts.staffed) > 0
  }

  // A staffed week is usually copied out; one with nobody on it is usually filled from another.
  const direction: Direction = chosenDirection ?? (countsFor(thisWeek).assignments > 0 ? 'to' : 'from')
  const sourceWeek = direction === 'to' ? thisWeek : otherWeek
  const targetWeek = direction === 'to' ? otherWeek : thisWeek
  const isReady = !!sourceWeek && !!targetWeek && canCopyFrom(sourceWeek)

  const params: DuplicateWeekParams = {
    home_id: homeId,
    week_start: sourceWeek || '',
    target_week_start: targetWeek || '',
    include_unassigned: includeUnassigned,
    overrides: [...approved.values()].map((item) => ({
      source_shift_id: item.source_shift_id,
      user_id: item.user_id || '',
      conflict_types: item.conflict_types,
    })),
  }

  // Re-run on every tick: copying someone anyway can cause a later conflict (e.g. the weekly cap).
  const {
    data: preview,
    isFetching: isChecking,
    error: previewError,
  } = useQuery({
    queryKey: ['copy-week-preview', params],
    queryFn: () => shiftsApi.duplicateWeek({ ...params, preview: true }),
    enabled: step === 'preview' && !result && !isCopying,
    staleTime: 0,
    cacheTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  // Keep the last conflicts on screen while a tick is being re-checked.
  const [lastPreview, setLastPreview] = useState<DuplicateWeekResult | null>(null)
  if (step === 'preview' && preview && preview !== lastPreview) setLastPreview(preview)
  const shown = preview || lastPreview

  const skipped = shown?.skipped || []
  const skippedKeys = new Set(skipped.map(skipKey))
  const canOverride = skipped.filter((item) => item.overridable)
  const cannotCopy = skipped.filter((item) => !item.overridable)
  // An approved conflict that comes back has a new rule against it, so it needs ticking again.
  const copyingAnyway = [...approved.values()].filter((item) => !skippedKeys.has(skipKey(item)))
  const overrideRows = [...copyingAnyway, ...canOverride].sort((a, b) =>
    `${a.date} ${a.start_time} ${a.staff_name}`.localeCompare(`${b.date} ${b.start_time} ${b.staff_name}`)
  )
  const nothingToCopy = !!shown && shown.shifts_created === 0 && shown.assignments_copied === 0

  const toggleOverride = (item: DuplicateWeekSkip, checked: boolean) =>
    setApproved((prev) => {
      const next = new Map(prev)
      if (checked) next.set(skipKey(item), item)
      else next.delete(skipKey(item))
      return next
    })

  const backToChoose = () => {
    setStep('choose')
    setApproved(new Map())
    setLastPreview(null)
  }

  const handleCopy = async () => {
    setIsCopying(true)
    try {
      setResult(await shiftsApi.duplicateWeek(params))
    } catch (error) {
      toast.error(errorText(error, 'Failed to copy the week'))
    } finally {
      // A failed copy may still have saved some shifts.
      onCopied()
      setIsCopying(false)
    }
  }

  const weekName = (week: string) => `w/c ${format(parseYmd(week), 'd MMM')}`
  const todayYmd = ymd(new Date())
  const offsets = Array.from({ length: MAX_WEEKS * 2 + 1 }, (_, i) => i - MAX_WEEKS).filter((n) => n !== 0)
  const targetCounts = targetWeek ? countsFor(targetWeek) : null
  const targetStarted = !!targetWeek && targetWeek <= todayYmd

  const title = result
    ? `Copied to ${weekName(result.target_week_start)}`
    : step === 'preview' && sourceWeek && targetWeek
      ? `Copy ${weekName(sourceWeek)} to ${weekName(targetWeek)}`
      : 'Copy week'

  const renderChoose = () => {
    if (isLoading) return <div className="flex justify-center py-8"><LoadingSpinner /></div>
    if (isError) return <p className="text-sm text-danger-600">Couldn't load the surrounding weeks. Close this and try again.</p>
    return (
      <>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Copy direction">
          {(['to', 'from'] as Direction[]).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={direction === value}
              onClick={() => {
                setChosenDirection(value)
                setOtherWeek(null)
              }}
              className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                direction === value
                  ? 'border-primary-500 bg-primary-50 text-primary-800 dark:bg-primary-950/40 dark:text-primary-200'
                  : 'border-neutral-300 text-neutral-700 hover:border-primary-400 dark:border-neutral-600 dark:text-neutral-300'
              }`}
            >
              {value === 'to' ? 'Copy this week to…' : 'Copy into this week from…'}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-neutral-800 dark:text-neutral-200">
          <input
            type="checkbox"
            checked={includeUnassigned}
            onChange={(e) => setIncludeUnassigned(e.target.checked)}
          />
          Include shifts with no staff
        </label>
        {direction === 'to' && !canCopyFrom(thisWeek) && (
          <p className={amberBox}>
            {countsFor(thisWeek).shifts > 0
              ? 'No shifts this week have staff. Tick the box above to copy them without staff.'
              : 'This week has no shifts to copy. Copy into it from another week instead.'}
          </p>
        )}
        <div className="space-y-1 max-h-72 overflow-y-auto" role="radiogroup" aria-label="Week">
          {offsets.map((offset) => {
            const monday = addWeeks(weekStart, offset)
            const week = ymd(monday)
            const counts = countsFor(week)
            const ended = ymd(addDays(monday, 6)) < todayYmd
            // Nothing can be copied into a week that is over, or out of one with nothing in it.
            const disabled = direction === 'from' ? !canCopyFrom(week) : ended
            return (
              <button
                key={week}
                type="button"
                role="radio"
                aria-checked={otherWeek === week}
                disabled={disabled}
                title={disabled ? (direction === 'from' ? 'No shifts to copy' : 'This week is over') : undefined}
                onClick={() => setOtherWeek(week)}
                className={`w-full flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                  otherWeek === week
                    ? 'border-primary-500 bg-primary-50 text-primary-800 dark:bg-primary-950/40 dark:text-primary-200'
                    : 'border-neutral-300 text-neutral-700 enabled:hover:border-primary-400 dark:border-neutral-600 dark:text-neutral-300'
                }`}
              >
                <span>
                  <span className="font-medium">{weekName(week)}</span>
                  <span className="text-xs ml-2">{offsetLabel(offset)}</span>
                </span>
                <span className="text-xs">
                  {counts.shifts === 0
                    ? 'Empty'
                    : `${plural(counts.shifts, 'shift')} · ${plural(counts.assignments, 'assignment')}`}
                </span>
              </button>
            )
          })}
        </div>
        {targetCounts && targetCounts.shifts > 0 && (
          <p className={amberBox}>
            {weekName(targetWeek!)} already has {plural(targetCounts.shifts, 'shift')}. Matching shifts are filled,
            others are added alongside, and nothing is removed.
          </p>
        )}
        {targetStarted && (
          <p className={amberBox}>Shifts whose start time has already passed won't be copied.</p>
        )}
      </>
    )
  }

  const renderSummary = (summary: DuplicateWeekResult, done: boolean) => (
    <p className="text-sm text-neutral-700 dark:text-neutral-300">
      {plural(summary.shifts_created, 'shift')} {done ? 'created' : 'to create'}
      {summary.shifts_updated > 0 && `, ${summary.shifts_updated} existing ${done ? 'filled' : 'to fill'}`}
      {' '}and {plural(summary.assignments_copied, 'staff assignment')} {done ? 'copied' : 'to copy'}
      {summary.assignments_overridden > 0 && ` (${summary.assignments_overridden} despite a conflict)`}.
    </p>
  )

  const renderPreview = () => {
    if (!shown) {
      if (previewError) {
        return <p className="text-sm text-danger-600">{errorText(previewError, 'Failed to check for conflicts')}</p>
      }
      return (
        <div className="flex items-center justify-center gap-3 py-8 text-sm text-neutral-700 dark:text-neutral-300">
          <LoadingSpinner /> Checking for conflicts…
        </div>
      )
    }
    const live = shown.assignments_copied - shown.draft_assignments
    return (
      <div className="space-y-4" aria-busy={isChecking}>
        {renderSummary(shown, false)}
        {!!previewError && (
          <p className="text-sm text-danger-600">{errorText(previewError, 'Failed to check for conflicts')}</p>
        )}
        {skipped.length === 0 && copyingAnyway.length === 0 && (
          <p className="text-sm text-neutral-700 dark:text-neutral-300">No conflicts found.</p>
        )}
        {overrideRows.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              Conflicts you can override ({overrideRows.length}). Tick to copy anyway:
            </h3>
            <ul className="space-y-2">
              {overrideRows.map((item) => {
                const checked = !skippedKeys.has(skipKey(item))
                return (
                  <li key={skipKey(item)} className={amberBox}>
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={checked}
                        disabled={isChecking || isCopying}
                        onChange={(e) => toggleOverride(item, e.target.checked)}
                      />
                      <SkipDetails item={item} />
                    </label>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        {cannotCopy.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              Won't be copied ({cannotCopy.length}):
            </h3>
            <ul className="space-y-2">
              {cannotCopy.map((item, i) => (
                <li key={i} className={amberBox}><SkipDetails item={item} /></li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-neutral-600 dark:text-neutral-400">
          {live > 0 && `Staff on ${plural(live, 'assignment')} will be notified. `}
          {shown.draft_assignments > 0 &&
            `${plural(shown.draft_assignments, 'assignment')} will be copied as unpublished draft${shown.draft_assignments !== 1 ? 's' : ''}. `}
          {nothingToCopy && 'There is nothing new to copy.'}
        </p>
      </div>
    )
  }

  const renderResult = (done: DuplicateWeekResult) => (
    <>
      {renderSummary(done, true)}
      {done.skipped.length > 0 && (
        <>
          <p className="text-sm text-neutral-700 dark:text-neutral-300">
            {done.skipped.length} couldn't be copied. Check these in {weekName(done.target_week_start)}:
          </p>
          <ul className="space-y-2">
            {done.skipped.map((item, i) => (
              <li key={i} className={amberBox}><SkipDetails item={item} /></li>
            ))}
          </ul>
        </>
      )}
    </>
  )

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
            {homeName}
            {!result && step === 'choose' && `${homeName ? ' · ' : ''}this week: ${weekName(thisWeek)}`}
          </p>
        </div>
        <div className="px-6 py-4 space-y-4 overflow-y-auto">
          {result ? renderResult(result) : step === 'preview' ? renderPreview() : renderChoose()}
        </div>
        <div className="px-6 py-4 border-t border-neutral-300 dark:border-neutral-700 flex justify-end gap-3">
          {result ? (
            <>
              <Button variant="outline" onClick={onClose}>Close</Button>
              {result.target_week_start !== thisWeek && (
                <Button
                  variant="primary"
                  onClick={() => {
                    onViewWeek(parseYmd(result.target_week_start))
                    onClose()
                  }}
                >
                  View {weekName(result.target_week_start)}
                </Button>
              )}
            </>
          ) : step === 'preview' ? (
            <>
              <Button variant="outline" onClick={backToChoose} disabled={isCopying}>Back</Button>
              <Button
                variant="primary"
                onClick={handleCopy}
                disabled={isCopying || isChecking || !preview || !!previewError || nothingToCopy}
              >
                {isCopying ? 'Copying…' : isChecking ? 'Checking…' : 'Copy week'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button variant="primary" onClick={() => setStep('preview')} disabled={!isReady}>
                Check for conflicts
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default CopyWeekModal
