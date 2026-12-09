import React, { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { addDays, addWeeks, format, isValid, parseISO, startOfWeek } from 'date-fns'
import toast from 'react-hot-toast'
import {
  ArrowPathIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import { homesApi, keyWorkerRotaApi, serviceUsersApi, servicesApi, shiftsApi } from '@/lib/api'
import { usePermissions } from '@/hooks/useAuth'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import {
  ApplyKeyWorkerPatternsResult,
  Home,
  KeyWorkerPattern,
  KeyWorkerPatternEntry,
  KeyWorkerPatternRow,
  KeyWorkerPatternShiftType,
  KeyWorkerRotaShift,
  ServiceUser,
  SHIFT_TYPE_LABELS,
} from '@/types'

// The key worker rota: key workers' visits to homes, kept apart from the staff rota (it never
// counts towards a home's staffing). Admins set each key worker's repeating weekly pattern,
// apply it to a week as drafts, adjust, then publish. Key workers see the published rota.

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const VISIT_TYPES: KeyWorkerPatternShiftType[] = ['morning', 'day', 'afternoon', 'evening', 'long_day', 'night-wake', 'night-sleep', 'split']

type Ref = string | { _id?: string; id?: string } | null | undefined
const idOf = (v: Ref): string => (!v ? '' : typeof v === 'string' ? v : v.id || v._id || '')

const errorMessage = (error: any, fallback: string) =>
  error?.response?.data?.message ||
  error?.response?.data?.details?.join?.(', ') ||
  error?.response?.data?.error ||
  fallback

const inputClass =
  'block w-full rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 px-2 py-1.5 text-sm text-neutral-950 dark:text-neutral-100'
const labelClass = 'block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1'

function mondayOf(param?: string): Date {
  const parsed = param ? parseISO(param) : new Date()
  return startOfWeek(isValid(parsed) ? parsed : new Date(), { weekStartsOn: 1 })
}

/** Service users of one home, as checkboxes. */
const ServiceUserPicker: React.FC<{
  homeId: string
  serviceUsers: ServiceUser[]
  value: string[]
  onChange: (ids: string[]) => void
  disabled?: boolean
}> = ({ homeId, serviceUsers, value, onChange, disabled }) => {
  const atHome = serviceUsers.filter((su) => idOf(su.home_id as Ref) === homeId && su.is_active)
  if (!homeId) return <p className="text-xs text-neutral-500">Choose a home first</p>
  if (!atHome.length) return <p className="text-xs text-neutral-500">No service users at this home</p>
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {atHome.map((su) => (
        <label key={su.id} className="inline-flex items-center gap-1.5 text-sm text-neutral-800 dark:text-neutral-200">
          <input
            type="checkbox"
            disabled={disabled}
            checked={value.includes(su.id)}
            onChange={(e) => onChange(e.target.checked ? [...value, su.id] : value.filter((id) => id !== su.id))}
          />
          {su.name}
        </label>
      ))}
    </div>
  )
}

// ---- Add / edit one visit ------------------------------------------------------------------

interface VisitDraft {
  shiftId?: string
  keyWorkerId: string
  keyWorkerName: string
  date: string
  home_id: string
  start_time: string
  end_time: string
  shift_type: KeyWorkerPatternShiftType
  service_user_ids: string[]
  notes: string
}

const VisitModal: React.FC<{
  visit: VisitDraft
  homes: Home[]
  serviceUsers: ServiceUser[]
  onClose: () => void
  onSaved: () => void
}> = ({ visit, homes, serviceUsers, onClose, onSaved }) => {
  const [form, setForm] = useState<VisitDraft>(visit)
  const [saving, setSaving] = useState(false)
  const set = (patch: Partial<VisitDraft>) => setForm((f) => ({ ...f, ...patch }))

  const assign = async (shiftId: string) => {
    try {
      await shiftsApi.assignStaff(shiftId, form.keyWorkerId)
    } catch (error: any) {
      const body = error?.response?.data
      if (error?.response?.status === 409 && body?.overridable) {
        if (window.confirm(`${body.message || 'This visit breaks a scheduling rule.'}\n\nAssign anyway?`)) {
          await shiftsApi.assignStaff(shiftId, form.keyWorkerId, undefined, true)
          return
        }
      }
      // Don't leave an empty visit behind.
      await shiftsApi.delete(shiftId).catch(() => undefined)
      throw error
    }
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.home_id) return toast.error('Choose a home')
    setSaving(true)
    try {
      const fields = {
        home_id: form.home_id,
        date: form.date,
        start_time: form.start_time,
        end_time: form.end_time,
        shift_type: form.shift_type,
        service_user_ids: form.service_user_ids,
        notes: form.notes,
      }
      if (form.shiftId) {
        await shiftsApi.update(form.shiftId, fields as any)
      } else {
        const services = await servicesApi.getAll(form.home_id)
        const service = services.find((s: any) => s.is_active !== false) || services[0]
        if (!service) throw new Error('This home has no service; add one on the Services page first')
        const created: any = await shiftsApi.create({
          ...fields,
          rota: 'key_worker',
          service_id: idOf(service as any),
          required_staff_count: 1,
        } as any)
        await assign(created.id || created._id)
      }
      toast.success(form.shiftId ? 'Visit updated' : 'Visit added')
      onSaved()
    } catch (error: any) {
      toast.error(error instanceof Error && !(error as any).response ? error.message : errorMessage(error, 'Failed to save visit'))
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!form.shiftId || !window.confirm('Delete this visit? The key worker is told if it was published.')) return
    setSaving(true)
    try {
      await shiftsApi.delete(form.shiftId)
      toast.success('Visit deleted')
      onSaved()
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to delete visit'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex min-h-full items-end justify-center p-4 sm:items-center">
        <div className="fixed inset-0 bg-neutral-1000 bg-opacity-75" onClick={onClose} />
        <form
          onSubmit={save}
          className="relative w-full max-w-lg rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-5 shadow-xl space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-medium text-neutral-950 dark:text-neutral-100">
              {form.shiftId ? 'Edit visit' : 'Add visit'} · {form.keyWorkerName}
            </h3>
            <button type="button" onClick={onClose} className="text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-200">
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Date</label>
              <input type="date" className={inputClass} value={form.date} onChange={(e) => set({ date: e.target.value })} required />
            </div>
            <div>
              <label className={labelClass}>Home</label>
              <select className={inputClass} value={form.home_id} onChange={(e) => set({ home_id: e.target.value, service_user_ids: [] })} required>
                <option value="">Choose…</option>
                {homes.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass}>Start</label>
              <input type="time" className={inputClass} value={form.start_time} onChange={(e) => set({ start_time: e.target.value })} required />
            </div>
            <div>
              <label className={labelClass}>End</label>
              <input type="time" className={inputClass} value={form.end_time} onChange={(e) => set({ end_time: e.target.value })} required />
            </div>
            <div className="col-span-2">
              <label className={labelClass}>Type</label>
              <select className={inputClass} value={form.shift_type} onChange={(e) => set({ shift_type: e.target.value as KeyWorkerPatternShiftType })}>
                {VISIT_TYPES.map((t) => <option key={t} value={t}>{SHIFT_TYPE_LABELS[t]}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={labelClass}>For service users (optional)</label>
            <ServiceUserPicker homeId={form.home_id} serviceUsers={serviceUsers} value={form.service_user_ids} onChange={(ids) => set({ service_user_ids: ids })} />
          </div>
          <div>
            <label className={labelClass}>Notes</label>
            <input className={inputClass} value={form.notes} maxLength={500} onChange={(e) => set({ notes: e.target.value })} />
          </div>
          <div className="flex items-center justify-between pt-2">
            {form.shiftId ? (
              <Button type="button" variant="danger" size="sm" onClick={remove} disabled={saving}>
                <TrashIcon className="h-4 w-4 mr-1" /> Delete
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>Cancel</Button>
              <Button type="submit" size="sm" loading={saving}>Save</Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

// ---- Pattern editor (one key worker) -------------------------------------------------------

const blankEntry = (): KeyWorkerPatternEntry => ({
  weekday: 1,
  home_id: '',
  start_time: '09:00',
  end_time: '17:00',
  shift_type: 'day',
  service_user_ids: [],
  notes: '',
})

const PatternEditor: React.FC<{
  row: KeyWorkerPatternRow
  homes: Home[]
  serviceUsers: ServiceUser[]
  canEdit: boolean
  onSaved: () => void
}> = ({ row, homes, serviceUsers, canEdit, onSaved }) => {
  const initial = useMemo<Omit<KeyWorkerPattern, 'user_id'>>(() => ({
    entries: (row.pattern.entries || []).map((e) => ({
      ...e,
      home_id: idOf(e.home_id as Ref),
      service_id: e.service_id ? idOf(e.service_id as Ref) : null,
      service_user_ids: (e.service_user_ids || []).map((id) => idOf(id as Ref)),
    })),
    effective_from: row.pattern.effective_from,
    effective_to: row.pattern.effective_to,
    is_active: row.pattern.is_active !== false,
  }), [row])
  const [pattern, setPattern] = useState(initial)
  const [saving, setSaving] = useState(false)
  const dirty = JSON.stringify(pattern) !== JSON.stringify(initial)

  const setEntry = (i: number, patch: Partial<KeyWorkerPatternEntry>) =>
    setPattern((p) => ({ ...p, entries: p.entries.map((e, j) => (j === i ? { ...e, ...patch } : e)) }))

  const save = async () => {
    setSaving(true)
    try {
      await keyWorkerRotaApi.savePattern(row.user._id, pattern)
      toast.success(`Pattern saved for ${row.user.name}`)
      onSaved()
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to save pattern'))
    } finally {
      setSaving(false)
    }
  }

  const sorted = pattern.entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => a.entry.weekday - b.entry.weekday || a.entry.start_time.localeCompare(b.entry.start_time))

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{row.user.name}</CardTitle>
          <label className="inline-flex items-center gap-1.5 text-sm text-neutral-700 dark:text-neutral-300">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={pattern.is_active}
              onChange={(e) => setPattern((p) => ({ ...p, is_active: e.target.checked }))}
            />
            Pattern in use
          </label>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {sorted.length === 0 && <p className="text-sm text-neutral-500">No regular visits set.</p>}
        {sorted.map(({ entry, index }) => (
          <div key={index} className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3 space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
              <div>
                <label className={labelClass}>Day</label>
                <select className={inputClass} disabled={!canEdit} value={entry.weekday} onChange={(e) => setEntry(index, { weekday: Number(e.target.value) })}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Home</label>
                <select className={inputClass} disabled={!canEdit} value={entry.home_id} onChange={(e) => setEntry(index, { home_id: e.target.value, service_user_ids: [] })}>
                  <option value="">Choose…</option>
                  {homes.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
              </div>
              <div>
                <label className={labelClass}>Start</label>
                <input type="time" className={inputClass} disabled={!canEdit} value={entry.start_time} onChange={(e) => setEntry(index, { start_time: e.target.value })} />
              </div>
              <div>
                <label className={labelClass}>End</label>
                <input type="time" className={inputClass} disabled={!canEdit} value={entry.end_time} onChange={(e) => setEntry(index, { end_time: e.target.value })} />
              </div>
              <div className="flex gap-1">
                <select className={inputClass} disabled={!canEdit} value={entry.shift_type} onChange={(e) => setEntry(index, { shift_type: e.target.value as KeyWorkerPatternShiftType })}>
                  {VISIT_TYPES.map((t) => <option key={t} value={t}>{SHIFT_TYPE_LABELS[t]}</option>)}
                </select>
                {canEdit && (
                  <button
                    type="button"
                    aria-label="Remove visit"
                    className="p-1.5 text-neutral-500 hover:text-red-600"
                    onClick={() => setPattern((p) => ({ ...p, entries: p.entries.filter((_, j) => j !== index) }))}
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <ServiceUserPicker
              homeId={entry.home_id}
              serviceUsers={serviceUsers}
              value={entry.service_user_ids}
              disabled={!canEdit}
              onChange={(ids) => setEntry(index, { service_user_ids: ids })}
            />
          </div>
        ))}
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className={labelClass}>Starts</label>
            <input type="date" className={inputClass} disabled={!canEdit} value={pattern.effective_from || ''} onChange={(e) => setPattern((p) => ({ ...p, effective_from: e.target.value || null }))} />
          </div>
          <div>
            <label className={labelClass}>Ends (optional)</label>
            <input type="date" className={inputClass} disabled={!canEdit} value={pattern.effective_to || ''} onChange={(e) => setPattern((p) => ({ ...p, effective_to: e.target.value || null }))} />
          </div>
          {canEdit && (
            <div className="flex gap-2 ml-auto">
              <Button variant="outline" size="sm" onClick={() => setPattern((p) => ({ ...p, entries: [...p.entries, blankEntry()] }))}>
                <PlusIcon className="h-4 w-4 mr-1" /> Add visit
              </Button>
              <Button size="sm" onClick={save} loading={saving} disabled={!dirty}>Save pattern</Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

// ---- Page ----------------------------------------------------------------------------------

const KeyWorkerRota: React.FC = () => {
  const { weekStart: weekParam } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { isAdmin } = usePermissions()
  const [tab, setTab] = useState<'week' | 'patterns'>('week')
  const [editing, setEditing] = useState<VisitDraft | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [lastApply, setLastApply] = useState<ApplyKeyWorkerPatternsResult | null>(null)

  const monday = mondayOf(weekParam)
  const weekStart = format(monday, 'yyyy-MM-dd')
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const goToWeek = (d: Date) => {
    setLastApply(null)
    navigate(`/key-worker-rota/${format(d, 'yyyy-MM-dd')}`)
  }

  const { data: week, isLoading: weekLoading } = useQuery({
    queryKey: ['key-worker-rota', 'week', weekStart],
    queryFn: () => keyWorkerRotaApi.getWeek(weekStart),
  })
  const { data: patternRows = [], isLoading: patternsLoading } = useQuery({
    queryKey: ['key-worker-rota', 'patterns'],
    queryFn: () => keyWorkerRotaApi.getPatterns(),
  })
  const { data: homes = [] } = useQuery({ queryKey: ['homes'], queryFn: () => homesApi.getAll() })
  const { data: serviceUsers = [] } = useQuery({
    queryKey: ['service-users', 'all-active'],
    queryFn: () => serviceUsersApi.getAll({ is_active: true }),
    enabled: isAdmin,
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['key-worker-rota'] })

  // key worker id -> date -> visits
  const grid = useMemo(() => {
    const map = new Map<string, Map<string, KeyWorkerRotaShift[]>>()
    for (const shift of week?.shifts || []) {
      for (const a of shift.assigned_staff) {
        const kwId = idOf(a.user_id as Ref)
        if (!kwId) continue
        if (!map.has(kwId)) map.set(kwId, new Map())
        const byDate = map.get(kwId)!
        byDate.set(shift.date, [...(byDate.get(shift.date) || []), shift])
      }
    }
    return map
  }, [week])

  // Shifts whose key worker was removed (e.g. discarded draft on a manual visit) — admins can tidy them.
  const unassigned = (week?.shifts || []).filter((s) => s.assigned_staff.length === 0)

  const keyWorkers = patternRows.map((r) => r.user)

  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(label)
    try {
      await action()
      await refresh()
    } catch (error) {
      toast.error(errorMessage(error, `Failed to ${label}`))
    } finally {
      setBusy(null)
    }
  }

  const applyPatterns = () =>
    run('apply patterns', async () => {
      const result = await keyWorkerRotaApi.applyPatterns(weekStart)
      setLastApply(result)
      toast.success(`${result.shifts_created} draft visit${result.shifts_created === 1 ? '' : 's'} created`)
    })
  const publish = () =>
    run('publish', async () => {
      const { assignments_published } = await keyWorkerRotaApi.publishWeek(weekStart)
      toast.success(`Published ${assignments_published} visit${assignments_published === 1 ? '' : 's'}; key workers have been notified`)
    })
  const discard = () => {
    if (!window.confirm('Discard all draft visits for this week?')) return
    run('discard drafts', async () => {
      const { assignments_discarded } = await keyWorkerRotaApi.discardWeek(weekStart)
      setLastApply(null)
      toast.success(`Discarded ${assignments_discarded} draft visit${assignments_discarded === 1 ? '' : 's'}`)
    })
  }

  const openNew = (kw: { _id: string; name: string }, date: string) =>
    setEditing({
      keyWorkerId: kw._id,
      keyWorkerName: kw.name,
      date,
      home_id: '',
      start_time: '09:00',
      end_time: '17:00',
      shift_type: 'day',
      service_user_ids: [],
      notes: '',
    })
  const openExisting = (shift: KeyWorkerRotaShift, kw: { _id: string; name: string }) =>
    setEditing({
      shiftId: shift.id || shift._id,
      keyWorkerId: kw._id,
      keyWorkerName: kw.name,
      date: shift.date,
      home_id: idOf(shift.home_id),
      start_time: shift.start_time,
      end_time: shift.end_time,
      shift_type: (VISIT_TYPES as string[]).includes(shift.shift_type) ? (shift.shift_type as KeyWorkerPatternShiftType) : 'day',
      service_user_ids: (shift.service_user_ids || []).map((su) => idOf(su)),
      notes: shift.notes || '',
    })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-950 dark:text-neutral-100">Key Worker Rota</h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Key workers' visits to homes. Kept separate from the staff rota: visits never count towards a home's staffing.
          </p>
        </div>
        {isAdmin && (
          <div className="inline-flex rounded-md border border-neutral-300 dark:border-neutral-600 overflow-hidden text-sm">
            {(['week', 'patterns'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 ${tab === t ? 'bg-primary-600 text-white' : 'bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200'}`}
              >
                {t === 'week' ? 'Week' : 'Patterns'}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'patterns' && isAdmin ? (
        patternsLoading ? <LoadingSpinner /> : patternRows.length === 0 ? (
          <Card><CardContent className="py-6 text-sm text-neutral-600 dark:text-neutral-400">There are no active key workers.</CardContent></Card>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Each key worker's regular week. Use <strong>Apply patterns</strong> on the Week tab to turn a week of it into draft visits.
            </p>
            {patternRows.map((row) => (
              <PatternEditor
                key={`${row.user._id}-${JSON.stringify(row.pattern)}`}
                row={row}
                homes={homes}
                serviceUsers={serviceUsers}
                canEdit={isAdmin}
                onSaved={refresh}
              />
            ))}
          </div>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => goToWeek(addWeeks(monday, -1))} aria-label="Previous week">
              <ChevronLeftIcon className="h-4 w-4" />
            </Button>
            <span className="font-medium text-neutral-900 dark:text-neutral-100 tabular-nums">
              {format(monday, 'd MMM')} – {format(addDays(monday, 6), 'd MMM yyyy')}
            </span>
            <Button variant="outline" size="sm" onClick={() => goToWeek(addWeeks(monday, 1))} aria-label="Next week">
              <ChevronRightIcon className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={() => goToWeek(new Date())}>This week</Button>
            {isAdmin && (
              <Button size="sm" className="ml-auto" onClick={applyPatterns} loading={busy === 'apply patterns'} disabled={!!busy}>
                <ArrowPathIcon className="h-4 w-4 mr-1" /> Apply patterns
              </Button>
            )}
          </div>

          {isAdmin && week?.has_drafts && (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-amber-400 bg-amber-50 dark:bg-amber-900/20 px-4 py-3">
              <p className="text-sm text-amber-900 dark:text-amber-200 flex-1 min-w-[12rem]">
                This week has draft visits. Key workers don't see them and aren't told until you publish.
              </p>
              <Button variant="outline" size="sm" onClick={discard} disabled={!!busy}>Discard drafts</Button>
              <Button size="sm" onClick={publish} loading={busy === 'publish'} disabled={!!busy}>Publish week</Button>
            </div>
          )}

          {lastApply && lastApply.skipped.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Not created ({lastApply.skipped.length})</CardTitle>
                <CardDescription>Add these by hand if you still want them; admins can override rule breaks.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="list-disc pl-5 text-sm text-neutral-700 dark:text-neutral-300 space-y-1">
                  {lastApply.skipped.map((s, i) => <li key={i}>{s.reason}</li>)}
                </ul>
              </CardContent>
            </Card>
          )}

          {weekLoading || patternsLoading ? <LoadingSpinner /> : (
            <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-700">
              <table className="min-w-[56rem] w-full text-sm">
                <thead className="bg-neutral-50 dark:bg-neutral-800">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium text-neutral-700 dark:text-neutral-300 w-40">Key worker</th>
                    {days.map((d) => (
                      <th key={d.toISOString()} className="text-left px-2 py-2 font-medium text-neutral-700 dark:text-neutral-300">
                        {format(d, 'EEE d')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                  {keyWorkers.length === 0 && (
                    <tr><td colSpan={8} className="px-3 py-6 text-neutral-500">There are no active key workers.</td></tr>
                  )}
                  {keyWorkers.map((kw) => (
                    <tr key={kw._id} className="align-top">
                      <td className="px-3 py-2 font-medium text-neutral-900 dark:text-neutral-100">{kw.name}</td>
                      {days.map((d) => {
                        const date = format(d, 'yyyy-MM-dd')
                        const visits = grid.get(kw._id)?.get(date) || []
                        return (
                          <td key={date} className="px-1.5 py-1.5 min-w-[7.5rem]">
                            <div className="space-y-1">
                              {visits.map((shift) => {
                                const draft = shift.assigned_staff.some((a) => idOf(a.user_id as Ref) === kw._id && a.is_draft)
                                return (
                                  <button
                                    key={shift.id || shift._id}
                                    type="button"
                                    disabled={!isAdmin}
                                    onClick={() => openExisting(shift, kw)}
                                    className={`w-full text-left rounded px-2 py-1 border ${draft
                                      ? 'border-dashed border-amber-400 bg-amber-50 dark:bg-amber-900/20'
                                      : 'border-primary-200 dark:border-primary-800 bg-primary-50 dark:bg-primary-900/20'} ${isAdmin ? 'hover:ring-1 hover:ring-primary-400' : 'cursor-default'}`}
                                  >
                                    <div className="font-medium text-neutral-900 dark:text-neutral-100 truncate">{shift.home_id?.name || 'Home'}</div>
                                    <div className="text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                                      {shift.start_time}–{shift.end_time}{draft ? ' · Draft' : ''}
                                    </div>
                                    {shift.service_user_ids?.length > 0 && (
                                      <div className="text-xs text-neutral-600 dark:text-neutral-400 truncate">
                                        {shift.service_user_ids.map((su) => su.name).join(', ')}
                                      </div>
                                    )}
                                  </button>
                                )
                              })}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => openNew(kw, date)}
                                  className="w-full rounded border border-dashed border-neutral-300 dark:border-neutral-600 py-0.5 text-xs text-neutral-500 hover:text-primary-600 hover:border-primary-400"
                                  aria-label={`Add visit for ${kw.name} on ${format(d, 'EEEE d MMMM')}`}
                                >
                                  +
                                </button>
                              )}
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {isAdmin && unassigned.length > 0 && (
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              {unassigned.length} visit{unassigned.length === 1 ? ' has' : 's have'} no key worker this week
              {' '}
              <button
                className="underline"
                onClick={() => run('tidy up', async () => { await Promise.all(unassigned.map((s) => shiftsApi.delete(s.id || s._id))) })}
              >
                remove {unassigned.length === 1 ? 'it' : 'them'}
              </button>
            </p>
          )}
        </>
      )}

      {editing && (
        <VisitModal
          visit={editing}
          homes={homes}
          serviceUsers={serviceUsers}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            refresh()
          }}
        />
      )}
    </div>
  )
}

export default KeyWorkerRota
