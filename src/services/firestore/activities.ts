import { FieldPath, deleteField, doc, getDoc, updateDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { readChores, readLink, readSports } from '@/engine/agenda'
import type { Chore, SportSession } from '@/types/firestore'

// Un document par app reliée, qu'elle crée elle-même ; absent = pas reliée.
const ref = (uid: string, app: 'muscuflow' | 'taskflow') => doc(db, 'users', uid, 'integrations', app)

/** `link` : adresse pour ouvrir l'app ; null = pas reliée, on ne peut rien y ajouter. `vpn` : son adresse par WireGuard. */
export interface Activities<T> { list: T[]; link: string | null; vpn?: string | null }

export async function getSports(uid: string): Promise<Activities<SportSession>> {
  const data = (await getDoc(ref(uid, 'muscuflow'))).data()
  return { list: readSports(data?.sessions), link: readLink(data?.url), vpn: readLink(data?.urlVpn) }
}

export async function getChores(uid: string): Promise<Activities<Chore>> {
  const data = (await getDoc(ref(uid, 'taskflow'))).data()
  return { list: readChores(data?.days, data?.menage), link: readLink(data?.lien) }
}

// Séance de MuscuFlow : seule l'heure s'écrit ici, le reste lui appartient.
export async function setSportTime(uid: string, date: string, time: string): Promise<void> {
  await updateDoc(ref(uid, 'muscuflow'), new FieldPath('sessions', date, 'time'), time)
}

/** Réserve un créneau de sport, ou le retire (null). */
export async function setSportSlot(uid: string, date: string, slot: { time: string; durationMinutes: number } | null): Promise<void> {
  await updateDoc(ref(uid, 'muscuflow'), new FieldPath('sessions', date), slot ? { title: '', ...slot, slot: true } : deleteField())
}

/** Bloque un créneau de ménage, ou le libère (null). */
export async function setChoreBlock(uid: string, date: string, block: { time: string; durationMinutes: number } | null): Promise<void> {
  await updateDoc(ref(uid, 'taskflow'), new FieldPath('menage', date), block ?? deleteField())
}
