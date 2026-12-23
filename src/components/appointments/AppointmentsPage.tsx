import { useState, useMemo, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { Variants } from 'framer-motion'
import { Plus, Clock, Bell, Pencil, X, CalendarCheck } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { useAllAppointments, useSaveAppointment, useDeleteAppointment } from '@/hooks/useAppointments'
import { AppointmentForm, type AppointmentValues } from '@/components/appointments/AppointmentForm'
import { DeleteAppointmentButton } from '@/components/appointments/DeleteAppointmentButton'
import { formatApptTime, formatDuration } from '@/engine/appointments'
import { todayStr } from '@/utils/dateUtils'
import { getMotivationalMessage } from '@/utils/motivationalMessages'
import { useUIStore } from '@/store/uiStore'
import type { Appointment } from '@/types/firestore'

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: (i: number) => ({ opacity: 1, y: 0, transition: { duration: 0.3, delay: i * 0.05, ease: 'easeOut' as const } }),
}

// ─── Carte d'un rendez-vous ───────────────────────────────────────────────────

function AppointmentCard({
  appt,
  onDelete,
  onEdit,
  past,
}: {
  appt: Appointment
  onDelete: () => void
  onEdit: () => void
  past?: boolean
}) {
  return (
    <div style={{
      display: 'flex', alignItems: 'flex-start', gap: '0.75rem',
      padding: '0.875rem 1rem',
      borderRadius: 'var(--radius-md)',
      background: past ? 'var(--paper-2)' : 'var(--paper)',
      border: `1px solid var(--rule)`,
      opacity: past ? 0.65 : 1,
    }}>
      {/* Icône date */}
      <div style={{
        width: 44, flexShrink: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        background: past ? 'var(--paper-3)' : 'rgba(214,138,60,0.12)',
        borderRadius: 8, padding: '0.35rem 0.5rem',
        gap: 1,
      }}>
        <span style={{ fontSize: '0.55rem', fontFamily: 'JetBrains Mono, monospace', color: 'var(--amber)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          {new Date(appt.date + 'T00:00:00').toLocaleDateString('fr-FR', { month: 'short' })}
        </span>
        <span style={{ fontFamily: 'Fraunces, serif', fontSize: '1.25rem', fontWeight: 700, lineHeight: 1, color: past ? 'var(--ink-3)' : 'var(--ink)' }}>
          {new Date(appt.date + 'T00:00:00').getDate()}
        </span>
        <span style={{ fontSize: '0.5rem', fontFamily: 'JetBrains Mono, monospace', color: 'var(--ink-4)', textTransform: 'uppercase' }}>
          {new Date(appt.date + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'short' })}
        </span>
      </div>

      {/* Infos */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--ink)', marginBottom: 2, lineHeight: 1.35, overflowWrap: 'anywhere' }}>
          {appt.title}
        </div>
        <div style={{ display: 'flex', gap: '0.625rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {appt.time && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: '0.65rem', color: 'var(--ink-3)', fontFamily: 'JetBrains Mono, monospace' }}>
              <Clock size={10} /> {formatApptTime(appt)}
            </span>
          )}
          {!!appt.reminderMinutes && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: '0.65rem', color: 'var(--ink-3)', fontFamily: 'JetBrains Mono, monospace' }}>
              <Bell size={10} /> {appt.reminderMinutes >= 1440 ? `${appt.reminderMinutes / 1440} j` : formatDuration(appt.reminderMinutes)} avant
            </span>
          )}
          {appt.googleEventId && (
            <span title="Synchronisé avec Google Agenda" style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: '0.65rem', color: '#4a8a5a', fontFamily: 'JetBrains Mono, monospace' }}>
              <CalendarCheck size={10} /> Google
            </span>
          )}
        </div>
        {appt.note && (
          <div style={{ fontSize: '0.65rem', color: 'var(--ink-3)', marginTop: 4, lineHeight: 1.4 }}>
            {appt.note}
          </div>
        )}
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
        <button type="button" className="appt-icon-btn" onClick={onEdit} aria-label={`Modifier ${appt.title}`}>
          <Pencil size={15} />
        </button>
        <DeleteAppointmentButton title={appt.title} onDelete={onDelete} />
      </div>
    </div>
  )
}

// ─── Page principale ──────────────────────────────────────────────────────────

