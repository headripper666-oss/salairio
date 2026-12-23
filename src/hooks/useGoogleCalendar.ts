// Hook d'intégration Google Calendar.
// Stocke l'access_token dans Firestore (même pattern que gotifyToken).
// requestGoogleToken() doit toujours être appelé depuis un clic utilisateur direct.

import { deleteField, doc, setDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { useAuthStore } from '@/store/authStore'
import { useGoogleSyncStore } from '@/store/googleSyncStore'
import { useSettings } from '@/hooks/useSettings'
import {
  requestGoogleToken,
  isTokenValid,
  createEvent,
  updateEvent,
  deleteEvent,
  GOOGLE_CALENDAR_ENABLED,
} from '@/services/googleCalendar'
import { setGoogleEventId } from '@/services/firestore/appointments'
import { queryClient } from '@/lib/queryClient'
import type { Appointment } from '@/types/firestore'

export function useGoogleCalendar() {
  const uid = useAuthStore(s => s.user?.uid) ?? null
  const { settings, updateSettings } = useSettings()

  const isConnected = GOOGLE_CALENDAR_ENABLED && !!(
    settings?.googleAccessToken &&
    isTokenValid(settings.googleTokenExpiry)
  )

  // Appelé depuis un bouton — ouvre le popup OAuth2 Google, puis envoie ce qui attendait
  async function connect(): Promise<void> {
    const { token, expiry } = await requestGoogleToken()
    updateSettings({
      googleAccessToken: token,
      googleTokenExpiry: expiry,
      googleCalendarConnected: true,
    })
    await sendPending(token)
  }

  // Ce qui échoue reste en attente pour la prochaine reconnexion
  async function sendPending(token: string): Promise<void> {
    const { pending, forget } = useGoogleSyncStore.getState()
    for (const item of pending) {
      try {
        if ('appt' in item) await pushAppointment(token, item.appt)
        else await deleteEvent(token, item.deletedEventId)
        forget(item.id)
      } catch (err) {
        console.error('[GoogleCalendar] envoi en attente échoué:', err)
      }
    }
  }

  // Efface les tokens Google dans Firestore + supprime les événements pilule existants
  async function disconnect(): Promise<void> {
    if (!uid) return

    // Supprimer les événements pilule Google avant de perdre le token
    const existingPillIds = settings?.pillGoogleEventIds
    if (existingPillIds && settings?.googleAccessToken) {
      const token = settings.googleAccessToken
      for (const { eventId } of Object.values(existingPillIds as Record<string, { eventId: string; time: string }>)) {
        deleteEvent(token, eventId).catch(() => {})
      }
    }

    const settingsRef = doc(db, 'users', uid, 'settings', 'main')
    await setDoc(settingsRef, {
      googleAccessToken: deleteField(),
      googleTokenExpiry: deleteField(),
      googleCalendarConnected: false,
      pillGoogleEventIds: deleteField(),
      updatedAt: serverTimestamp(),
    }, { merge: true })
    queryClient.invalidateQueries({ queryKey: ['settings', uid] })
  }

  // Retourne un token valide — si expiré, demande une re-auth (nécessite un clic)
  async function ensureValidToken(): Promise<string | null> {
    if (isTokenValid(settings?.googleTokenExpiry) && settings?.googleAccessToken) {
      return settings.googleAccessToken
    }
    // Token expiré : re-auth silencieuse (Google reconnaît l'utilisateur connecté)
    try {
      const { token, expiry } = await requestGoogleToken()
      updateSettings({
        googleAccessToken: token,
        googleTokenExpiry: expiry,
        googleCalendarConnected: true,
      })
      return token
    } catch {
      return null
    }
  }

  // Crée ou met à jour l'événement Google d'un RDV — retourne le googleEventId
  async function pushAppointment(token: string, appt: Omit<Appointment, 'createdAt'>): Promise<string> {
    if (appt.googleEventId) {
      await updateEvent(token, appt.googleEventId, appt)
      return appt.googleEventId
    }
    const googleEventId = await createEvent(token, appt)
    // Persister le googleEventId dans Firestore (silencieusement)
    await setGoogleEventId(uid!, appt.id, googleEventId)
    queryClient.invalidateQueries({ queryKey: ['appointments', uid] })
    return googleEventId
  }

  // Sync un RDV vers Google Calendar — session expirée : l'alerte propose de se reconnecter
  async function syncAppointment(appt: Omit<Appointment, 'createdAt'>): Promise<string | null> {
    if (!uid || !settings?.googleCalendarConnected) return null
    const token = settings.googleAccessToken
    if (!token || !isTokenValid(settings.googleTokenExpiry)) {
      useGoogleSyncStore.getState().queue({ id: appt.id, appt })
      return null
    }

    // Une version plus ancienne pouvait attendre : elle ne doit plus partir
    useGoogleSyncStore.getState().forget(appt.id)
    try {
      return await pushAppointment(token, appt)
    } catch (err) {
      console.error('[GoogleCalendar] syncAppointment échoué:', err)
      return null
    }
  }

  // Supprime un événement Google Calendar
  async function unsyncAppointment(googleEventId: string): Promise<void> {
    if (!settings?.googleCalendarConnected) return
    const token = settings.googleAccessToken
    if (!token || !isTokenValid(settings.googleTokenExpiry)) {
      useGoogleSyncStore.getState().queue({ id: googleEventId, deletedEventId: googleEventId })
      return
    }
    try {
      await deleteEvent(token, googleEventId)
    } catch (err) {
      console.error('[GoogleCalendar] unsyncAppointment échoué:', err)
    }
  }

  return {
    isConnected,
    connect,
    disconnect,
    ensureValidToken,
    syncAppointment,
    unsyncAppointment,
  }
}
