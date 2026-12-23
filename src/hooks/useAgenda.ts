import { useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { useAuthStore } from '@/store/authStore'
import { useAllAppointments } from '@/hooks/useAppointments'
import { useSettings } from '@/hooks/useSettings'
import { DEFAULT_SETTINGS } from '@/engine/constants'
import { buildItems, dayStart, findConflicts } from '@/engine/agenda'
import { toMinutes } from '@/engine/appointments'
import { shiftDate, todayStr } from '@/utils/dateUtils'
import { getCalendarDaysBetween } from '@/services/firestore/calendarDays'
import { setConflictAccepted } from '@/services/firestore/settings'
import { getChores, getSports, setChoreBlock, setSportSlot, setSportTime, type Activities } from '@/services/firestore/activities'
import type { Chore, SportSession, UserSettings } from '@/types/firestore'

/** Jusqu'où l'on cherche des conflits, en jours. */
const HORIZON = 60

/** Les jours saisis entre deux dates comprises. */
export function useCalendarRange(from: string, to: string) {
  const uid = useAuthStore(s => s.user?.uid) ?? null
  return useQuery({
    queryKey: ['calendarRange', uid, from, to],
    queryFn: () => getCalendarDaysBetween(uid!, from, to),
    enabled: !!uid,
    staleTime: 2 * 60 * 1000,
  })
}

/** Relu chaque minute tant que la page est à l'écran : l'autre app a pu changer quelque chose. */
function useActivities<T>(key: string, read: (uid: string) => Promise<Activities<T>>) {
  const uid = useAuthStore(s => s.user?.uid) ?? null
  return useQuery({
    queryKey: [key, uid],
    queryFn: () => read(uid!),
    enabled: !!uid,
    staleTime: 30 * 1000,
    refetchInterval: 60 * 1000,
  })
}

/** Séances prévues dans MuscuFlow. */
export const useSports = () => useActivities('sports', getSports)
/** Ménage placé par TaskFlow ou bloqué ici. */
export const useChores = () => useActivities('chores', getChores)

/** Enregistre un changement et le montre tout de suite ; l'autre app le reprend ensuite. */
function useSaveActivity<T extends { date: string }, V extends { date: string }>(key: string, write: (uid: string, v: V) => Promise<void>, preview: (list: T[], v: V) => T[]) {
  const uid = useAuthStore(s => s.user?.uid) ?? null
  const queryClient = useQueryClient()
  const queryKey = [key, uid]

  const { mutate } = useMutation({
    mutationFn: (v: V) => write(uid!, v),
    onMutate: async v => {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<Activities<T>>(queryKey, old => old && { ...old, list: preview(old.list, v) })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })
  return mutate
}

/** Heure d'une séance de MuscuFlow, qui la reprend en une minute environ. */
export const useSaveSportTime = () => useSaveActivity<SportSession, { date: string; time: string }>(
  'sports',
  (uid, { date, time }) => setSportTime(uid, date, time),
  (list, { date, time }) => list.map(s => (s.date === date ? { ...s, time } : s)),
)

type Slot = { date: string; slot: { time: string; durationMinutes: number } | null }

/** Créneau de sport réservé ici ; null = retiré. */
export const useSaveSportSlot = () => useSaveActivity<SportSession, Slot>(
  'sports',
  (uid, { date, slot }) => setSportSlot(uid, date, slot),
  (list, { date, slot }) => [...list.filter(s => s.date !== date), ...(slot ? [{ date, title: '', ...slot, slot: true }] : [])],
)

/** Créneau de ménage bloqué ici ; null = rendu à TaskFlow. */
export const useSaveChoreBlock = () => useSaveActivity<Chore, Slot>(
  'chores',
  (uid, { date, slot }) => setChoreBlock(uid, date, slot),
  (list, { date, slot }) => [...list.filter(c => c.date !== date || (!slot && !c.blocked)), ...(slot ? [{ date, ...slot, tasks: 0, blocked: true }] : [])],
)

/** Conflits marqués « C'est voulu ». */
export function useAcceptedConflicts() {
  const uid = useAuthStore(s => s.user?.uid) ?? null
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const accepted = settings?.acceptedConflicts ?? []

  const { mutate } = useMutation({
    mutationFn: ({ key, value }: { key: string; value: boolean }) => setConflictAccepted(uid!, key, value),
    onMutate: ({ key, value }) => {
      queryClient.setQueryData<UserSettings>(['settings', uid], old => {
        if (!old) return old
        const rest = (old.acceptedConflicts ?? []).filter(k => k !== key)
        return { ...old, acceptedConflicts: value ? [...rest, key] : rest }
      })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['settings', uid] }),
  })

  return { accepted, setAccepted: (key: string, value: boolean) => mutate({ key, value }) }
}

/** Tout ce qui a une heure entre deux dates comprises. `ready` : tout est lu, on peut dire ce qui est libre. */
export function useAgendaItems(from: string, to: string) {
  const { settings, isError: settingsFailed } = useSettings()
  const { data: appointments, isError: apptsFailed } = useAllAppointments()
  const { data: days, isError: daysFailed } = useCalendarRange(from, to)
  const { data: sports, isError: sportsFailed } = useSports()
  const { data: chores, isError: choresFailed } = useChores()
  const shifts = settings?.shifts ?? DEFAULT_SETTINGS.shifts

  const items = useMemo(() => {
    const within = <T extends { date: string }>(list?: T[]) => (list ?? []).filter(x => x.date >= from && x.date <= to)
    return buildItems(days ?? [], within(appointments), shifts, within(sports?.list), within(chores?.list))
  }, [days, appointments, shifts, sports, chores, from, to])

  return {
    items, days,
    ready: !!settings && !!appointments && !!days && (!!sports || sportsFailed) && (!!chores || choresFailed),
    failed: settingsFailed || apptsFailed || daysFailed,
    /** Apps reliées dont les activités n'ont pas pu être lues. */
    unreadable: [...(sportsFailed ? ['sport'] : []), ...(choresFailed ? ['ménage'] : [])],
  }
}

/** Conflits à venir : ceux à régler, et ceux marqués « C'est voulu ». */
export function useConflicts() {
  const today = todayStr()
  const { items, ready } = useAgendaItems(today, shiftDate(today, HORIZON))
  const { accepted, setAccepted } = useAcceptedConflicts()
  const now = dayStart(today) + (toMinutes(format(new Date(), 'HH:mm')) ?? 0)
  const conflicts = useMemo(() => findConflicts(items), [items]).filter(c => Math.max(c.a.end, c.b.end) > now)

  return {
    open: conflicts.filter(c => !accepted.includes(c.key)),
    accepted: conflicts.filter(c => accepted.includes(c.key)),
    ready, setAccepted,
  }
}
