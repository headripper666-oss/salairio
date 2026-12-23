import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { SlotCheck } from '@/components/agenda/SlotCheck'
import { endTime, formatDuration, toTime } from '@/engine/appointments'

const DURATIONS = [30, 45, 60, 90, 120]

interface ActivityFormProps {
  /** Identifiant dans l'agenda, pour ne pas comparer l'activité à elle-même. */
  id: string
  title: string
  hint: string
  date: string
  time: string
  duration: number
  /** Durée fixée par l'autre app. */
  fixedDuration?: boolean
  /** Créneaux libres ce jour-là, sans compter cette activité. */
  free: { start: number; end: number }[]
  saveLabel: string
  /** Enregistrer reste possible sans rien changer. */
  canKeep: boolean
  app?: { name: string; href: string; note?: string }
  other?: { label: string; onClick: () => void }
  onSave: (time: string, duration: number) => void
  onCancel: () => void
}

/** Sport ou ménage : on ne choisit ici que le moment, le contenu appartient à l'autre app. */
export function ActivityForm({ id, title, hint, date, time: time0, duration: duration0, fixedDuration, free, saveLabel, canKeep, app, other, onSave, onCancel }: ActivityFormProps) {
  const [time, setTime] = useState(time0)
  const [duration, setDuration] = useState(duration0)
  const [custom, setCustom] = useState(!DURATIONS.includes(duration0))
  const fits = free.filter(s => s.end - s.start >= duration).map(s => toTime(s.start))
  const canSave = !!time && duration > 0 && (canKeep || time !== time0 || duration !== duration0)

  return (
    <form className="appt-form" onSubmit={e => { e.preventDefault(); if (canSave) onSave(time, duration) }}>
      <div>
        <h2 className="appt-form-title activity-title">{title}</h2>
        <p className="appt-busy">{hint}</p>
      </div>

      <label className="appt-field">
        <span className="settings-label">Heure</span>
        <input type="time" value={time} onChange={e => setTime(e.target.value)} />
      </label>

      {time ? (
        <SlotCheck id={id} date={date} time={time} duration={duration} onPick={setTime} />
      ) : fits.length > 0 && (
        <div className="appt-field" role="group" aria-label="Libre à partir de">
          <span className="settings-label">Libre à partir de</span>
          <div className="appt-chips">
            {fits.map(t => <button key={t} type="button" onClick={() => setTime(t)}>{t}</button>)}
          </div>
        </div>
      )}

      {!fixedDuration && (
        <div className="appt-field" role="group" aria-label="Durée">
          <span className="settings-label">Durée</span>
          <div className="appt-chips">
            {DURATIONS.map(d => (
              <button key={d} type="button" aria-pressed={!custom && duration === d} onClick={() => { setDuration(d); setCustom(false) }}>{formatDuration(d)}</button>
            ))}
            <button type="button" aria-pressed={custom} onClick={() => setCustom(true)}>Autre</button>
          </div>
          {custom && (
            <label className="appt-end">
              Durée de
              <input type="number" inputMode="numeric" min={5} max={720} defaultValue={duration} onChange={e => setDuration(Math.min(720, Math.max(0, Math.round(Number(e.target.value)))))} />
              <span>minutes</span>
            </label>
          )}
        </div>
      )}
      {time && duration > 0 && <p className="appt-busy">{fixedDuration && `${formatDuration(duration)}, fin`}{!fixedDuration && 'Fin'} vers <strong>{endTime(time, duration)}</strong>.</p>}

      <div className="appt-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>Annuler</button>
        <button type="submit" className="btn-primary" disabled={!canSave}>{saveLabel}</button>
      </div>
      {other && <button type="button" className="agenda-link" onClick={other.onClick}>{other.label}</button>}
      {app && (
        <div className="activity-app">
          {/* Sur Android, pas de nouvel onglet : depuis l'app installée, Firefox l'ouvre vide */}
          <a href={app.href} target={/Android/.test(navigator.userAgent) ? undefined : '_blank'} rel="noopener noreferrer" className="btn-ghost">
            Ouvrir {app.name} <ExternalLink size={15} aria-hidden="true" />
          </a>
          {app.note && <small>{app.note}</small>}
        </div>
      )}
    </form>
  )
}