export function AppointmentsPage() {
  const { isDark } = useUIStore()
  const { data: allAppts = [], isLoading } = useAllAppointments()
  const saveAppt = useSaveAppointment()
  const deleteAppt = useDeleteAppointment()

  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  // Change à chaque ajout, pour vider le formulaire toujours affiché sur ordinateur
  const [formKey, setFormKey] = useState(0)

  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 900)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)')
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  const today = todayStr()
  const { upcoming, past } = useMemo(() => {
    const sorted = [...allAppts].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
    return {
      upcoming: sorted.filter(a => a.date >= today),
      past: sorted.filter(a => a.date < today).reverse(),
    }
  }, [allAppts, today])

  const motivMsg = getMotivationalMessage('general', 5)

  // `existing` garde ce que le formulaire ne montre pas (lien Google Agenda)
  function handleSave(values: AppointmentValues, existing?: Appointment) {
    saveAppt.mutate({ ...existing, ...values, id: existing?.id ?? crypto.randomUUID() })
    setShowForm(false)
    setEditId(null)
    if (!existing) setFormKey(k => k + 1)
  }

  // ── Encart motivant ──
  const motivCard = (
    <div style={{
      borderRadius: 'var(--radius)',
      background: isDark
        ? 'linear-gradient(145deg, #2a1f0e 0%, #1e1608 100%)'
        : 'linear-gradient(145deg, #f5ddb0 0%, #edd090 100%)',
      border: `1px solid ${isDark ? 'rgba(214,138,60,0.22)' : 'rgba(180,110,20,0.18)'}`,
      padding: '1rem 1.125rem',
    }}>
      <div style={{ display: 'flex', gap: '0.625rem', alignItems: 'flex-start' }}>
        <span style={{ fontSize: '1.4rem', lineHeight: 1, flexShrink: 0, marginTop: 2 }}>📅</span>
        <div>
          <div style={{
            fontFamily: 'Fraunces, serif', fontStyle: 'italic', fontWeight: 600,
            fontSize: '0.9rem', lineHeight: 1.2,
            color: isDark ? '#f0c070' : '#7a4a0a', marginBottom: '0.3rem',
          }}>
            « {motivMsg.title} »
          </div>
          <div style={{ fontSize: '0.68rem', lineHeight: 1.5, color: isDark ? 'rgba(240,192,112,0.75)' : 'rgba(100,60,10,0.75)' }}>
            {motivMsg.body}
          </div>
        </div>
      </div>
    </div>
  )

  const newForm = (
    <div className="card" style={{ padding: '1rem 1.125rem' }}>
      <h2 className="appt-form-title">Nouveau rendez-vous</h2>
      <AppointmentForm
        key={formKey}
        initial={{ date: today }}
        onSave={values => handleSave(values)}
        onCancel={isDesktop ? undefined : () => setShowForm(false)}
        autoFocus={!isDesktop}
      />
    </div>
  )

  // La modification s'ouvre à la place de la carte, là où l'on a appuyé
  const renderAppt = (appt: Appointment, isPast = false) => editId === appt.id ? (
    <div className="card" style={{ padding: '1rem 1.125rem' }}>
      <h2 className="appt-form-title">Modifier le rendez-vous</h2>
      <AppointmentForm initial={appt} onSave={values => handleSave(values, appt)} onCancel={() => setEditId(null)} />
    </div>
  ) : (
    <AppointmentCard
      appt={appt}
      past={isPast}
      onDelete={() => deleteAppt.mutate(appt.id)}
      onEdit={() => { setEditId(appt.id); setShowForm(false) }}
    />
  )

  // ── Liste RDV ──
  const listContent = (
    <>
      {/* À venir */}
      <div>
        <div style={{ fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-3)', fontFamily: 'JetBrains Mono, monospace', marginBottom: '0.625rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>À venir</span>
          <span style={{ fontWeight: 400, color: 'var(--ink-4)' }}>{upcoming.length} rendez-vous</span>
        </div>
        {upcoming.length === 0 ? (
          <div className="card" style={{ padding: '1.25rem', textAlign: 'center', color: 'var(--ink-3)', fontSize: '0.75rem', fontStyle: 'italic' }}>
            Aucun rendez-vous à venir.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <AnimatePresence>
              {upcoming.map((appt, i) => (
                <motion.div key={appt.id} custom={i} variants={fadeUp} initial="hidden" animate="visible" exit={{ opacity: 0, y: -6 }}>
                  {renderAppt(appt)}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Passés */}
      {past.length > 0 && (
        <div style={{ marginTop: '1.25rem' }}>
          <div style={{ fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-4)', fontFamily: 'JetBrains Mono, monospace', marginBottom: '0.625rem' }}>
            Passés
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {past.slice(0, 10).map(appt => (
              <div key={appt.id}>{renderAppt(appt, true)}</div>
            ))}
          </div>
        </div>
      )}
    </>
  )

  return (
    <div style={{ padding: '0 0 2rem' }}>
      <PageHeader
        title="Rendez-vous"
        action={!isDesktop && (
          <button
            onClick={() => { setShowForm(s => !s); setEditId(null) }}
            type="button"
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '0.45rem 0.875rem', borderRadius: 'var(--radius-sm)',
              border: 'none', background: 'var(--amber)', color: '#fff',
              fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer',
            }}
          >
            {showForm ? <X size={14} /> : <Plus size={14} />}
            {showForm ? 'Annuler' : 'Nouveau RDV'}
          </button>
        )}
      />

      {isLoading ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--ink-3)', fontSize: '0.75rem' }}>Chargement…</div>
      ) : isDesktop ? (
        /* ── VUE DESKTOP ── */
        <div style={{ padding: '0 1.25rem', maxWidth: 1100, margin: '0 auto', display: 'grid', gridTemplateColumns: '1fr 340px', gap: '1rem', alignItems: 'start' }}>
          <div>{listContent}</div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
            {newForm}
            {motivCard}
          </div>
        </div>
      ) : (
        /* ── VUE MOBILE ── */
        <div style={{ padding: '0 1rem', display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
          {showForm && newForm}
          {listContent}
        </div>
      )}
    </div>
  )
}
