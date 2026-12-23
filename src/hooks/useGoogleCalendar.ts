// Hook d'intégration Google Calendar.
// Stocke l'access_token dans Firestore (même pattern que gotifyToken).
// requestGoogleToken() doit toujours être appelé depuis un clic utilisateur direct.

import { deleteField, doc, setDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { useAuthStore } from '@/store/authStore'
import { useSettings } from '@/hooks/useSettings'
import {
  requestGoogleToken,
  isTokenValid,
  createEvent,
  updateEvent,
  deleteEvent,
  GOOGLE_CALENDAR_ENABLED,
} from '@/services/googleCalendar'
import { setAppointment } from '@/services/firestore/appointments'
import { queryClient } from '@/lib/queryClient'
import type { Appointment } from '@/types/firestore'

export function useGoogleCalendar() {
  const uid = useAuthStore(s => s.user?.uid) ?? null
  const { settings, updateSettings } = useSettings()

  const isConnected = GOOGLE_CALENDAR_ENABLED && !!(
    settings?.googleAccessToken &&
    isTokenValid(settings.googleTokenExpiry)
  )

  // Appelé depuis un bouton — ouvre le popup OAuth2 Google
  async function connect(): Promise<void> {
    const { token, expiry } = await requestGoogleToken()
    updateSettings({
      googleAccessToken: token,
      googleTokenExpiry: expiry,
      googleCalendarConnected: true,
    })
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

  // Sync un RDV vers Google Calendar — retourne le googleEventId
  async function syncAppointment(appt: Omit<Appointment, 'createdAt'>): Promise<string | null> {
    console.log('[GoogleCalendar] syncAppointment appelé', { uid, connected: settings?.googleCalendarConnected, token: !!settings?.googleAccessToken, expiry: settings?.googleTokenExpiry })
    if (!uid || !settings?.googleCalendarConnected) return null
    const token = await ensureValidToken()
    if (!token) return null

    try {
      if (appt.googleEventId) {
        await updateEvent(token, appt.googleEventId, appt)
        return appt.googleEventId
      } else {
        const googleEventId = await createEvent(token, appt)
        // Persister le googleEventId dans Firestore (silencieusement)
        await setAppointment(uid, { ...appt, googleEventId })
        queryClient.invalidateQueries({ queryKey: ['appointments', uid] })
        return googleEventId
      }
    } catch (err) {
      console.error('[GoogleCalendar] syncAppointment échoué:', err)
      return null
    }
  }

  // Supprime un événement Google Calendar
  async function unsyncAppointment(googleEventId: string): Promise<void> {
    if (!settings?.googleCalendarConnected) return
    const token = await ensureValidToken()
    if (!token) return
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
