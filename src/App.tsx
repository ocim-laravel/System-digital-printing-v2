import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import AppShell from './components/AppShell';
import { AdvertisingProvider } from './context/AdvertisingContext';
import ErrorBoundary from './components/ErrorBoundary';
import LoginPage from './pages/LoginPage';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const OrdersPage = lazy(() => import('./pages/OrdersPage'));
const CreateOrderPage = lazy(() => import('./pages/CreateOrderPage'));
const OrderDetailPage = lazy(() => import('./pages/OrderDetailPage'));
const PickupPage = lazy(() => import('./pages/PickupPage'));
const NotaPage = lazy(() => import('./pages/NotaPage'));
const CustomersPage = lazy(() => import('./pages/CustomersPage'));
const BillingPage = lazy(() => import('./pages/BillingPage'));
const DesignPage = lazy(() => import('./pages/DesignPage'));
const OperatorPage = lazy(() => import('./pages/OperatorPage'));
const OperatorOrderPage = lazy(() => import('./pages/OperatorOrderPage'));
const FinishingPage = lazy(() => import('./pages/FinishingPage'));
const ProductionPage = lazy(() => import('./pages/ProductionPage'));
const AttendancePage = lazy(() => import('./pages/AttendancePage'));
const AttendanceSettingsPage = lazy(() => import('./pages/AttendanceSettingsPage'));
const CommandCenterPage = lazy(() => import('./pages/CommandCenterPage'));
const CashierPage = lazy(() => import('./pages/CashierPage'));
const PayrollPage = lazy(() => import('./pages/PayrollPage'));
const StockPage = lazy(() => import('./pages/StockPage'));
const WhatsAppPage = lazy(() => import('./pages/WhatsAppPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const ApprovalsPage = lazy(() => import('./pages/ApprovalsPage'));
const CatalogPage = lazy(() => import('./pages/CatalogPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const AboutGuidePage = lazy(() => import('./pages/AboutGuidePage'));
const CustomerPortalPage = lazy(() => import('./pages/public/CustomerPortalPage'));
const PublicApprovePage = lazy(() => import('./pages/public/PublicApprovePage'));
const AdvertisingOrdersPage = lazy(() => import('./pages/advertising/AdvertisingOrdersPage'));
const AdvertisingTasksPage = lazy(() => import('./pages/advertising/AdvertisingTasksPage'));
const CreateAdvertisingOrderPage = lazy(() => import('./pages/advertising/CreateAdvertisingOrderPage'));
const AdvertisingDetailPage = lazy(() => import('./pages/advertising/AdvertisingDetailPage'));
const SuratJalanPage = lazy(() => import('./pages/advertising/SuratJalanPage'));

function FullScreenLoader() {
  return (
    <div className="boot-loader">
      <div className="boot-mark">R</div>
      <Loader2 size={22} className="spin" />
      <span>Menyiapkan Reffo Production…</span>
    </div>
  );
}

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

function RoleRoute({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function NotFound() {
  return (
    <div className="not-found">
      <span>404</span>
      <h1>Halaman tidak ditemukan</h1>
      <p>Menu yang Anda tuju tidak tersedia atau sudah dipindahkan.</p>
      <a className="btn btn-primary btn-md" href="/">Kembali ke dashboard</a>
    </div>
  );
}

export default function App() {
  return (
    <AdvertisingProvider>
      <ErrorBoundary>
        <Suspense fallback={<FullScreenLoader />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/self/c/:token" element={<CustomerPortalPage />} />
          <Route path="/acc/:token" element={<PublicApprovePage />} />

          <Route path="/" element={<Protected><AppShell /></Protected>}>
            <Route index element={<DashboardPage />} />
            <Route path="orders" element={<RoleRoute roles={['super_admin', 'owner', 'admin', 'desainer', 'operator_cetak', 'finishing']}><OrdersPage /></RoleRoute>} />
            <Route path="command-center" element={<RoleRoute roles={['super_admin', 'owner', 'admin']}><CommandCenterPage /></RoleRoute>} />
            <Route path="cashier" element={<RoleRoute roles={['super_admin', 'owner', 'admin']}><CashierPage /></RoleRoute>} />
            <Route path="orders/new" element={<RoleRoute roles={['super_admin', 'owner', 'admin']}><CreateOrderPage /></RoleRoute>} />
            <Route path="orders/:id" element={<RoleRoute roles={['super_admin', 'owner', 'admin', 'desainer', 'operator_cetak', 'finishing']}><OrderDetailPage /></RoleRoute>} />
            <Route path="pickup" element={<RoleRoute roles={['admin', 'operator_cetak', 'finishing']}><PickupPage /></RoleRoute>} />
            <Route path="nota/:token" element={<RoleRoute roles={['super_admin', 'owner', 'admin']}><NotaPage /></RoleRoute>} />
            <Route path="customers" element={<RoleRoute roles={['super_admin', 'owner', 'admin']}><CustomersPage /></RoleRoute>} />
            <Route path="billing" element={<RoleRoute roles={['super_admin', 'owner', 'admin']}><BillingPage /></RoleRoute>} />
            <Route path="design" element={<RoleRoute roles={['super_admin', 'owner', 'desainer']}><DesignPage /></RoleRoute>} />
            <Route path="operator" element={<RoleRoute roles={['super_admin', 'owner', 'operator_cetak']}><OperatorPage /></RoleRoute>} />
            <Route path="operator/orders/:id" element={<RoleRoute roles={['super_admin', 'owner', 'operator_cetak']}><OperatorOrderPage /></RoleRoute>} />
            <Route path="finishing" element={<RoleRoute roles={['super_admin', 'owner', 'finishing']}><FinishingPage /></RoleRoute>} />
            <Route path="production" element={<RoleRoute roles={['super_admin', 'owner', 'admin', 'desainer', 'operator_cetak', 'finishing']}><ProductionPage /></RoleRoute>} />
            <Route path="advertising" element={<RoleRoute roles={['super_admin', 'owner', 'admin', 'advertising']}><AdvertisingOrdersPage /></RoleRoute>} />
            <Route path="advertising/create" element={<RoleRoute roles={['super_admin', 'owner']}><CreateAdvertisingOrderPage /></RoleRoute>} />
            <Route path="advertising/tasks" element={<RoleRoute roles={['super_admin', 'owner', 'admin', 'advertising']}><AdvertisingTasksPage /></RoleRoute>} />
            <Route path="advertising/:id" element={<RoleRoute roles={['super_admin', 'owner', 'admin', 'advertising']}><AdvertisingDetailPage /></RoleRoute>} />
            <Route path="advertising/:id/surat-jalan" element={<RoleRoute roles={['super_admin', 'owner', 'admin', 'advertising']}><SuratJalanPage /></RoleRoute>} />
            <Route path="attendance" element={<RoleRoute roles={['super_admin', 'owner', 'admin', 'operator_cetak', 'desainer', 'finishing', 'advertising']}><AttendancePage /></RoleRoute>} />
            <Route path="attendance/settings" element={<RoleRoute roles={['super_admin', 'owner']}><AttendanceSettingsPage /></RoleRoute>} />
            <Route path="payroll" element={<RoleRoute roles={['super_admin', 'owner', 'admin']}><PayrollPage /></RoleRoute>} />
            <Route path="stock" element={<RoleRoute roles={['super_admin', 'owner', 'admin', 'operator_cetak']}><StockPage /></RoleRoute>} />
            <Route path="catalog" element={<RoleRoute roles={['super_admin', 'owner', 'admin']}><CatalogPage /></RoleRoute>} />
            <Route path="whatsapp" element={<RoleRoute roles={['super_admin', 'owner', 'admin']}><WhatsAppPage /></RoleRoute>} />
            <Route path="reports" element={<RoleRoute roles={['super_admin', 'owner', 'admin']}><ReportsPage /></RoleRoute>} />
            <Route path="approvals" element={<RoleRoute roles={['owner', 'super_admin']}><ApprovalsPage /></RoleRoute>} />
            <Route path="settings" element={<RoleRoute roles={['super_admin']}><SettingsPage /></RoleRoute>} />
            <Route path="about" element={<AboutGuidePage />} />
            <Route path="*" element={<NotFound />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </ErrorBoundary>
    </AdvertisingProvider>
  );
}
