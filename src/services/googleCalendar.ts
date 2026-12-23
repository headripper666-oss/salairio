// Service Google Calendar API v3 — SPA sans backend
// Utilise Google Identity Services (GIS) Token Client pour OAuth2 implicite.
// Access token valide 60 min, pas de refresh token côté SPA (limitation Google).

import type { Appointment } from '@/types/firestore'

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string
const SCOPE = 'https://www.googleapis.com/auth/calendar.events'
const API_BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'

// Désactivé en local pour éviter de polluer le vrai Google Agenda pendant les tests
export const GOOGLE_CALENDAR_ENABLED = (import.meta.env.VITE_GOOGLE_CALENDAR_ENABLED ?? 'true').trim() !== 'false'

declare global {
  interface Window {
    google: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string
            scope: string
            callback: (response: { access_token?: string; error?: string }) => void
          }) => { requestAccessToken: () => void }
        }
      }
    }
  }
}

let gisLoaded = false

export async function loadGISScript(): Promise<void> {
  if (gisLoaded || typeof window.google?.accounts?.oauth2 !== 'undefined') {
    gisLoaded = true
    return
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.onload = () => { gisLoaded = true; resolve() }
    script.onerror = () => reject(new Error('Échec chargement Google Identity Services'))
    document.head.appendChild(script)
  })
}

// Doit être appelé depuis un event handler direct (clic utilisateur) pour éviter le blocage popup.
export async function requestGoogleToken(): Promise<{ token: string; expiry: number }> {
  await loadGISScript()

  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error ?? 'Token Google non obtenu'))
          return
        }
        resolve({
          token: response.access_token,
          expiry: Date.now() + 55 * 60 * 1000, // 55 min (marge de 5 min)
        })
      },
    })
    client.requestAccessToken()
  })
}

export function isTokenValid(expiry: number | undefined): boolean {
  return !!expiry && expiry > Date.now()
}

interface GoogleCalendarEvent {
  summary: string
  description?: string
  start: { dateTime: string; timeZone: string }
  end: { dateTime: string; timeZone: string }
  reminders: {
    useDefault: boolean
    overrides: { method: string; minutes: number }[]
  }
}

function buildEvent(appt: Omit<Appointment, 'createdAt'>): GoogleCalendarEvent {
  const startTime = appt.time || '09:00'
  const startISO = `${appt.date}T${startTime}:00`
  // Durée 1h par défaut — on incrémente les minutes directement sans passer par UTC
  const [h, m] = startTime.split(':').map(Number)
  const totalMinutes = h * 60 + m + 60
  const endH = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0')
  const endM = String(totalMinutes % 60).padStart(2, '0')
  const endISO = `${appt.date}T${endH}:${endM}:00`

  return {
    summary: appt.title,
    ...(appt.note ? { description: appt.note } : {}),
    start: { dateTime: startISO, timeZone: 'Europe/Paris' },
    end: { dateTime: endISO, timeZone: 'Europe/Paris' },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 1440 }, // 24h avant
        { method: 'popup', minutes: 60 },   // 1h avant
      ],
    },
  }
}

export async function createEvent(
  token: string,
  appt: Omit<Appointment, 'createdAt'>,
): Promise<string> {
  const res = await fetch(API_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildEvent(appt)),
  })
  if (!res.ok) throw new Error(`Google Calendar createEvent: ${res.status}`)
  const data = await res.json() as { id: string }
  return data.id
}

export async function updateEvent(
  token: string,
  googleEventId: string,
  appt: Omit<Appointment, 'createdAt'>,
): Promise<void> {
  const res = await fetch(`${API_BASE}/${encodeURIComponent(googleEventId)}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildEvent(appt)),
  })
  if (!res.ok) throw new Error(`Google Calendar updateEvent: ${res.status}`)
}

export async function deleteEvent(
  token: string,
  googleEventId: string,
): Promise<void> {
  const res = await fetch(`${API_BASE}/${encodeURIComponent(googleEventId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  // 404/410 = déjà supprimé, pas une erreur
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Google Calendar deleteEvent: ${res.status}`)
}

// Crée un rappel pilule — événement transparent de 0 min, invisible dans la vue agenda
export async function createPillReminder(
  token: string,
  date: string,   // "2026-05-11"
  time: string,   // "20:00"
): Promise<string> {
  const dateTimeISO = `${date}T${time}:00`
  // Durée 1 min pour que Google déclenche bien la notif (durée 0 = notif ignorée)
  const [h, m] = time.split(':').map(Number)
  const endTotalMin = h * 60 + m + 1
  const endISO = `${date}T${String(Math.floor(endTotalMin / 60) % 24).padStart(2, '0')}:${String(endTotalMin % 60).padStart(2, '0')}:00`
  const event = {
    summary: '💊',
    start: { dateTime: dateTimeISO, timeZone: 'Europe/Paris' },
    end: { dateTime: endISO, timeZone: 'Europe/Paris' },
    transparency: 'transparent',
    visibility: 'private',
    reminders: {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: 0 }],
    },
  }
  const res = await fetch(API_BASE, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
  })
  if (!res.ok) throw new Error(`Google Calendar createPillReminder: ${res.status}`)
  const data = await res.json() as { id: string }
  return data.id
}
