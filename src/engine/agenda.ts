import { DAY, DEFAULT_TRAVEL, UNKNOWN_DURATION, toMinutes, toTime } from '@/engine/appointments'
import { STATUS_STYLES } from '@/utils/colorUtils'
import type { Appointment, CalendarDay, Chore, DayStatus, ShiftDefinition, SportSession } from '@/types/firestore'

/**
 * Une activité à heure fixe. Les heures sont des minutes depuis un jour de référence,
 * pour que ce qui passe minuit se compare sans cas particulier.
 */
export interface AgendaItem {
  id: string
  kind: 'travail' | 'rdv' | 'sport' | 'menage'
  date: string
  title: string
  start: number
  end: number
  /** Créneau vraiment pris, trajets compris. */
  busyStart: number
  busyEnd: number
  status?: DayStatus
  appt?: Appointment
  sport?: SportSession
  chore?: Chore
  /** Se déplace tout seul (ménage placé par TaskFlow) : ne gêne rien. */
  flexible?: boolean
}

export interface Conflict { key: string; a: AgendaItem; b: AgendaItem }

/** Salairio ne connaît pas les horaires d'un jour supplémentaire : même hypothèse que TaskFlow. */
const EXTRA_DAY = { startTime: '08:00', endTime: '18:00' }
/** Journée où l'on cherche des créneaux libres, et durée minimale d'un créneau utile. */
const FREE_FROM = 7 * 60
const FREE_TO = 22 * 60
const FREE_MIN = 30
const STEP = 5

export function dayStart(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return (Date.UTC(y, m - 1, d) / 86_400_000) * DAY
}

/** Première heure où l'on peut encore prévoir quelque chose. */
function dayFrom(date: string, now?: { date: string; time: string }): number {
  const from = now?.date === date ? Math.ceil((toMinutes(now.time) ?? 0) / STEP) * STEP : 0
  return dayStart(date) + Math.max(FREE_FROM, from)
}

export function formatRange(start: number, end: number): string {
  return `${toTime(start)} – ${toTime(end)}`
}

export function formatDay(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
}

/** Séances de MuscuFlow, rangées par date ; une entrée incomplète (séance retirée entre-temps) est ignorée. */
export function readSports(sessions: unknown): SportSession[] {
  return Object.entries((sessions ?? {}) as Record<string, Partial<SportSession>>).flatMap(([date, s]) =>
    typeof s?.title === 'string' && typeof s.time === 'string' && Number(s.durationMinutes) > 0
      ? [{ date, title: s.title, time: s.time, durationMinutes: Number(s.durationMinutes), ...(s.slot === true && { slot: true }) }] : [],
  )
}

/** Ménage : un créneau bloqué dans Salairio remplace, ce jour-là, ce que TaskFlow avait placé. */
export function readChores(days: unknown, blocks: unknown): Chore[] {
  type Raw = { time?: unknown; durationMinutes?: unknown; tasks?: unknown }
  const valid = (r?: Raw) => typeof r?.time === 'string' && toMinutes(r.time) !== null && Number(r.durationMinutes) > 0
  const chore = (date: string, r: Raw, tasks: number, blocked: boolean): Chore => ({ date, time: String(r.time), durationMinutes: Number(r.durationMinutes), tasks, blocked })
  const planned = Object.entries((days ?? {}) as Record<string, Raw[]>).filter(([, l]) => Array.isArray(l))
  const tasksOf = (date: string) => planned.filter(([d]) => d === date).flatMap(([, l]) => l).reduce((n, r) => n + (Number(r.tasks) || 0), 0)
  const blocked = Object.entries((blocks ?? {}) as Record<string, Raw>).filter(([, r]) => valid(r)).map(([date, r]) => chore(date, r, tasksOf(date), true))
  return [
    ...blocked,
    ...planned.filter(([date]) => !blocked.some(b => b.date === date)).flatMap(([date, l]) => l.filter(valid).map(r => chore(date, r, Number(r.tasks) || 0, false))),
  ]
}

/** Adresse donnée par l'autre app pour s'ouvrir ; tout autre genre de lien est refusé. */
export function readLink(value: unknown): string | null {
  return typeof value === 'string' && /^(https?|intent):\/\//.test(value) ? value : null
}

/** La même adresse, sur un jour précis : `…/#/jour/<date>` pour MuscuFlow, `intent://ouvrir/<date>#Intent…` pour TaskFlow. */
export function linkOn(link: string, date: string): string {
  return link.startsWith('intent:') ? link.replace('#Intent;', `/${date}#Intent;`) : `${link.split('#')[0]}#/jour/${date}`
}

export function choreTitle({ tasks }: Pick<Chore, 'tasks'>): string {
  return tasks > 0 ? `Ménage, ${tasks} tâche${tasks > 1 ? 's' : ''}` : 'Ménage'
}

export function sportTitle({ title }: SportSession): string {
  return title ? `Sport, ${title}` : 'Sport'
}

