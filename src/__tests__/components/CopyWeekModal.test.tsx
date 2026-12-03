import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import CopyWeekModal from '@/components/CopyWeekModal'
import { shiftsApi } from '@/lib/api'

vi.mock('@/lib/api', () => ({ shiftsApi: { getAll: vi.fn(), copyWeeks: vi.fn() } }))

const getAll = vi.mocked(shiftsApi.getAll)
const copyWeeks = vi.mocked(shiftsApi.copyWeeks)
const WEEK = new Date('2090-03-06T00:00:00') // a Monday

const shiftOn = (date: string, staff = 1): any => ({
  id: date, date, assigned_staff: Array.from({ length: staff }, (_, i) => ({ user_id: `u${i}`, status: 'assigned' })),
})
const summary = (overrides = {}): any => ({
  preview: true, source_week_start: '2090-03-06', target_week_start: '2090-04-10', source_shifts: 1, target_existing_shifts: 0,
  shifts_created: 1, shifts_updated: 0, assignments_copied: 1, assignments_overridden: 0, draft_assignments: 0, skipped: [], ...overrides,
})
const copied = (...weeks: any[]): any => ({ preview: true, source_week_start: '2090-03-06', weeks })
const conflict: any = {
  target_week_start: '2090-04-10',
  source_shift_id: 's1', user_id: 'u1', date: '2090-04-10', start_time: '08:00', end_time: '20:00', shift_type: 'day',
  staff_name: 'Jane Doe', reason: 'On leave', messages: ['On leave'], conflict_types: ['time_off'], overridable: true,
}
const doubleBooked: any = { ...conflict, user_id: 'u2', staff_name: 'John Roe', messages: ['Double-booked'], conflict_types: ['overlapping_shift'], overridable: false }

const renderModal = () => {
  const handlers = { onClose: vi.fn(), onCopied: vi.fn(), onViewWeek: vi.fn() }
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CopyWeekModal homeId="h1" homeName="Oak House" weekStart={WEEK} {...handlers} />
    </QueryClientProvider>
  )
  return handlers
}

describe('CopyWeekModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('offers the five weeks either side and copies a staffed week out, overriding a ticked conflict', async () => {
    getAll.mockResolvedValue([shiftOn('2090-03-07')])
    copyWeeks.mockImplementation(async (params) => {
      const ticked = (params.overrides || []).length > 0
      const far = summary({
        assignments_overridden: ticked ? 1 : 0,
        skipped: ticked ? [doubleBooked] : [conflict, doubleBooked],
      })
      return copied(summary({ target_week_start: '2090-03-13' }), far)
    })
    const handlers = renderModal()

    await screen.findByRole('checkbox', { name: /5 weeks ahead/ })
    expect(screen.getAllByRole('checkbox', { name: /weeks? (ahead|behind)/ })).toHaveLength(10)
    fireEvent.click(screen.getByText('Select all'))
    fireEvent.click(screen.getByText('Clear'))
    fireEvent.click(screen.getByRole('checkbox', { name: /5 weeks ahead/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /1 week ahead/ }))
    fireEvent.click(screen.getByText('Check for conflicts'))

    expect(await screen.findByText('Double-booked')).toBeTruthy()
    const tick = screen.getByRole('checkbox') // the double-booking has none
    fireEvent.click(tick)
    await waitFor(() => expect(screen.getAllByText(/1 despite a conflict/).length).toBeGreaterThan(0))
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(true)
    await waitFor(() => expect((screen.getByText('Copy to 2 weeks').closest('button') as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByText('Copy to 2 weeks'))

    fireEvent.click(await screen.findByText('View w/c 13 Mar'))
    expect(copyWeeks).toHaveBeenLastCalledWith({
      home_id: 'h1', week_start: '2090-03-06', target_week_starts: ['2090-03-13', '2090-04-10'], include_unassigned: false,
      overrides: [{ source_shift_id: 's1', target_week_start: '2090-04-10', user_id: 'u1', conflict_types: ['time_off'] }],
    })
    expect(handlers.onCopied).toHaveBeenCalledTimes(1)
    expect(handlers.onViewWeek).toHaveBeenCalled()
  })

  it('fills an empty week from another, offering only weeks with something to copy', async () => {
    getAll.mockResolvedValue([shiftOn('2090-02-28'), shiftOn('2090-03-14', 0)])
    copyWeeks.mockResolvedValue(copied(summary({ target_week_start: '2090-03-06' })))
    renderModal()

    const behind = await screen.findByRole('radio', { name: /1 week behind/ })
    const ahead = () => screen.getByRole('radio', { name: /1 week ahead/ }) as HTMLButtonElement
    expect(ahead().disabled).toBe(true)
    fireEvent.click(screen.getByLabelText('Include shifts with no staff'))
    expect(ahead().disabled).toBe(false)
    fireEvent.click(behind)
    fireEvent.click(screen.getByText('Check for conflicts'))

    expect(await screen.findByText('No conflicts found.')).toBeTruthy()
    expect(copyWeeks).toHaveBeenCalledWith(expect.objectContaining({
      week_start: '2090-02-27', target_week_starts: ['2090-03-06'], include_unassigned: true, preview: true,
    }))
  })
})
