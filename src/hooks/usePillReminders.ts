import { useEffect, useRef } from 'react'
import { useSettings } from '@/hooks/useSettings'
import { useCalendarMonth } from '@/hooks/useCalendarMonth'
import { useGoogleCalendar } from '@/hooks/useGoogleCalendar'
import { queryClient } from '@/lib/queryClient'
import { getSettings, setPillGoogleEventIds } from '@/services/firestore/settings'
import { scheduleNotification, cancelNotificationsWithPrefix, isNotificationGranted } from '@/hooks/useNotifications'
import { createPillReminder, deleteEvent } from '@/services/googleCalendar'
import { useAuthStore } from '@/store/authStore'
import { computePillReminders, type PillReminder } from '@/engine/pillReminders'

const PILL_PREFIX = 'pill-'
// Une synchro Google à la fois, dans l'ordre : deux en parallèle créent des doublons
let googleSync: Promise<void> = Promise.resolve()

/** Programme les rappels du mois en cours et du suivant, quel que soit le mois affiché. */
export function usePillReminders() {
  const { settings, updateSettings } = useSettings()
  const { isConnected: isGoogleConnected, ensureValidToken } = useGoogleCalendar()
  const uid = useAuthStore(s => s.user?.uid) ?? null
  const lastHash = useRef<string>('')

  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  const current = useCalendarMonth(now.getFullYear(), now.getMonth() + 1)
  const following = useCalendarMonth(next.getFullYear(), next.getMonth() + 1)
  // Tant que les postes ne sont pas lus, chaque jour passerait pour un jour non travaillé
  const isReady = current.isSuccess && following.isSuccess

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
    if (!isReady || !settings?.pillReminderEnabled || !settings.pillReminderTimes) return

    const days = new Map([...current.dayMap, ...following.dayMap])
    const reminders = computePillReminders(days, settings.pillReminderTimes, new Date())
    const hash = JSON.stringify([reminders, isGoogleConnected])
    if (hash === lastHash.current) return
    lastHash.current = hash

    // Gotify (best-effort, ne bloque pas si non accordé)
    if (isNotificationGranted()) {
      cancelNotificationsWithPrefix(PILL_PREFIX).then(() => {
        for (const { date, at } of reminders) {
          scheduleNotification(`${PILL_PREFIX}${date}`, '💊 Rappel pilule', `N'oublie pas de prendre ta pilule !`, at)
        }
      })
    }

    // Google Agenda (best-effort, uniquement si connecté)
    if (isGoogleConnected && uid) {
      googleSync = googleSync.then(() => syncPillRemindersGoogle(reminders, uid, ensureValidToken))
    }
  }) // Relu à chaque rendu : l'empreinte ci-dessus évite tout travail inutile
}

async function syncPillRemindersGoogle(
  reminders: PillReminder[],
  uid: string,
  ensureValidToken: () => Promise<string | null>,
) {
  try {
    const token = await ensureValidToken()
    if (!token) return

    // Lire les IDs depuis Firestore directement (pas depuis le cache React Query qui peut être stale)
    const existing = (await getSettings(uid))?.pillGoogleEventIds ?? {}
    const wanted = new Map(reminders.map(r => [r.date, r.time]))
    const ids: typeof existing = {}

    // Supprimer les rappels obsolètes (date disparue ou heure changée)
    for (const [date, { eventId, time }] of Object.entries(existing)) {
      if (wanted.get(date) === time) ids[date] = { eventId, time }
      else deleteEvent(token, eventId).catch(() => {})
    }

    // Créer uniquement les rappels manquants
    for (const { date, time } of reminders) {
      if (ids[date]) continue
      try {
        ids[date] = { eventId: await createPillReminder(token, date, time), time }
      } catch {
        // best-effort
      }
    }

    await setPillGoogleEventIds(uid, ids)
    queryClient.invalidateQueries({ queryKey: ['settings', uid] })
  } catch {
    // best-effort
  }
}
