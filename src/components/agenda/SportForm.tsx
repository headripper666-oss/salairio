import { useState } from 'react'
import { endTime, formatDuration, toTime } from '@/engine/appointments'
import { sportTitle } from '@/engine/agenda'
import type { SportSession } from '@/types/firestore'

interface SportFormProps {
  session: SportSession
  /** Créneaux libres ce jour-là, sans compter cette séance. */
  free: { start: number; end: number }[]
  onSave: (time: string) => void
  onCancel: () => void
}

/** Seule l'heure se change ici : la séance elle-même appartient à MuscuFlow. */
export function SportForm({ session, free, onSave, onCancel }: SportFormProps) {
  const [time, setTime] = useState(session.time)
  const fits = free.filter(s => s.end - s.start >= session.durationMinutes).map(s => toTime(s.start))

  return (
    <form className="appt-form" onSubmit={e => { e.preventDefault(); if (time) onSave(time) }}>
      <div>
        <h2 className="appt-form-title sport-title">{sportTitle(session)}</h2>
        <p className="appt-busy">{formatDuration(session.durationMinutes)}. La séance elle-même se change dans MuscuFlow.</p>
      </div>
      <label className="appt-field">
        <span className="settings-label">Heure</span>
        <input type="time" value={time} onChange={e => setTime(e.target.value)} />
      </label>
      {time && <p className="appt-busy">Fin vers <strong>{endTime(time, session.durationMinutes)}</strong>.</p>}
      {fits.length > 0 && (
        <div className="appt-field" role="group" aria-label="Libre à partir de">
          <span className="settings-label">Libre à partir de</span>
          <div className="appt-chips">
            {fits.map(t => <button key={t} type="button" aria-pressed={t === time} onClick={() => setTime(t)}>{t}</button>)}
          </div>
        </div>
      )}
      <div className="appt-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>Annuler</button>
        <button type="submit" className="btn-primary" disabled={!time || time === session.time}>Enregistrer</button>
      </div>
      {session.time && <button type="button" className="agenda-link" onClick={() => onSave('')}>Laisser cette séance sans heure</button>}
    </form>
  )
}
