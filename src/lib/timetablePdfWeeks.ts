import { addDays, format, parseISO } from 'date-fns'
import type { Timetable } from '@/types'

export interface TimetablePdfWeek {
  /** 1-based week number, matching weekly_rotas[].week_number on the server */
  number: number
  /** Short label for a button, e.g. "Wk 1 · 4 Jan" */
  label: string
  /** Full label for a tooltip, e.g. "Week 1: 4 Jan – 10 Jan 2027" */
  title: string
}

/**
 * The weeks of a timetable, for per-week PDF buttons. Week N starts on
 * start_date + 7·(N−1), the same way timetableSync builds weekly_rotas.
 */
export function timetablePdfWeeks(timetable: Pick<Timetable, 'start_date' | 'total_weeks'>): TimetablePdfWeek[] {
  const count = Number(timetable.total_weeks) || 0
  if (!timetable.start_date || count < 1) return []
  let start: Date
  try {
    start = parseISO(String(timetable.start_date).slice(0, 10))
    if (Number.isNaN(start.getTime())) return []
  } catch {
    return []
  }
  return Array.from({ length: count }, (_, i) => {
    const from = addDays(start, i * 7)
    const to = addDays(from, 6)
    return {
      number: i + 1,
      label: `Wk ${i + 1} · ${format(from, 'd MMM')}`,
      title: `Week ${i + 1}: ${format(from, 'd MMM')} – ${format(to, 'd MMM yyyy')}`,
    }
  })
}
