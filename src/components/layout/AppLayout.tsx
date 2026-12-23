import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { BottomNav } from './BottomNav'
import { GoogleReconnectDialog } from './GoogleReconnectDialog'
import { useAppointmentReminders } from '@/hooks/useAppointmentReminders'
import { usePillReminders } from '@/hooks/usePillReminders'

export function AppLayout() {
  useAppointmentReminders()
  usePillReminders()

  return (
    <div className="app-shell">
      <Sidebar />
      <main className="app-content">
        <Outlet />
      </main>
      <BottomNav />
      <GoogleReconnectDialog />
    </div>
  )
}
