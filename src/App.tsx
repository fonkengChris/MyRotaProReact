import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuth, usePermissions } from '@/hooks/useAuth'
import { ThemeProvider } from '@/contexts/ThemeContext'
import Layout from '@/components/Layout'
import PushNotificationSetup from '@/components/PushNotificationSetup'
import Login from '@/pages/Login'
import Setup from '@/pages/Setup'
import ForgotPassword from '@/pages/ForgotPassword'
import ResetPassword from '@/pages/ResetPassword'
import Dashboard from '@/pages/Dashboard'
import RotaEditor from '@/pages/RotaEditor'
import MySchedule from '@/pages/MySchedule'
import Profile from '@/pages/Profile'
import KeyWorkerHome from '@/pages/KeyWorkerHome'
import MyHours from '@/pages/MyHours'
import ClockInAnalysis from '@/pages/ClockInAnalysis'
import StaffManagement from '@/pages/StaffManagement'
import Settings from '@/pages/Settings'
import Availability from '@/pages/Availability'
import Services from '@/pages/Services'
import Homes from '@/pages/Homes'
import ServiceUsers from '@/pages/ServiceUsers'
import WeeklySchedules from '@/pages/WeeklySchedules'
import ShiftSelection from '@/pages/ShiftSelection'
import ShiftSwaps from '@/pages/ShiftSwaps'
import Timetables from '@/pages/Timetables'
import SolverSettings from '@/pages/SolverSettings'
import UserTimetables from '@/pages/UserTimetables'
import Messages from '@/pages/Messages'
import ThemeShowcase from '@/pages/ThemeShowcase'
import KeyWorkerAccess from '@/pages/KeyWorkerAccess'
import KeyWorkerRota from '@/pages/KeyWorkerRota'
import LoadingSpinner from '@/components/ui/LoadingSpinner'

// Restricts management-only pages (dashboard, staff, rota, etc.) to admins and
// key workers. Regular users are redirected to their personal schedule.
function RequireManagement({ children }: { children: React.ReactElement }) {
  const { isManagement } = usePermissions()
  return isManagement ? children : <Navigate to="/my-schedule" replace />
}

// Restricts admin-only pages (managing the list of homes) to admins.
function RequireAdmin({ children }: { children: React.ReactElement }) {
  const { isAdmin } = usePermissions()
  return isAdmin ? children : <Navigate to="/my-schedule" replace />
}

// Personal rostered-staff pages (My Schedule, My Timetables);
// admins are redirected to their landing page.
function RequireNonAdmin({ children, fallback }: { children: React.ReactElement; fallback: string }) {
  const { isAdmin } = usePermissions()
  return isAdmin ? <Navigate to={fallback} replace /> : children
}

// Pages a key worker's access settings can turn off; they fall back to their landing page.
function RequirePermission({ allowed, fallback, children }: { allowed?: boolean; fallback: string; children: React.ReactElement }) {
  return allowed ? children : <Navigate to={fallback} replace />
}

// Key Worker Home is the key-worker landing page (task prompts + caseload).
function RequireKeyWorker({ children }: { children: React.ReactElement }) {
  const { isKeyWorker } = usePermissions()
  return isKeyWorker ? children : <Navigate to="/" replace />
}

// Default landing page per role: key workers get Key Worker Home, other managers the
// Dashboard, and regular staff their Profile.
function landingPath(permissions: ReturnType<typeof usePermissions>) {
  if (permissions.isKeyWorker) return '/key-worker-home'
  return permissions.isManagement ? '/dashboard' : '/profile'
}

function App() {
  const { user, isLoading } = useAuth()
  const permissions = usePermissions()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  if (!user) {
    return (
      <ThemeProvider>
        <Routes>
          <Route path="/setup" element={<Setup />} />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/theme" element={<ThemeShowcase />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </ThemeProvider>
    )
  }

  return (
    <ThemeProvider>
      <Layout>
        <PushNotificationSetup />
        {/* After an admin password reset, keep the user on Settings › Password until they choose their own. */}
        {user.must_change_password && location.pathname !== '/settings' && (
          <Navigate to="/settings?tab=password" replace />
        )}
        <Routes>
          <Route path="/" element={<Navigate to={landingPath(permissions)} replace />} />

          {/* Management-only pages */}
          <Route path="/dashboard" element={<RequireManagement><Dashboard /></RequireManagement>} />
          <Route path="/rota/:weekStart?" element={<RequireManagement><RequirePermission allowed={permissions.canViewRotas} fallback={landingPath(permissions)}><RotaEditor /></RequirePermission></RequireManagement>} />
          <Route path="/key-worker-rota/:weekStart?" element={<RequireManagement><KeyWorkerRota /></RequireManagement>} />
          <Route path="/weekly-schedules" element={<RequireManagement><RequirePermission allowed={permissions.canViewWeeklySchedules} fallback={landingPath(permissions)}><WeeklySchedules /></RequirePermission></RequireManagement>} />
          <Route path="/timetables" element={<RequireAdmin><Timetables /></RequireAdmin>} />
          <Route path="/solver-settings" element={<RequireAdmin><SolverSettings /></RequireAdmin>} />
          <Route path="/key-worker-access" element={<RequireAdmin><KeyWorkerAccess /></RequireAdmin>} />
          <Route path="/staff" element={<RequireManagement><RequirePermission allowed={permissions.canViewStaff} fallback={landingPath(permissions)}><StaffManagement /></RequirePermission></RequireManagement>} />
          <Route path="/services" element={<RequireManagement><Services /></RequireManagement>} />
          <Route path="/clock-in-analysis" element={<RequirePermission allowed={permissions.canClockForOthers} fallback={landingPath(permissions)}><ClockInAnalysis /></RequirePermission>} />

          {/* Admin-only pages */}
          <Route path="/homes" element={<RequireAdmin><Homes /></RequireAdmin>} />
          <Route path="/service-users" element={<RequireManagement><ServiceUsers /></RequireManagement>} />

          {/* Personal pages (available to all authenticated users) */}
          <Route path="/key-worker-home" element={<RequireKeyWorker><KeyWorkerHome /></RequireKeyWorker>} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/shift-selection" element={<RequirePermission allowed={permissions.canUseShiftSelection} fallback={landingPath(permissions)}><ShiftSelection /></RequirePermission>} />
          <Route path="/shift-swaps" element={<RequirePermission allowed={permissions.canUseShiftSwaps} fallback={landingPath(permissions)}><ShiftSwaps /></RequirePermission>} />
          <Route path="/my-timetables" element={<RequireNonAdmin fallback={landingPath(permissions)}><UserTimetables /></RequireNonAdmin>} />
          <Route path="/my-schedule" element={<RequireNonAdmin fallback={landingPath(permissions)}><MySchedule /></RequireNonAdmin>} />
          <Route path="/my-hours" element={<RequirePermission allowed={permissions.canViewMyHours} fallback={landingPath(permissions)}><MyHours /></RequirePermission>} />
          <Route path="/availability" element={<Availability />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/theme" element={<ThemeShowcase />} />
          <Route path="*" element={<Navigate to={landingPath(permissions)} replace />} />
        </Routes>
      </Layout>
    </ThemeProvider>
  )
}

export default App
