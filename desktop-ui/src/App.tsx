import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/AppLayout'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AuthProvider, getDefaultRouteForRole, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { CockpitPage } from './pages/CockpitPage'
import { CompanySettingsPage } from './pages/CompanySettingsPage'
import { CustomerPortalPage } from './pages/CustomerPortalPage'
import { CustomersPage } from './pages/CustomersPage'
import { DashboardPage } from './pages/DashboardPage'
import { DriversPage } from './pages/DriversPage'
import { LoginPage } from './pages/LoginPage'
import { MyShipmentsPage } from './pages/MyShipmentsPage'
import { OptimizedRoutePage } from './pages/OptimizedRoutePage'
import { PipelinePage } from './pages/PipelinePage'
import { RegisterCompanyPage } from './pages/RegisterCompanyPage'
import { ShipmentDetailPage } from './pages/ShipmentDetailPage'
import { ShipmentsPage } from './pages/ShipmentsPage'
import { StaffPage } from './pages/StaffPage'
import { TachographPage } from './pages/TachographPage'
import { TripsPage } from './pages/TripsPage'

function RoleHomeRedirect() {
  const { role } = useAuth()
  return <Navigate to={getDefaultRouteForRole(role)} replace />
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register-company" element={<RegisterCompanyPage />} />

            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<RoleHomeRedirect />} />
              <Route path="dashboard" element={<DashboardPage />} />

              {/* Pillə 4A — SAP TM Transportation Cockpit */}
              <Route path="cockpit" element={<CockpitPage />} />

              {/* Pillə 2B — Satış Borusu (Pipeline CRM) */}
              <Route path="pipeline" element={<PipelinePage />} />

              {/* Pillə 3B — LTL Reys Konsolidasiyası */}
              <Route path="trips" element={<TripsPage />} />
              <Route path="trips/:id" element={<TripsPage />} />

              {/* Frontend Blok 2 — Yüklər Modulu */}
              <Route path="shipments" element={<ShipmentsPage />} />
              <Route path="shipments/:id" element={<ShipmentDetailPage />} />
              <Route path="my-shipments" element={<MyShipmentsPage />} />
              <Route path="driver/shipments" element={<Navigate to="/my-shipments" replace />} />

              {/* Frontend Blok 3 — Müştərilər, Sürücülər, Optimal Marşrut Xəritəsi və AETR Taxoqraf */}
              <Route path="customers" element={<CustomersPage />} />
              <Route path="drivers" element={<DriversPage />} />
              <Route path="routes" element={<OptimizedRoutePage mode="admin" />} />
              <Route path="my-route" element={<OptimizedRoutePage mode="driver" />} />
              <Route path="dispatch" element={<Navigate to="/routes" replace />} />
              <Route path="tachograph" element={<TachographPage mode="admin" />} />
              <Route path="my-tachograph" element={<TachographPage mode="driver" />} />
              {/* Frontend Blok 4A — İşçilər və Şirkət Ayarları */}
              <Route path="staff" element={<StaffPage />} />
              <Route path="settings" element={<CompanySettingsPage />} />

              {/* Müştəri Portalı */}
              <Route path="portal/shipments" element={<CustomerPortalPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  )
}

export default App
