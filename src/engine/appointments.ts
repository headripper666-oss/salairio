import type { Appointment } from '@/types/firestore'

/** Trajet compté avant et après un rendez-vous quand il n'est pas indiqué. */
export const DEFAULT_TRAVEL = 45
/** Durée comptée quand elle est inconnue : bloque jusqu'à 1 h 45 après le début. */
export const UNKNOWN_DURATION = 60
export const DAY = 24 * 60

export function toMinutes(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

export function toTime(minutes: number): string {
  const m = ((minutes % DAY) + DAY) % DAY
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** Créneau où rien d'autre ne peut être prévu ; null si le rendez-vous n'a pas d'heure. */
export function busyRange(time: string, durationMinutes = UNKNOWN_DURATION, travelMinutes = DEFAULT_TRAVEL): { start: string; end: string } | null {
  const start = toMinutes(time)
  if (start === null) return null
  return { start: toTime(start - travelMinutes), end: toTime(start + durationMinutes + travelMinutes) }
}

export function endTime(time: string, durationMinutes: number): string {
  return toTime((toMinutes(time) ?? 0) + durationMinutes)
}

/** Durée entre deux heures ; une fin avant le début est le lendemain. */
export function durationBetween(start: string, end: string): number | undefined {
  const a = toMinutes(start), b = toMinutes(end)
  if (a === null || b === null || a === b) return undefined
  return (b - a + DAY) % DAY
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`
}

/** « 14:00 – 15:30 », ou « 14:00 » si la durée est inconnue. */
export function formatApptTime({ time, durationMinutes }: Pick<Appointment, 'time' | 'durationMinutes'>): string {
  return time && durationMinutes ? `${time} – ${endTime(time, durationMinutes)}` : time
}

/** Début et fin pour Google Agenda. */
export function toGoogleRange(date: string, time: string, durationMinutes = UNKNOWN_DURATION): { start: string; end: string } {
  const [y, mo, d] = date.split('-').map(Number)
  // Calcul en UTC : ces heures sont des heures de montre, le fuseau est donné à part.
  const iso = (min: number) => new Date(Date.UTC(y, mo - 1, d, 0, min)).toISOString().slice(0, 19)
  const start = toMinutes(time) ?? 0
  return { start: iso(start), end: iso(start + durationMinutes) }
}

function formatDelay(minutesBefore: number): string {
  if (minutesBefore >= DAY) return minutesBefore === DAY ? 'demain' : `dans ${minutesBefore / DAY} jours`
  return `dans ${formatDuration(minutesBefore)}`
}

export interface ApptReminder { id: string; title: string; body: string; at: Date }

/** Rappels à venir : les règles générales, plus le rappel propre à chaque rendez-vous. */
export function computeApptReminders(
  appointments: Pick<Appointment, 'id' | 'date' | 'title' | 'time' | 'reminderMinutes'>[],
  rules: number[],
  now: number,
): ApptReminder[] {
  return appointments.flatMap(appt => {
    const start = toMinutes(appt.time)
    if (start === null) return []
    const [y, mo, d] = appt.date.split('-').map(Number)
    const delays = new Set([...rules, ...(appt.reminderMinutes ? [appt.reminderMinutes] : [])])
    return [...delays].flatMap(before => {
      const at = new Date(y, mo - 1, d, 0, start - before)
      if (at.getTime() <= now) return []
      return [{ id: `appt-${appt.id}-${before}`, title: `📅 ${appt.title}`, body: `RDV ${formatDelay(before)} à ${appt.time}`, at }]
    })
  })
}
