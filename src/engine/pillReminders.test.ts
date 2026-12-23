import { it, expect } from 'vitest'
import { computePillReminders } from './pillReminders'

const times = { matin: '05:00', apres_midi: '13:00', offDay: '09:00' }
const now = new Date(2026, 11, 23, 12, 0)

it('couvre jusqu’à la fin du mois prochain, sans les heures passées', () => {
  const r = computePillReminders(new Map(), times, now)
  expect(r[0]).toEqual({ date: '2026-12-24', time: '09:00', at: new Date(2026, 11, 24, 9, 0) })
  expect(r.at(-1)!.date).toBe('2027-01-31')
  expect(r).toHaveLength(8 + 31)
})

it('suit le poste du jour, l’heure de repos sinon', () => {
  const r = computePillReminders(new Map([
    ['2026-12-23', { status: 'apres_midi' as const, shiftKey: 'apres_midi' }],
    ['2026-12-24', { status: 'matin' as const, shiftKey: 'matin' }],
    ['2026-12-25', { status: 'recuperation' as const, shiftKey: 'matin' }],
  ]), times, now)
  expect(r.slice(0, 3).map(x => `${x.date} ${x.time}`)).toEqual(['2026-12-23 13:00', '2026-12-24 05:00', '2026-12-25 09:00'])
})
