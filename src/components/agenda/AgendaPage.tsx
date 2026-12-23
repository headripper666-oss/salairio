import { useCallback, useEffect, useMemo, useState } from 'react'
import { addDays, format, parseISO, startOfWeek } from 'date-fns'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { DayDrawer } from '@/components/day/DayDrawer'
import { AppointmentForm, type AppointmentValues } from '@/components/appointments/AppointmentForm'
import { DeleteAppointmentButton } from '@/components/appointments/DeleteAppointmentButton'
import { ConflictList } from '@/components/agenda/ConflictList'
import { DayPlan } from '@/components/agenda/DayPlan'
import { SportForm } from '@/components/agenda/SportForm'
import { WeekGrid } from '@/components/agenda/WeekGrid'
import { useAcceptedConflicts, useCalendarRange, useSaveSportTime, useSports } from '@/hooks/useAgenda'
import { useAllAppointments, useDeleteAppointment, useSaveAppointment } from '@/hooks/useAppointments'
import { useHolidayOverrides } from '@/hooks/useHolidayOverrides'
import { useSettings } from '@/hooks/useSettings'
import { useSwipe } from '@/hooks/useSwipe'
import { DEFAULT_SETTINGS } from '@/engine/constants'
import { getPublicHolidaySet } from '@/engine/calendar'
import { buildItems, dayStart, findConflicts, formatDay, freeSlots, type AgendaItem } from '@/engine/agenda'
import { STATUS_STYLES } from '@/utils/colorUtils'
import { parseDateStr, todayStr } from '@/utils/dateUtils'
import type { Appointment, SportSession } from '@/types/firestore'

/** Jusqu'où l'on cherche des conflits. */
const HORIZON = 60

const plus = (date: string, n: number) => format(addDays(parseISO(date), n), 'yyyy-MM-dd')

function useIsWide() {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const update = () => setWide(mq.matches)
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  return wide
}

// Sur téléphone, le formulaire s'ouvre sous la liste des conflits : l'amener à l'écran
const showForm = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' })

