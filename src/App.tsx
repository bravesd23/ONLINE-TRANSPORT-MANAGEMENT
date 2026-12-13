import { useState } from 'react';
import { AdminPortalView } from './components/AdminPortalView.tsx';
import { BookingDetailModal } from './components/BookingDetailModal.tsx';
import { BookingForm } from './components/BookingForm.tsx';
import { BookingsListView } from './components/BookingsListView.tsx';
import { ChangePasswordView } from './components/ChangePasswordView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { Layout, type NavSection } from './components/Layout.tsx';
import { LoginView } from './components/LoginView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';

function WorkspaceApp() {
  const { user, initializing, refreshSettings } = useAuth();

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [navHistory, setNavHistory] = useState<NavSection[]>([]);
  const [selectedBookingId, setSelectedBookingId] = useState<number | null>(null);
  const [showNewBookingModal, setShowNewBookingModal] = useState(false);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const bumpRefresh = () => setRefreshTick((n) => n + 1);

  const navigateTo = (next: NavSection) => {
    if (next === activeSection) return;
    setNavHistory((prev) => [...prev.slice(-15), activeSection]);
    setActiveSection(next);
  };

  const handleBack = () => {
    setNavHistory((prev) => {
      if (prev.length === 0) {
        setActiveSection('dashboard');
        return prev;
      }
      const nextStack = [...prev];
      const previousSection = nextStack.pop()!;
      setActiveSection(previousSection);
      return nextStack;
    });
  };

  if (initializing) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-64 h-3 bg-slate-200 rounded animate-pulse" />
      </div>
    );
  }

  if (!user) {
    return <LoginView />;
  }

  if (user.mustChangePassword) {
    return <ChangePasswordView forced />;
  }

  const isAdmin = user.role === 'admin';
  const safeSection: NavSection =
    activeSection.startsWith('admin-') && !isAdmin ? 'dashboard' : activeSection;
  const canGoBack = navHistory.length > 0 || safeSection !== 'dashboard';

  return (
    <>
      <Layout
        activeSection={safeSection}
        canGoBack={canGoBack}
        onBack={handleBack}
        onNavigate={navigateTo}
        onOpenNewBooking={() => setShowNewBookingModal(true)}
        onOpenChangePassword={() => setShowChangePasswordModal(true)}
        hideOnPrint={
          selectedBookingId !== null || showNewBookingModal || showChangePasswordModal
        }
      >
        {safeSection === 'dashboard' && (
          <DashboardView
            refreshTrigger={refreshTick}
            onOpenBookingDetail={(id) => setSelectedBookingId(id)}
            onNavigateBookings={() => navigateTo('bookings')}
            onOpenNewBooking={() => setShowNewBookingModal(true)}
          />
        )}

        {safeSection === 'new-booking' && (
          <BookingForm
            onCancel={handleBack}
            onSuccess={(bookingId) => {
              bumpRefresh();
              navigateTo('bookings');
              setSelectedBookingId(bookingId);
            }}
          />
        )}

        {safeSection === 'bookings' && (
          <BookingsListView
            refreshTrigger={refreshTick}
            onOpenDetail={(id) => setSelectedBookingId(id)}
            onChanged={bumpRefresh}
          />
        )}

        {safeSection === 'reports' && <ReportsView />}

        {safeSection === 'admin-users' && isAdmin && (
          <AdminPortalView subTab="users" onSettingsUpdated={() => void refreshSettings()} />
        )}
        {safeSection === 'admin-types' && isAdmin && (
          <AdminPortalView subTab="types" onSettingsUpdated={() => void refreshSettings()} />
        )}
        {safeSection === 'admin-audit' && isAdmin && (
          <AdminPortalView subTab="audit" onSettingsUpdated={() => void refreshSettings()} />
        )}
        {safeSection === 'admin-settings' && isAdmin && (
          <AdminPortalView subTab="settings" onSettingsUpdated={() => void refreshSettings()} />
        )}
      </Layout>

      {selectedBookingId !== null && (
        <BookingDetailModal
          bookingId={selectedBookingId}
          onClose={() => setSelectedBookingId(null)}
          onUpdated={bumpRefresh}
        />
      )}

      {showNewBookingModal && (
        <BookingForm
          isModal
          onCancel={() => setShowNewBookingModal(false)}
          onSuccess={(bookingId) => {
            setShowNewBookingModal(false);
            bumpRefresh();
            setSelectedBookingId(bookingId);
          }}
        />
      )}

      {showChangePasswordModal && (
        <ChangePasswordView onClose={() => setShowChangePasswordModal(false)} />
      )}
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceApp />
    </AuthProvider>
  );
}
