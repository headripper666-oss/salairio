import { describe, it, expect } from 'vitest'
import { computeMonthlySalary } from './salary'
import { makeDefaultSettings } from './constants'
import type { CalendarDay, HourlyRatePeriod } from '@/types/firestore'

const settings = { ...makeDefaultSettings(), hourlyRateGross: 10 }

function matin(date: string, overtimeMinutes = 0): CalendarDay {
  return {
    date, status: 'matin', overtimeMinutes, extraHoursMinutes: 420, breakMinutes: 20,
    isFerie: false, note: '', updatedAt: {} as CalendarDay['updatedAt'],
  }
}

function periode(label: string, rate: number, startDate: string, endDate: string | null): HourlyRatePeriod {
  return {
    id: label, label, rateEurosPerHour: rate, startDate, endDate,
    note: '', createdAt: {} as HourlyRatePeriod['createdAt'],
  }
}

function calcule(hourlyRatePeriods: HourlyRatePeriod[], calendarDays: CalendarDay[]) {
  return computeMonthlySalary({
    settings, fixedExtras: [], oneOffBonuses: [], counterMovements: [],
    pasRate: 0, monthKey: '2026-11', hourlyRatePeriods, calendarDays,
  })
}

// Novembre 2026 : 20 matins de 454 min, 10 avant le 16 et 10 à partir du 16
const vingtMatins = [2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 16, 17, 18, 19, 20, 23, 24, 25, 26, 27]
  .map(j => matin(`2026-11-${String(j).padStart(2, '0')}`))

const posteA = periode('Poste A', 10, '2026-01-01', '2026-11-15')
const posteB = periode('Poste B', 20, '2026-11-16', null)

describe('computeMonthlySalary — deux taux horaires dans le même mois', () => {
  it.each([
    ['ordre chronologique', [posteA, posteB]],
    ['ordre inverse', [posteB, posteA]],
  ])('paie chaque jour au taux du jour (%s)', (_nom, periodes) => {
    const r = calcule(periodes, vingtMatins)
    expect(r.grossBase).toBeCloseTo(2270)

    const montant = (label: string) => r.grossBasePeriods.find(p => p.label === label)?.amount
    expect(montant('Poste A')).toBeCloseTo(756.67)
    expect(montant('Poste B')).toBeCloseTo(1513.33)
  })

  it('applique le nouveau taux dès son premier jour', () => {
    const r = calcule([posteA, posteB], [matin('2026-11-15'), matin('2026-11-16')])
    expect(r.grossBase).toBeCloseTo((454 / 60) * 10 + (454 / 60) * 20)
  })

  it('si deux périodes se chevauchent, ne paie le jour qu’une fois, au taux le plus récent', () => {
    const sansFin = periode('Poste A', 10, '2026-01-01', null)
    expect(calcule([sansFin, posteB], vingtMatins).grossBase).toBeCloseTo(2270)
  })

  it('ne paie pas un jour situé hors de toute période', () => {
    const r = calcule([posteB], [matin('2026-11-10'), matin('2026-11-16')])
    expect(r.grossBase).toBeCloseTo((454 / 60) * 20)
  })

  it('ne compte pas les heures supp. dans le salaire de base', () => {
    const r = calcule([posteA, posteB], [matin('2026-11-02', 60), matin('2026-11-16', 60)])
    expect(r.grossBase).toBeCloseTo((454 / 60) * 30)
  })
})

describe('computeMonthlySalary — cas inchangés', () => {
  it('mois partiel avec une seule période : heures réelles × taux', () => {
    const r = calcule([posteB], vingtMatins.slice(10))
    expect(r.grossBase).toBeCloseTo(1513.33)
    expect(r.grossBasePeriods[0].amount).toBeCloseTo(1513.33)
  })

  it('une période couvrant tout le mois : 151,67 h × taux', () => {
    const r = calcule([periode('Poste', 20, '2026-01-01', null)], vingtMatins)
    expect(r.grossBase).toBeCloseTo(151.67 * 20)
  })

  it('calendrier vide : prorata des jours calendaires', () => {
    const r = calcule([posteA, posteB], [])
    expect(r.grossBase).toBeCloseTo(151.67 * 15)
  })
})

describe('computeMonthlySalary — heures de chaque période (reçu)', () => {
  const heures = (jours: CalendarDay[]) =>
    calcule([posteA, posteB], jours).grossBasePeriods.map(p => p.hours)

  it('calendrier rempli : heures travaillées pendant la période', () => {
    const [a, b] = heures(vingtMatins.slice(0, 15))
    expect(a).toBeCloseTo((10 * 454) / 60)
    expect(b).toBeCloseTo((5 * 454) / 60)
  })

  it('calendrier vide : prorata des 151,67 h', () => {
    const [a, b] = heures([])
    expect(a).toBeCloseTo(151.67 / 2)
    expect(b).toBeCloseTo(151.67 / 2)
  })
})
