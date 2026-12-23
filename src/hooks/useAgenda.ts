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
import { getSports, setSportTime } from '@/services/firestore/sports'
import type { SportSession, UserSettings } from '@/types/firestore'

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

/** Séances prévues dans MuscuFlow ; relues chaque minute tant que l'Agenda est à l'écran. */
export function useSports() {
  const uid = useAuthStore(s => s.user?.uid) ?? null
  return useQuery({
    queryKey: ['sports', uid],
    queryFn: () => getSports(uid!),
    enabled: !!uid,
    staleTime: 30 * 1000,
    refetchInterval: 60 * 1000,
  })
}

/** Change l'heure d'une séance ; MuscuFlow la reprend en une minute environ. */
export function useSaveSportTime() {
  const uid = useAuthStore(s => s.user?.uid) ?? null
  const queryClient = useQueryClient()
  const key = ['sports', uid]

  const { mutate } = useMutation({
    mutationFn: ({ date, time }: { date: string; time: string }) => setSportTime(uid!, date, time),
    onMutate: async ({ date, time }) => {
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData<SportSession[]>(key, old => old?.map(s => (s.date === date ? { ...s, time } : s)))
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
  return mutate
}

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
  const shifts = settings?.shifts ?? DEFAULT_SETTINGS.shifts

  const items = useMemo(() => {
    const within = <T extends { date: string }>(list?: T[]) => (list ?? []).filter(x => x.date >= from && x.date <= to)
    return buildItems(days ?? [], within(appointments), shifts, within(sports))
  }, [days, appointments, shifts, sports, from, to])

  return {
    items, days,
    ready: !!settings && !!appointments && !!days && (!!sports || sportsFailed),
    failed: settingsFailed || apptsFailed || daysFailed,
    sportsFailed,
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
