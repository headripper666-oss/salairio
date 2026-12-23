import { useEffect, useRef } from 'react'
import { useSettings } from '@/hooks/useSettings'
import { getSettings } from '@/services/firestore/settings'
import { scheduleNotification, cancelNotificationsWithPrefix, isNotificationGranted } from '@/hooks/useNotifications'
import { createPillReminder, deleteEvent } from '@/services/googleCalendar'
import { useAuthStore } from '@/store/authStore'
import type { CalendarDayEnriched } from '@/hooks/useCalendarMonth'
import type { UserSettings } from '@/types/firestore'

const PILL_PREFIX = 'pill-'
// Verrou global pour éviter les syncs parallèles qui créent des doublons
let syncInProgress = false

function computeHash(
  dayMap: Map<string, CalendarDayEnriched>,
  times: Record<string, string>,
  year: number,
  month: number,
): string {
  const daysInMonth = new Date(year, month, 0).getDate()
  const entries = []
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const day = dayMap.get(date)
    entries.push(`${date}:${day?.status ?? 'vide'}:${day?.shiftKey ?? ''}`)
  }
  return entries.join('|') + JSON.stringify(times)
}

export function usePillReminders(
  dayMap: Map<string, CalendarDayEnriched>,
  isGoogleConnected: boolean,
  ensureValidToken: () => Promise<string | null>,
  year: number,
  month: number,
) {
  const { settings, updateSettings } = useSettings()
  const uid = useAuthStore(s => s.user?.uid) ?? null
  const lastHash = useRef<string>('')

  // Nettoyage Google Calendar quand les rappels pilule sont désactivés
  useEffect(() => {
    if (settings?.pillReminderEnabled) return
    if (!isGoogleConnected) return
    const existingIds = settings?.pillGoogleEventIds
    if (!existingIds || Object.keys(existingIds).length === 0) return

    ensureValidToken().then(token => {
      if (!token) return
      for (const { eventId } of Object.values(existingIds as Record<string, { eventId: string; time: string }>)) {
        deleteEvent(token, eventId).catch(() => {})
      }
      updateSettings({ pillGoogleEventIds: {} })
    })
  }, [settings?.pillReminderEnabled, isGoogleConnected]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!settings?.pillReminderEnabled) return
    if (!settings.pillReminderTimes) return

    const times = settings.pillReminderTimes
    const hash = computeHash(dayMap, times, year, month)

    if (hash === lastHash.current) return
    lastHash.current = hash

    const now = Date.now()
    const toSchedule: { id: string; at: Date; date: string; timeStr: string }[] = []
    const daysInMonth = new Date(year, month, 0).getDate()

    for (let d = 1; d <= daysInMonth; d++) {
      const date = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const day = dayMap.get(date)

      const workedStatuses = ['matin', 'apres_midi', 'jour_supp']
      const isWorked = day ? workedStatuses.includes(day.status) : false

      let timeStr: string
      if (isWorked && day?.shiftKey && times[day.shiftKey]) {
        timeStr = times[day.shiftKey]
      } else {
        timeStr = times.offDay
      }

      if (!timeStr) continue

      const [h, m] = timeStr.split(':').map(Number)
      const at = new Date(date)
      at.setHours(h, m, 0, 0)

      if (at.getTime() <= now) continue
      toSchedule.push({ id: `${PILL_PREFIX}${date}`, at, date, timeStr })
    }

    // Scheduling Gotify (best-effort, ne bloque pas si non accordé)
    if (isNotificationGranted()) {
      cancelNotificationsWithPrefix(PILL_PREFIX).then(() => {
        for (const { id, at } of toSchedule) {
          scheduleNotification(id, '💊 Rappel pilule', `N'oublie pas de prendre ta pilule !`, at)
        }
      })
    }

    // Sync Google Calendar (best-effort, uniquement si connecté)
    if (isGoogleConnected && uid) {
      syncPillRemindersGoogle(toSchedule, uid, ensureValidToken, updateSettings)
    }
  }, [dayMap, settings, isGoogleConnected]) // eslint-disable-line react-hooks/exhaustive-deps
}

async function syncPillRemindersGoogle(
  toSchedule: { date: string; timeStr: string }[],
  uid: string,
  ensureValidToken: () => Promise<string | null>,
  updateSettings: (updates: Partial<Omit<UserSettings, 'updatedAt'>>) => void,
) {
  // Verrou : une seule sync à la fois pour éviter les doublons
  if (syncInProgress) return
  syncInProgress = true

  try {
    const token = await ensureValidToken()
    if (!token) return

    // Lire les IDs depuis Firestore directement (pas depuis le cache React Query qui peut être stale)
    const freshSettings = await getSettings(uid)
    const existingIds = (freshSettings?.pillGoogleEventIds ?? {}) as Record<string, { eventId: string; time: string }>

    const newIds: Record<string, { eventId: string; time: string }> = {}
    const scheduleMap = new Map(toSchedule.map(s => [s.date, s.timeStr]))

    // Supprimer les rappels obsolètes (date disparue ou heure changée)
    for (const [date, { eventId, time }] of Object.entries(existingIds)) {
      const newTime = scheduleMap.get(date)
      if (!newTime || newTime !== time) {
        deleteEvent(token, eventId).catch(() => {})
      } else {
        newIds[date] = { eventId, time } // heure identique, conserver
      }
    }

    // Créer uniquement les rappels manquants
    for (const { date, timeStr } of toSchedule) {
      if (newIds[date]) continue // déjà sync et à jour
      try {
        const eventId = await createPillReminder(token, date, timeStr)
        newIds[date] = { eventId, time: timeStr }
      } catch {
        // best-effort
      }
    }

    updateSettings({ pillGoogleEventIds: newIds })
  } catch {
    // best-effort
  } finally {
    syncInProgress = false
  }
}
