import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import CopyAvailabilityModal from '@/components/CopyAvailabilityModal'
import { availabilityApi } from '@/lib/api'

vi.mock('@/lib/api', () => ({ availabilityApi: { copyWeek: vi.fn() } }))
const copyWeek = vi.mocked(availabilityApi.copyWeek)

const day = (date: string): any => ({ id: date, user_id: 'u1', date, status: 'available', is_available: true })
const leave: any = { status: 'approved', start_date: '2090-03-14', end_date: '2090-03-14' }

const renderModal = (weekStart = '2090-03-06', availabilities = [day('2090-03-06'), day('2090-03-07'), day('2090-03-13')]) => {
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CopyAvailabilityModal
        userId="u1"
        weekStart={new Date(`${weekStart}T00:00:00`)}
        availabilities={availabilities}
        approvedLeaveRequests={[leave]}
        onClose={onClose}
      />
    </QueryClientProvider>
  )
  return onClose
}

describe('CopyAvailabilityModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('copies to the chosen weeks, counting days already set and on leave', async () => {
    copyWeek.mockResolvedValue({ days_copied: 3, days_kept: 0, days_on_leave: 1 })
    const onClose = renderModal()
    expect(screen.getAllByRole('checkbox', { name: /ahead/ })).toHaveLength(5)

    fireEvent.click(screen.getByRole('checkbox', { name: /1 week ahead/ }))
    expect(screen.getByText('There is nothing new to copy.')).toBeTruthy()
    fireEvent.click(screen.getByLabelText(/Replace the 1 day already set/))
    expect(screen.getByText('1 day will be set.')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: /5 weeks ahead/ }))
    expect(screen.getByText('3 days will be set.')).toBeTruthy()
    fireEvent.click(screen.getByText('Copy to 2 weeks'))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(copyWeek).toHaveBeenCalledWith({
      user_id: 'u1', week_start: '2090-03-06', target_week_starts: ['2090-03-13', '2090-04-10'], replace_existing: true
    })
  })

  it('does not offer weeks that are over', () => {
    renderModal('2020-03-02', [day('2020-03-02')])
    for (const box of screen.getAllByRole('checkbox', { name: /ahead/ })) {
      expect((box as HTMLButtonElement).disabled).toBe(true)
    }
    expect(screen.queryByText('Select all')).toBeNull()
  })
})