export function AgendaPage() {
  const today = todayStr()
  const clock = format(new Date(), 'HH:mm')
  const wide = useIsWide()
  const [selected, setSelected] = useState(today)
  const [form, setForm] = useState<(Partial<Appointment> & { date: string }) | null>(null)
  const [sport, setSport] = useState<SportSession | null>(null)
  const [drawerDate, setDrawerDate] = useState<string | null>(null)
  const closeDrawer = useCallback(() => setDrawerDate(null), [])

  const monday = format(startOfWeek(parseISO(selected), { weekStartsOn: 1 }), 'yyyy-MM-dd')
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => plus(monday, i)), [monday])

  const { settings, isError: settingsFailed } = useSettings()
  const shifts = settings?.shifts ?? DEFAULT_SETTINGS.shifts
  const { data: appointments, isSuccess: apptsReady, isError: apptsFailed } = useAllAppointments()
  const { data: weekDays, isError: weekFailed } = useCalendarRange(week[0], week[6])
  const { data: nextDays, isSuccess: daysReady } = useCalendarRange(today, plus(today, HORIZON))
  const { data: sports, isError: sportsFailed } = useSports()
  const saveSportTime = useSaveSportTime()
  const { year, month } = parseDateStr(selected)
  const { overrides } = useHolidayOverrides(year)

  const saveAppt = useSaveAppointment()
  const deleteAppt = useDeleteAppointment()
  const { accepted, setAccepted } = useAcceptedConflicts()

  const weekItems = useMemo(
    () => buildItems(weekDays ?? [], (appointments ?? []).filter(a => a.date >= week[0] && a.date <= week[6]), shifts, (sports ?? []).filter(s => s.date >= week[0] && s.date <= week[6])),
    [weekDays, appointments, week, shifts, sports],
  )
  const conflicts = useMemo(() => {
    const until = plus(today, HORIZON)
    const now = dayStart(today) + Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))
    return findConflicts(buildItems(nextDays ?? [], (appointments ?? []).filter(a => a.date >= today && a.date <= until), shifts, (sports ?? []).filter(s => s.date >= today && s.date <= until)))
      .filter(c => Math.max(c.a.end, c.b.end) > now)
  }, [nextDays, appointments, shifts, sports, today, clock])
  const open = conflicts.filter(c => !accepted.includes(c.key))
  const conflicting = new Set(open.flatMap(c => [c.a.id, c.b.id]))

  // Tant que tout n'est pas lu, ne rien annoncer de libre
  const ready = apptsReady && !!weekDays && !!settings && (!!sports || sportsFailed)
  const failed = apptsFailed || weekFailed || settingsFailed

  const dayItems = weekItems.filter(i => i.date === selected)
  const selectedDay = weekDays?.find(d => d.date === selected)

  function select(date: string) {
    setSelected(date)
    setForm(null)
    setSport(null)
  }
  function edit(appt: Appointment) {
    select(appt.date)
    setForm(appt)
  }
  function editSport(s: SportSession) {
    select(s.date)
    setSport(s)
  }
  // `form` garde ce que le formulaire ne montre pas (lien Google Agenda)
  function handleSave(values: AppointmentValues) {
    saveAppt.mutate({ ...form, ...values, id: form?.id ?? crypto.randomUUID() })
    select(values.date)
  }
  function selectItem(item: AgendaItem) {
    if (item.appt) edit(item.appt)
    else if (item.sport) editSport(item.sport)
    else { select(item.date); setDrawerDate(item.date) }
  }

  const swipe = useSwipe(() => select(plus(selected, 1)), () => select(plus(selected, -1)))

  const conflictList = ready && daysReady && (
    <ConflictList
      key={String(wide)}
      conflicts={open}
      accepted={conflicts.filter(c => accepted.includes(c.key))}
      defaultOpen={wide}
      onSelect={selectItem}
      onDuration={(appt, durationMinutes) => saveAppt.mutate({ ...appt, durationMinutes })}
      onAccept={setAccepted}
    />
  )

  const dayPanel = sport ? (
    <div className="card agenda-form" key={sport.date} ref={showForm}>
      <SportForm
        session={sport}
        free={freeSlots(sport.date, weekItems.filter(i => i.sport?.date !== sport.date), { date: today, time: clock })}
        onSave={time => { saveSportTime({ date: sport.date, time }); setSport(null) }}
        onCancel={() => setSport(null)}
      />
    </div>
  ) : form ? (
    <div className="card agenda-form" key={form.id ?? 'nouveau'} ref={showForm}>
      <div className="agenda-form-head">
        <h2 className="appt-form-title">{form.id ? 'Modifier le rendez-vous' : 'Nouveau rendez-vous'}</h2>
        {form.id && <DeleteAppointmentButton title={form.title ?? ''} onDelete={() => { deleteAppt.mutate(form.id!); setForm(null) }} />}
      </div>
      <AppointmentForm initial={form} onSave={handleSave} onCancel={() => setForm(null)} autoFocus={!form.id} />
    </div>
  ) : (
    <section aria-label={formatDay(selected)} onTouchStart={swipe.onTouchStart} onTouchEnd={swipe.onTouchEnd}>
      <div className="agenda-day-head">
        <h2>{formatDay(selected)}</h2>
        <button type="button" className="btn-ghost" onClick={() => setForm({ date: selected })}><Plus size={16} /> Rendez-vous</button>
      </div>
      {!ready ? (
        <p className="agenda-quiet" role="status">{failed ? 'Agenda illisible pour le moment. Vérifie la connexion, puis rouvre cette page.' : 'Chargement…'}</p>
      ) : <DayPlan
        date={selected}
        day={selectedDay}
        items={dayItems}
        free={selected < today ? [] : freeSlots(selected, weekItems, { date: today, time: clock })}
        untimed={(appointments ?? []).filter(a => a.date === selected && !a.time)}
        untimedSport={(sports ?? []).find(s => s.date === selected && !s.time)}
        conflicting={conflicting}
        onSelect={selectItem}
        onEdit={edit}
        onSport={editSport}
        onAdd={time => setForm({ date: selected, time })}
        onOpenDay={() => setDrawerDate(selected)}
      />}
      {sportsFailed && <p className="agenda-quiet">Séances de sport illisibles pour le moment.</p>}
    </section>
  )

  const weekStrip = (
    <div className="week-strip">
      {week.map(date => {
        const items = weekItems.filter(i => i.date === date)
        const work = items.find(i => i.kind === 'travail')
        return (
          <button key={date} type="button" className={date === today ? 'week-day week-day--today' : 'week-day'} aria-pressed={date === selected} aria-label={formatDay(date)} onClick={() => select(date)}>
            <span>{'DLMMJVS'[parseISO(date).getDay()]}</span>
            <strong>{Number(date.slice(8))}</strong>
            <span className="week-dots" aria-hidden="true">
              {work?.status && <i style={{ background: STATUS_STYLES[work.status].dot }} />}
              {items.some(i => i.kind === 'rdv') && <i style={{ background: 'var(--amber)' }} />}
              {items.some(i => i.kind === 'sport') && <i style={{ background: 'var(--moss)' }} />}
              {items.some(i => conflicting.has(i.id)) && <i style={{ background: 'var(--rose)' }} />}
            </span>
          </button>
        )
      })}
    </div>
  )

  const weekNav = (
    <div className="agenda-nav">
      {selected !== today && <button type="button" className="btn-ghost" onClick={() => select(today)}>Aujourd'hui</button>}
      <button type="button" className="btn-icon" aria-label="Semaine précédente" onClick={() => select(plus(selected, -7))}><ChevronLeft size={18} /></button>
      <button type="button" className="btn-icon" aria-label="Semaine suivante" onClick={() => select(plus(selected, 7))}><ChevronRight size={18} /></button>
    </div>
  )

  return (
    <div className="agenda">
      <PageHeader title="Agenda" action={weekNav} />
      {wide ? (
        <div className="agenda-wide">
          <div className="card agenda-week">
            {weekStrip}
            <WeekGrid week={week} items={weekItems} conflicting={conflicting} selected={selected} onSelect={selectItem} />
          </div>
          <div className="agenda-side">{conflictList}{dayPanel}</div>
        </div>
      ) : (
        <div className="agenda-narrow">{weekStrip}{conflictList}{dayPanel}</div>
      )}

      <DayDrawer
        key={drawerDate}
        date={drawerDate}
        year={year}
        month={month}
        existingDay={selectedDay}
        isFerie={getPublicHolidaySet(year, overrides).has(selected)}
        onClose={closeDrawer}
      />
    </div>
  )
}
