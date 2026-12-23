import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { useSettings } from '@/hooks/useSettings'
import { getCalendarDaysBetween } from '@/services/firestore/calendarDays'
import { setConflictAccepted } from '@/services/firestore/settings'
import type { UserSettings } from '@/types/firestore'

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
