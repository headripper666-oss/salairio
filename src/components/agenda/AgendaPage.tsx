import { useCallback, useEffect, useMemo, useState } from 'react'
import { format, parseISO, startOfWeek } from 'date-fns'
import { useLocation } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { DayDrawer } from '@/components/day/DayDrawer'
import { AppointmentForm, type AppointmentValues } from '@/components/appointments/AppointmentForm'
import { DeleteAppointmentButton } from '@/components/appointments/DeleteAppointmentButton'
import { ConflictList } from '@/components/agenda/ConflictList'
import { DayPlan } from '@/components/agenda/DayPlan'
import { ActivityForm } from '@/components/agenda/ActivityForm'
import { WeekGrid } from '@/components/agenda/WeekGrid'
import { useAgendaItems, useChores, useConflicts, useSaveChoreBlock, useSaveSportSlot, useSaveSportTime, useSports } from '@/hooks/useAgenda'
import { useAllAppointments, useDeleteAppointment, useSaveAppointment } from '@/hooks/useAppointments'
import { useHolidayOverrides } from '@/hooks/useHolidayOverrides'
import { useSwipe } from '@/hooks/useSwipe'
import { getPublicHolidaySet } from '@/engine/calendar'
import { formatDay, freeSlots, linkOn, sportTitle, type AgendaItem } from '@/engine/agenda'
import { STATUS_STYLES } from '@/utils/colorUtils'
import { parseDateStr, shiftDate, todayStr } from '@/utils/dateUtils'
import type { Appointment } from '@/types/firestore'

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

/** Sport ou ménage en cours de saisie, pour le jour affiché. */
interface Activity { kind: 'sport' | 'menage'; time: string; duration?: number }

const KINDS = { rdv: 'Rendez-vous', sport: 'Sport', menage: 'Ménage' }

