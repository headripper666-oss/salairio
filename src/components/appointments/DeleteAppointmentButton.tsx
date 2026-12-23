import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'

/** Le premier appui demande confirmation, le second supprime. Sans réponse, la demande s'efface. */
export function DeleteAppointmentButton({ title, onDelete }: { title: string; onDelete: () => void }) {
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(timer)
  }, [armed])

  return (
    <button
      type="button"
      className={`appt-icon-btn${armed ? ' appt-icon-btn--armed' : ''}`}
      aria-label={armed ? `Confirmer la suppression de ${title}` : `Supprimer ${title}`}
      onClick={() => (armed ? onDelete() : setArmed(true))}
    >
      {armed ? 'Supprimer ?' : <Trash2 size={15} />}
    </button>
  )
}
