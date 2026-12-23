import type { CalendarDay, PillReminderTimes } from '@/types/firestore'
import { toDateStr } from '@/utils/dateUtils'

export interface PillReminder { date: string; time: string; at: Date }

const WORKED = ['matin', 'apres_midi', 'jour_supp']

/** Un rappel par jour, d'ici à la fin du mois prochain, à l'heure prévue pour le poste du jour. */
export function computePillReminders(
  days: Map<string, Pick<CalendarDay, 'status' | 'shiftKey'>>,
  times: PillReminderTimes,
  now: Date,
): PillReminder[] {
  const reminders: PillReminder[] = []
  const end = new Date(now.getFullYear(), now.getMonth() + 2, 1)
  for (const d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); d < end; d.setDate(d.getDate() + 1)) {
    const date = toDateStr(d.getFullYear(), d.getMonth() + 1, d.getDate())
    const day = days.get(date)
    const time = (day?.shiftKey && WORKED.includes(day.status) && times[day.shiftKey]) || times.offDay
    if (!time) continue
    const [h, m] = time.split(':').map(Number)
    const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m)
    if (at > now) reminders.push({ date, time, at })
  }
  return reminders
}
