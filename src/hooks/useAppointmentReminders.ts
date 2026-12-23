import { useEffect, useRef } from 'react'
import { useSettings } from '@/hooks/useSettings'
import { useAllAppointments } from '@/hooks/useAppointments'
import { scheduleNotification, cancelNotificationsWithPrefix, isNotificationGranted } from '@/hooks/useNotifications'
import { computeApptReminders } from '@/engine/appointments'

/** Programme les rappels de tous les rendez-vous à venir, quel que soit le mois affiché. */
export function useAppointmentReminders() {
  const { settings } = useSettings()
  const { data: appointments } = useAllAppointments()
  const lastHash = useRef<string>('')

  useEffect(() => {
    if (!settings || !appointments || !isNotificationGranted()) return

    const reminders = computeApptReminders(appointments, (settings.apptReminderRules ?? []).map(r => r.minutesBefore), Date.now())
    const hash = JSON.stringify(reminders)
    if (hash === lastHash.current) return
    lastHash.current = hash

    cancelNotificationsWithPrefix('appt-').then(() => {
      for (const { id, title, body, at } of reminders) scheduleNotification(id, title, body, at)
    })
  }, [appointments, settings])
}
