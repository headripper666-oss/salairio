import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { useSettings } from '@/hooks/useSettings'
import { getCalendarDaysBetween } from '@/services/firestore/calendarDays'
import { setConflictAccepted } from '@/services/firestore/settings'
import { getSports, setSportTime } from '@/services/firestore/sports'
import type { SportSession, UserSettings } from '@/types/firestore'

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