export function buildItems(days: CalendarDay[], appointments: Appointment[], shifts: ShiftDefinition[], sports: SportSession[] = [], chores: Chore[] = []): AgendaItem[] {
  const work = days.flatMap((d): AgendaItem[] => {
    const hours = d.status === 'jour_supp' ? EXTRA_DAY
      : d.status === 'matin' || d.status === 'apres_midi' ? shifts.find(s => s.key === d.status) : undefined
    const from = toMinutes(hours?.startTime ?? ''), to = toMinutes(hours?.endTime ?? '')
    if (from === null || to === null) return []
    const start = dayStart(d.date) + from
    const end = dayStart(d.date) + to + (to <= from ? DAY : 0)
    return [{ id: `travail-${d.date}`, kind: 'travail', date: d.date, title: `Travail, ${STATUS_STYLES[d.status].label.toLowerCase()}`, start, end, busyStart: start, busyEnd: end, status: d.status }]
  })
  const rdv = appointments.flatMap((appt): AgendaItem[] => {
    const time = toMinutes(appt.time)
    if (time === null) return []
    const start = dayStart(appt.date) + time
    const end = start + (appt.durationMinutes ?? UNKNOWN_DURATION)
    const travel = appt.travelMinutes ?? DEFAULT_TRAVEL
    return [{ id: `rdv-${appt.id}`, kind: 'rdv', date: appt.date, title: appt.title, start, end, busyStart: start - travel, busyEnd: end + travel, appt }]
  })
  // À la maison : pas de trajet
  const sport = sports.flatMap((s): AgendaItem[] => {
    const time = toMinutes(s.time)
    if (time === null) return []
    const start = dayStart(s.date) + time
    const end = start + s.durationMinutes
    return [{ id: `sport-${s.date}`, kind: 'sport', date: s.date, title: sportTitle(s), start, end, busyStart: start, busyEnd: end, sport: s }]
  })
  const menage = chores.map((c): AgendaItem => {
    const start = dayStart(c.date) + (toMinutes(c.time) ?? 0)
    const end = start + c.durationMinutes
    return { id: c.blocked ? `menage-${c.date}` : `menage-${c.date}-${c.time}`, kind: 'menage', date: c.date, title: choreTitle(c), start, end, busyStart: start, busyEnd: end, chore: c, flexible: !c.blocked }
  })
  return [...work, ...rdv, ...sport, ...menage].sort((a, b) => a.start - b.start || a.end - b.end)
}

/** Le trajet de l'un ne doit pas mordre sur l'autre ; deux trajets, eux, peuvent se confondre. */
function clash(a: AgendaItem, b: AgendaItem): boolean {
  if (a.flexible || b.flexible) return false
  return (a.busyStart < b.end && b.start < a.busyEnd) || (b.busyStart < a.end && a.start < b.busyEnd)
}

/** `items` est trié par heure de début. La clé contient les heures et le trajet : un conflit accepté revient si l'un d'eux change. */
export function findConflicts(items: AgendaItem[]): Conflict[] {
  const sign = (i: AgendaItem) => `${i.id}@${i.busyStart}-${i.start}-${i.end}`
  return items.flatMap((a, i) => items.slice(i + 1).filter(b => clash(a, b)).map(b => ({ key: `${sign(a)}|${sign(b)}`, a, b })))
}

/** L'activité en cours de saisie, avant de l'enregistrer ; null sans heure valable. */
export function draftItem({ id = '', date, time, duration = UNKNOWN_DURATION, travel = 0 }: { id?: string; date: string; time: string; duration?: number; travel?: number }): AgendaItem | null {
  const at = toMinutes(time)
  if (at === null) return null
  const start = dayStart(date) + at
  const end = start + duration
  return { id, kind: 'rdv', date, title: '', start, end, busyStart: start - travel, busyEnd: end + travel }
}

/** Ce qui gêne cette activité ; `travelOnly` : seul le trajet déborde. */
export function clashesWith(item: AgendaItem, others: AgendaItem[]): { item: AgendaItem; travelOnly: boolean }[] {
  return others.filter(o => clash(item, o)).map(o => ({ item: o, travelOnly: !(item.start < o.end && o.start < item.end) }))
}

/** Heures les plus proches, avant et après, où l'activité tient ce jour-là avec ses trajets. */
export function nearestFree(item: AgendaItem, others: AgendaItem[], now?: { date: string; time: string }): number[] {
  const day = dayStart(item.date)
  let before: number | undefined
  for (let start = dayFrom(item.date, now); start + item.end - item.start <= day + FREE_TO; start += STEP) {
    const shift = start - item.start
    const moved = { ...item, start, end: item.end + shift, busyStart: item.busyStart + shift, busyEnd: item.busyEnd + shift }
    if (others.some(o => clash(moved, o))) continue
    if (start < item.start) before = start
    else return before === undefined ? [start] : [before, start]
  }
  return before === undefined ? [] : [before]
}

/** Créneaux libres d'un jour, trajets retirés ; aujourd'hui, seulement ce qui reste. */
export function freeSlots(date: string, items: AgendaItem[], now?: { date: string; time: string }): { start: number; end: number }[] {
  const day = dayStart(date)
  let from = dayFrom(date, now)
  const slots: { start: number; end: number }[] = []
  const add = (end: number) => { if (end - from >= FREE_MIN) slots.push({ start: from, end }) }
  for (const i of [...items].sort((a, b) => a.busyStart - b.busyStart)) {
    if (i.busyEnd <= from) continue
    add(Math.min(i.busyStart, day + FREE_TO))
    from = Math.max(from, i.busyEnd)
  }
  add(day + FREE_TO)
  return slots
}
