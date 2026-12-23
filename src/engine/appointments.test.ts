import { describe, it, expect } from 'vitest'
import { busyRange, endTime, durationBetween, formatDuration, toGoogleRange, computeApptReminders } from './appointments'

describe('busyRange', () => {
  it('durée inconnue : 45 min avant, 1 h 45 après le début', () => {
    expect(busyRange('14:00')).toEqual({ start: '13:15', end: '15:45' })
  })
  it('durée connue : 45 min avant le début et après la fin', () => {
    expect(busyRange('14:00', 30)).toEqual({ start: '13:15', end: '15:15' })
    expect(busyRange('14:00', 180)).toEqual({ start: '13:15', end: '17:45' })
  })
  it('1 h donne exactement la règle par défaut', () => {
    expect(busyRange('09:30', 60)).toEqual(busyRange('09:30'))
  })
  it('le trajet indiqué remplace les 45 min, avant et après', () => {
    expect(busyRange('14:00', 30, 20)).toEqual({ start: '13:40', end: '14:50' })
    expect(busyRange('14:00', undefined, 90)).toEqual({ start: '12:30', end: '16:30' })
  })
  it('aucun trajet : seulement le rendez-vous', () => {
    expect(busyRange('14:00', 30, 0)).toEqual({ start: '14:00', end: '14:30' })
  })
  it('sans heure, rien n’est bloqué', () => {
    expect(busyRange('')).toBeNull()
    expect(busyRange('abc', 60)).toBeNull()
  })
  it('passe minuit sans heure impossible', () => {
    expect(busyRange('00:15', 30)).toEqual({ start: '23:30', end: '01:30' })
  })
})

describe('heure de fin', () => {
  it('va et vient avec la durée', () => {
    expect(endTime('14:00', 200)).toBe('17:20')
    expect(durationBetween('14:00', '17:20')).toBe(200)
  })
  it('une fin avant le début est le lendemain', () => {
    expect(durationBetween('23:00', '01:00')).toBe(120)
  })
  it('refuse une fin égale au début ou illisible', () => {
    expect(durationBetween('14:00', '14:00')).toBeUndefined()
    expect(durationBetween('14:00', '')).toBeUndefined()
  })
})

it('formatDuration', () => {
  expect([15, 45, 60, 90, 120, 200].map(formatDuration)).toEqual(['15 min', '45 min', '1 h', '1 h 30', '2 h', '3 h 20'])
})

describe('toGoogleRange', () => {
  it('utilise la durée, 1 h sinon', () => {
    expect(toGoogleRange('2026-12-23', '14:00', 90)).toEqual({ start: '2026-12-23T14:00:00', end: '2026-12-23T15:30:00' })
    expect(toGoogleRange('2026-12-23', '14:00')).toEqual({ start: '2026-12-23T14:00:00', end: '2026-12-23T15:00:00' })
  })
  it('finit le lendemain après minuit', () => {
    expect(toGoogleRange('2026-12-31', '23:30')).toEqual({ start: '2026-12-31T23:30:00', end: '2027-01-01T00:30:00' })
  })
})

describe('computeApptReminders', () => {
  const now = new Date(2026, 11, 23, 12, 0).getTime()
  const appt = { id: 'a', date: '2026-12-25', title: 'Dentiste', time: '14:00' }

  it('garde les rendez-vous de tous les mois à venir', () => {
    const r = computeApptReminders([appt, { ...appt, id: 'b', date: '2027-02-03' }], [60], now)
    expect(r.map(x => x.id)).toEqual(['appt-a-60', 'appt-b-60'])
    expect(r[0].at).toEqual(new Date(2026, 11, 25, 13, 0))
  })
  it('ajoute le rappel propre au rendez-vous, sans doublon', () => {
    expect(computeApptReminders([{ ...appt, reminderMinutes: 15 }], [60], now).map(x => x.id)).toEqual(['appt-a-60', 'appt-a-15'])
    expect(computeApptReminders([{ ...appt, reminderMinutes: 60 }], [60], now)).toHaveLength(1)
    expect(computeApptReminders([{ ...appt, reminderMinutes: 0 }], [], now)).toHaveLength(0)
  })
  it('ignore le passé et les rendez-vous sans heure', () => {
    expect(computeApptReminders([{ ...appt, date: '2026-12-20' }, { ...appt, time: '' }], [60], now)).toEqual([])
  })
})
