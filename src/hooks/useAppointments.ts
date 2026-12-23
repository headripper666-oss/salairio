import { useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import {
  getAllAppointments,
  setAppointment,
  deleteAppointment,
} from '@/services/firestore/appointments'
import { toMonthKey } from '@/utils/dateUtils'
import type { Appointment } from '@/types/firestore'

// Cache global — un seul fetch pour tous les mois, filtrage côté client
function allApptKey(uid: string | null) {
  return ['appointments', uid]
}

export function useAllAppointments() {
  const uid = useAuthStore(s => s.user?.uid) ?? null

  return useQuery({
    queryKey: allApptKey(uid),
    queryFn: () => getAllAppointments(uid!),
    enabled: !!uid,
    staleTime: 5 * 60 * 1000,
  })
}

export function useAppointmentsMonth(year: number, month: number) {
  const monthKey = toMonthKey(year, month)
  const { data, isLoading } = useAllAppointments()

  const appointments = (data ?? []).filter(a => a.date.startsWith(monthKey))

  return { appointments, isLoading }
}

interface SaveOptions {
  onGoogleSync?: (appt: Omit<Appointment, 'createdAt'>) => Promise<void>
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function useSaveAppointment(_year: number, _month: number, options?: SaveOptions) {
  const uid = useAuthStore(s => s.user?.uid) ?? null
  const queryClient = useQueryClient()
  // Ref pour éviter que le callback soit figé à l'initialisation du mutation
  const onGoogleSyncRef = useRef(options?.onGoogleSync)
  onGoogleSyncRef.current = options?.onGoogleSync

  return useMutation({
    mutationFn: (appt: Omit<Appointment, 'createdAt'>) => setAppointment(uid!, appt),

    onMutate: async (appt) => {
      const qKey = allApptKey(uid)
      await queryClient.cancelQueries({ queryKey: qKey })
      const previous = queryClient.getQueryData<Appointment[]>(qKey)

      const optimistic: Appointment = {
        ...appt,
        createdAt: { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 } as Appointment['createdAt'],
      }
      queryClient.setQueryData<Appointment[]>(qKey, (old = []) => {
        const filtered = old.filter(a => a.id !== appt.id)
        return [...filtered, optimistic]
      })

      return { previous }
    },

    onError: (_err, _appt, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(allApptKey(uid), context.previous)
      }
    },

    onSuccess: async (_data, appt) => {
      if (onGoogleSyncRef.current) {
        try {
          await onGoogleSyncRef.current(appt)
        } catch {
          // Sync Google best-effort : ne bloque pas si échoue
        }
      }
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: allApptKey(uid) })
    },
  })
}

interface DeleteOptions {
  onGoogleUnsync?: (googleEventId: string) => Promise<void>
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function useDeleteAppointment(_year: number, _month: number, options?: DeleteOptions) {
  const uid = useAuthStore(s => s.user?.uid) ?? null
  const queryClient = useQueryClient()
  const onGoogleUnsyncRef = useRef(options?.onGoogleUnsync)
  onGoogleUnsyncRef.current = options?.onGoogleUnsync

  return useMutation({
    mutationFn: (id: string) => deleteAppointment(uid!, id),

    onMutate: async (id) => {
      const qKey = allApptKey(uid)
      await queryClient.cancelQueries({ queryKey: qKey })
      const previous = queryClient.getQueryData<Appointment[]>(qKey)
      queryClient.setQueryData<Appointment[]>(qKey, (old = []) => old.filter(a => a.id !== id))
      return { previous }
    },

    onError: (_err, _id, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(allApptKey(uid), context.previous)
      }
    },

    onSuccess: async (_data, id, context: { previous?: Appointment[] } | undefined) => {
      if (onGoogleUnsyncRef.current) {
        // Lire depuis le snapshot optimiste capturé dans onMutate
        const appt = context?.previous?.find((a: Appointment) => a.id === id)
        if (appt?.googleEventId) {
          try {
            await onGoogleUnsyncRef.current(appt.googleEventId)
          } catch {
            // Sync Google best-effort
          }
        }
      }
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: allApptKey(uid) })
    },
  })
}
