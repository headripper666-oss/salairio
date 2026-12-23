import { useState } from 'react'
import { SlotCheck } from '@/components/agenda/SlotCheck'
import { useSettings } from '@/hooks/useSettings'
import { DEFAULT_TRAVEL, busyRange, durationBetween, endTime, formatDuration } from '@/engine/appointments'
import type { Appointment } from '@/types/firestore'

const DURATIONS = [30, 45, 60, 90, 120]
const TRAVELS = [0, 15, 30, 45, 60]
const LONG_TRAVEL = 90
/** Point de départ de « Autre », à ajuster par l'heure de fin. */
const LONG_DURATION = 180

const REMINDERS = [
  { label: '15 min avant', value: 15 },
  { label: '30 min avant', value: 30 },
  { label: '1 heure avant', value: 60 },
  { label: '2 heures avant', value: 120 },
  { label: '1 jour avant', value: 1440 },
  { label: '2 jours avant', value: 2880 },
]

export type AppointmentValues = Pick<Appointment, 'date' | 'title' | 'time' | 'note' | 'reminderMinutes' | 'durationMinutes' | 'travelMinutes'>

interface AppointmentFormProps {
  /** Rendez-vous à modifier, ou seulement une date pour un nouveau. */
  initial: Partial<Appointment> & { date: string }
  onSave: (values: AppointmentValues) => void
  onCancel?: () => void
  autoFocus?: boolean
}

export function AppointmentForm({ initial, onSave, onCancel, autoFocus }: AppointmentFormProps) {
  const { settings } = useSettings()
  const [title, setTitle] = useState(initial.title ?? '')
  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time ?? '')
  const [duration, setDuration] = useState(initial.durationMinutes)
  const [custom, setCustom] = useState(initial.durationMinutes !== undefined && !DURATIONS.includes(initial.durationMinutes))
  const [travel, setTravel] = useState(initial.travelMinutes)
  const [customTravel, setCustomTravel] = useState(initial.travelMinutes !== undefined && !TRAVELS.includes(initial.travelMinutes))
  const [reminder, setReminder] = useState(initial.reminderMinutes ?? 0)
  const [note, setNote] = useState(initial.note ?? '')

  const busy = busyRange(time, duration, travel)
  const hasGeneralReminders = (settings?.apptReminderRules ?? []).length > 0
  const canSave = title.trim() !== '' && date !== ''

  function pickDuration(minutes: number | undefined, isCustom = false) {
    setDuration(minutes)
    setCustom(isCustom)
  }

  function pickTravel(minutes: number | undefined, isCustom = false) {
    setTravel(minutes)
    setCustomTravel(isCustom)
  }

  return (
    <form
      className="appt-form"
      onSubmit={e => {
        e.preventDefault()
        if (!canSave) return
        onSave({ title: title.trim(), date, time, durationMinutes: duration, travelMinutes: travel, reminderMinutes: reminder, note: note.trim() })
      }}
    >
      <label className="appt-field">
        <span className="settings-label">Titre</span>
        <input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="Dentiste, banque…" autoFocus={autoFocus} />
      </label>

      <div className="appt-row">
        <label className="appt-field">
          <span className="settings-label">Date</span>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        </label>
        <label className="appt-field">
          <span className="settings-label">Heure</span>
          <input type="time" value={time} onChange={e => setTime(e.target.value)} />
        </label>
      </div>
      {date && time && <SlotCheck id={initial.id && `rdv-${initial.id}`} date={date} time={time} duration={duration} travel={travel ?? DEFAULT_TRAVEL} onPick={setTime} />}

      <div className="appt-field" role="group" aria-label="Durée prévue">
        <span className="settings-label">Durée prévue</span>
        <div className="appt-chips">
          <button type="button" aria-pressed={duration === undefined} onClick={() => pickDuration(undefined)}>Je ne sais pas</button>
          {DURATIONS.map(d => (
            <button key={d} type="button" aria-pressed={!custom && duration === d} onClick={() => pickDuration(d)}>{formatDuration(d)}</button>
          ))}
          <button type="button" aria-pressed={custom} disabled={!busy} onClick={() => pickDuration(duration ?? LONG_DURATION, true)}>Autre</button>
        </div>
        {custom && duration !== undefined && busy && (
          <label className="appt-end">
            Fin prévue à
            <input
              type="time"
              value={endTime(time, duration)}
              onChange={e => {
                const d = durationBetween(time, e.target.value)
                if (d !== undefined) setDuration(d)
              }}
            />
            <span>{formatDuration(duration)}</span>
          </label>
        )}
      </div>

      <div className="appt-field" role="group" aria-label="Temps de trajet, aller simple">
        <span className="settings-label">Temps de trajet, aller simple</span>
        <div className="appt-chips">
          <button type="button" aria-pressed={!customTravel && travel === undefined} onClick={() => pickTravel(undefined)}>Je ne sais pas</button>
          {TRAVELS.map(t => (
            <button key={t} type="button" aria-pressed={!customTravel && travel === t} onClick={() => pickTravel(t)}>{t === 0 ? 'Aucun' : formatDuration(t)}</button>
          ))}
          <button type="button" aria-pressed={customTravel} onClick={() => pickTravel(travel || LONG_TRAVEL, true)}>Autre</button>
        </div>
        {customTravel && (
          <label className="appt-end">
            Trajet de
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={600}
              defaultValue={travel}
              onChange={e => setTravel(e.target.value === '' ? undefined : Math.max(0, Math.round(Number(e.target.value))))}
            />
            <span>minutes</span>
          </label>
        )}
        <p className="appt-busy">
          {busy
            ? <>Occupé de <strong>{busy.start}</strong> à <strong>{busy.end}</strong>{travel === undefined
                ? `, avec ${DEFAULT_TRAVEL} min de trajet comptées avant et après.`
                : travel > 0 ? `, avec ${formatDuration(travel)} de trajet avant et après.` : '.'}</>
            : 'Sans heure, ce rendez-vous ne bloque aucun créneau.'}
        </p>
      </div>

      <label className="appt-field">
        <span className="settings-label">Rappel</span>
        <select value={reminder} onChange={e => setReminder(Number(e.target.value))}>
          <option value={0}>{hasGeneralReminders ? 'Seulement ceux des réglages' : 'Aucun'}</option>
          {REMINDERS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </label>

      <label className="appt-field">
        <span className="settings-label">Note</span>
        <textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Adresse, papiers à prendre…" />
      </label>

      <div className="appt-actions">
        {onCancel && <button type="button" className="btn-ghost" onClick={onCancel}>Annuler</button>}
        <button type="submit" className="btn-primary" disabled={!canSave}>Enregistrer</button>
      </div>
    </form>
  )
}
