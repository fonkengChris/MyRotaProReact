import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import PayrollAdjustmentModal from '@/components/PayrollAdjustmentModal'
import { payrollApi } from '@/lib/api'

vi.mock('@/lib/api', () => ({
  payrollApi: { createAdjustment: vi.fn(), updateAdjustment: vi.fn() },
}))

const createAdjustment = vi.mocked(payrollApi.createAdjustment)
const updateAdjustment = vi.mocked(payrollApi.updateAdjustment)

const renderModal = (props: Partial<React.ComponentProps<typeof PayrollAdjustmentModal>> = {}) => {
  const handlers = { onClose: vi.fn(), onSaved: vi.fn() }
  render(
    <PayrollAdjustmentModal
      isOpen
      periodStart="2026-11-01"
      periodEnd="2026-11-30"
      homeId="h1"
      staff={{ id: 'u1', name: 'Jane Doe' }}
      {...handlers}
      {...props}
    />
  )
  return handlers
}

describe('PayrollAdjustmentModal', () => {
  beforeEach(() => vi.clearAllMocks())

  it('needs a value and a reason before saving', () => {
    renderModal()
    const save = screen.getByRole('button', { name: 'Add adjustment' })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Day hours'), { target: { value: '2' } })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'Missed clock-in' } })
    expect(save).not.toBeDisabled()
  })

  it('creates a signed adjustment for the staff member', async () => {
    createAdjustment.mockResolvedValue({} as any)
    const { onSaved, onClose } = renderModal()
    fireEvent.change(screen.getByLabelText('Day hours'), { target: { value: '2.5' } })
    fireEvent.change(screen.getByLabelText('Amount (GBP)'), { target: { value: '-10' } })
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: ' Missed clock-in ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add adjustment' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(createAdjustment).toHaveBeenCalledWith({
      user_id: 'u1',
      home_id: 'h1',
      date: '2026-11-30',
      day_hours: 2.5,
      night_hours: 0,
      sleep_nights: 0,
      leave_days: 0,
      amount: -10,
      reason: 'Missed clock-in',
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('edits an existing adjustment', async () => {
    updateAdjustment.mockResolvedValue({} as any)
    renderModal({
      adjustment: {
        id: 'a1', user_id: 'u1', user_name: 'Jane Doe', date: '2026-11-12',
        day_hours: 0, night_hours: 0, sleep_nights: 1, leave_days: 0, amount: 0, reason: 'Sleep-in not rostered',
      },
    })
    expect(screen.getByLabelText('Sleep nights')).toHaveValue(1)
    fireEvent.change(screen.getByLabelText('Sleep nights'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() =>
      expect(updateAdjustment).toHaveBeenCalledWith('a1', expect.objectContaining({ sleep_nights: 2, date: '2026-11-12' }))
    )
  })

  it('shows the server error', async () => {
    createAdjustment.mockRejectedValue({ response: { data: { error: 'amount cannot exceed 10000' } } })
    renderModal()
    fireEvent.change(screen.getByLabelText('Amount (GBP)'), { target: { value: '99999' } })
    fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add adjustment' }))
    expect(await screen.findByText('amount cannot exceed 10000')).toBeInTheDocument()
  })
})