export function AgendaPage() {
  const today = todayStr()
  const clock = format(new Date(), 'HH:mm')
  const wide = useIsWide()
  const fromBanner = !!useLocation().state?.conflicts
  const [selected, setSelected] = useState(today)
  const [form, setForm] = useState<(Partial<Appointment> & { date: string }) | null>(null)
  const [activity, setActivity] = useState<Activity | null>(null)
  const [drawerDate, setDrawerDate] = useState<string | null>(null)
  const closeDrawer = useCallback(() => setDrawerDate(null), [])

  const monday = format(startOfWeek(parseISO(selected), { weekStartsOn: 1 }), 'yyyy-MM-dd')
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => shiftDate(monday, i)), [monday])

  const { data: appointments } = useAllAppointments()
  const { data: sports } = useSports()
  const { items: weekItems, days: weekDays, ready, failed, unreadable } = useAgendaItems(week[0], week[6])
  const { open, accepted, ready: conflictsReady, setAccepted } = useConflicts()
  const { data: chores } = useChores()
  const saveSportTime = useSaveSportTime()
  const saveSportSlot = useSaveSportSlot()
  const saveChoreBlock = useSaveChoreBlock()
  const { year, month } = parseDateStr(selected)
  const { overrides } = useHolidayOverrides(year)

  const saveAppt = useSaveAppointment()
  const deleteAppt = useDeleteAppointment()

  const conflicting = new Set(open.flatMap(c => [c.a.id, c.b.id]))

  const dayItems = weekItems.filter(i => i.date === selected)
  const selectedDay = weekDays?.find(d => d.date === selected)

  function select(date: string) {
    setSelected(date)
    setForm(null)
    setActivity(null)
  }
  function edit(appt: Appointment) {
    select(appt.date)
    setForm(appt)
  }
  function openActivity(kind: Activity['kind'], date: string, time = '', duration?: number) {
    setSelected(date)
    setForm(null)
    setActivity({ kind, time, duration })
  }
  // `form` garde ce que le formulaire ne montre pas (lien Google Agenda)
  function handleSave(values: AppointmentValues) {
    saveAppt.mutate({ ...form, ...values, id: form?.id ?? crypto.randomUUID() })
    select(values.date)
  }
  function selectItem(item: AgendaItem) {
    if (item.appt) edit(item.appt)
    else if (item.sport) openActivity('sport', item.date)
    else if (item.chore && item.date >= today) openActivity('menage', item.date, item.chore.time, item.chore.durationMinutes)
    else if (item.chore) select(item.date) // passé : plus rien à bloquer
    else { select(item.date); setDrawerDate(item.date) }
  }

  const swipe = useSwipe(() => select(shiftDate(selected, 1)), () => select(shiftDate(selected, -1)))

  const conflictList = conflictsReady && (
    <ConflictList
      key={String(wide)}
      conflicts={open}
      accepted={accepted}
      defaultOpen={wide || fromBanner}
      onSelect={selectItem}
      onDuration={(appt, durationMinutes) => saveAppt.mutate({ ...appt, durationMinutes })}
      onAccept={setAccepted}
    />
  )

  // Ce que l'on peut ajouter ce jour-là, selon les apps reliées
  const kinds = (['rdv', 'sport', 'menage'] as const).filter(k => k === 'rdv' || (selected >= today && (k === 'sport' ? sports?.link : chores?.link)))
  const kindSwitch = (current: keyof typeof KINDS, time = '') => kinds.length > 1 && (
    <div className="appt-chips kind-switch" role="group" aria-label="Que veux-tu ajouter ?">
      {kinds.map(k => (
        <button key={k} type="button" aria-pressed={k === current} onClick={() => {
          const at = time || form?.time
          select(selected)
          if (k === 'rdv') setForm({ date: selected, time: at })
          else openActivity(k, selected, at)
        }}>{KINDS[k]}</button>
      ))}
    </div>
  )

  function activityForm({ kind, time, duration }: Activity) {
    const close = () => setActivity(null)
    const common = {
      date: selected,
      free: freeSlots(selected, weekItems.filter(i => !i.flexible && !(i.kind === kind && i.date === selected)), { date: today, time: clock }),
      onCancel: close,
    }
    if (kind === 'sport') {
      const session = sports?.list.find(s => s.date === selected)
      const chosen = session && !session.slot
      return (
        <ActivityForm
          {...common}
          id={`sport-${selected}`}
          title={session ? sportTitle(session) : 'Sport'}
          hint={chosen ? 'La séance elle-même se change dans MuscuFlow.'
            : session ? 'Créneau réservé. La séance se choisit dans MuscuFlow.'
            : 'Réserve le créneau ici, puis choisis la séance dans MuscuFlow.'}
          time={session ? session.time : time}
          duration={session?.durationMinutes ?? 45}
          fixedDuration={chosen}
          saveLabel={session ? 'Enregistrer' : 'Réserver'}
          canKeep={!session}
          app={sports?.link ? { name: 'MuscuFlow', href: linkOn(sports.link, selected), vpn: sports.vpn ? linkOn(sports.vpn, selected) : undefined } : undefined}
          other={chosen ? (session.time ? { label: 'Laisser cette séance sans heure', onClick: () => { saveSportTime({ date: selected, time: '' }); close() } } : undefined)
            : session && { label: 'Retirer ce créneau', onClick: () => { saveSportSlot({ date: selected, slot: null }); close() } }}
          onSave={(at, durationMinutes) => {
            if (chosen) saveSportTime({ date: selected, time: at })
            else saveSportSlot({ date: selected, slot: { time: at, durationMinutes } })
            close()
          }}
        />
      )
    }
    const block = chores?.list.find(c => c.date === selected && c.blocked)
    const placed = !block && duration !== undefined
    return (
      <ActivityForm
        {...common}
        id={`menage-${selected}`}
        title="Ménage"
        hint={block ? 'Créneau bloqué : TaskFlow y range ses tâches.'
          : placed ? 'Placé par TaskFlow, qui le déplace tout seul si besoin. Bloque-le pour garder cette heure.'
          : 'TaskFlow rangera ses tâches dans ce créneau, à la place de ses heures habituelles.'}
        time={block?.time ?? time}
        duration={block?.durationMinutes ?? duration ?? 60}
        saveLabel={block ? 'Enregistrer' : 'Bloquer'}
        canKeep={!block}
        app={chores?.link && /Android/.test(navigator.userAgent) ? { name: 'TaskFlow', href: linkOn(chores.link, selected) } : undefined}
        other={block && { label: 'Ne plus bloquer ce créneau', onClick: () => { saveChoreBlock({ date: selected, slot: null }); close() } }}
        onSave={(at, durationMinutes) => { saveChoreBlock({ date: selected, slot: { time: at, durationMinutes } }); close() }}
      />
    )
  }
  const existing = activity && (activity.kind === 'sport' ? sports?.list.some(s => s.date === selected) : activity.duration !== undefined || chores?.list.some(c => c.date === selected && c.blocked))

  const dayPanel = activity ? (
    <div className="card agenda-form" key={`${activity.kind}-${selected}`} ref={showForm}>
      {!existing && kindSwitch(activity.kind, activity.time)}
      {activityForm(activity)}
    </div>
  ) : form ? (
    <div className="card agenda-form" key={form.id ?? 'nouveau'} ref={showForm}>
      <div className="agenda-form-head">
        <h2 className="appt-form-title">{form.id ? 'Modifier le rendez-vous' : 'Nouveau rendez-vous'}</h2>
        {form.id && <DeleteAppointmentButton title={form.title ?? ''} onDelete={() => { deleteAppt.mutate(form.id!); setForm(null) }} />}
      </div>
      {!form.id && kindSwitch('rdv')}
      <AppointmentForm initial={form} onSave={handleSave} onCancel={() => setForm(null)} autoFocus={!form.id} />
    </div>
  ) : (
    <section aria-label={formatDay(selected)} onTouchStart={swipe.onTouchStart} onTouchEnd={swipe.onTouchEnd}>
      <div className="agenda-day-head">
        <h2>{formatDay(selected)}</h2>
        <button type="button" className="btn-ghost" onClick={() => setForm({ date: selected })}><Plus size={16} /> {kinds.length > 1 ? 'Ajouter' : 'Rendez-vous'}</button>
      </div>
      {/* Tant que tout n'est pas lu, ne rien annoncer de libre */}
      {!ready ? (
        <p className="agenda-quiet" role="status">{failed ? 'Agenda illisible pour le moment. Vérifie la connexion, puis rouvre cette page.' : 'Chargement…'}</p>
      ) : <DayPlan
        date={selected}
        day={selectedDay}
        items={dayItems}
        free={selected < today ? [] : freeSlots(selected, weekItems, { date: today, time: clock })}
        untimed={(appointments ?? []).filter(a => a.date === selected && !a.time)}
        untimedSport={sports?.list.find(s => s.date === selected && !s.time)}
        conflicting={conflicting}
        onSelect={selectItem}
        onEdit={edit}
        onSport={s => openActivity('sport', s.date)}
        onAdd={time => setForm({ date: selected, time })}
        onOpenDay={() => setDrawerDate(selected)}
      />}
      {unreadable.length > 0 && <p className="agenda-quiet">Illisible pour le moment : {unreadable.join(' et ')}.</p>}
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
              {items.some(i => i.kind === 'menage') && <i style={{ background: 'var(--ink-3)' }} />}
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
      <button type="button" className="btn-icon" aria-label="Semaine précédente" onClick={() => select(shiftDate(selected, -7))}><ChevronLeft size={18} /></button>
      <button type="button" className="btn-icon" aria-label="Semaine suivante" onClick={() => select(shiftDate(selected, 7))}><ChevronRight size={18} /></button>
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
          {/* Une saisie passe devant la liste des conflits, sinon elle s'ouvre hors de l'écran */}
          <div className="agenda-side">{activity || form ? <>{dayPanel}{conflictList}</> : <>{conflictList}{dayPanel}</>}</div>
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
