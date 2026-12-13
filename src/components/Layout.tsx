import React, { useState } from 'react';
import {
  ArrowLeft,
  ClipboardList,
  FileBarChart2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  Shield,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export type NavSection =
  | 'dashboard'
  | 'new-booking'
  | 'bookings'
  | 'reports'
  | 'admin-users'
  | 'admin-types'
  | 'admin-audit'
  | 'admin-settings';

interface LayoutProps {
  activeSection: NavSection;
  canGoBack?: boolean;
  onBack?: () => void;
  onNavigate: (section: NavSection) => void;
  onOpenNewBooking: () => void;
  onOpenChangePassword: () => void;
  hideOnPrint?: boolean;
  children: React.ReactNode;
}

const SECTION_LABELS: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  'new-booking': 'New Booking',
  bookings: 'Bookings Sheet',
  reports: 'Reports & Exports',
  'admin-users': 'Admin / User Management',
  'admin-types': 'Admin / Vehicle Types',
  'admin-audit': 'Admin / Audit Log',
  'admin-settings': 'Admin / Settings',
};

export function Layout({
  activeSection,
  canGoBack = false,
  onBack,
  onNavigate,
  onOpenNewBooking,
  onOpenChangePassword,
  hideOnPrint = false,
  children,
}: LayoutProps) {
  const { user, settings, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const isAdmin = user?.role === 'admin';

  const coreNav: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'bookings', label: 'Bookings Sheet', icon: ClipboardList },
    { id: 'new-booking', label: 'New Booking', icon: Plus },
    { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  ];

  const adminNav: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'admin-users', label: 'Users', icon: Users },
    { id: 'admin-types', label: 'Vehicle Types', icon: Truck },
    { id: 'admin-audit', label: 'Audit Log', icon: Shield },
    { id: 'admin-settings', label: 'Settings', icon: Settings },
  ];

  const handleSelect = (id: NavSection) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200 w-64 shrink-0">
      <div className="px-5 h-16 flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          {settings.logoUrl && !logoError ? (
            <img
              src={settings.logoUrl}
              alt={settings.businessName}
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-8 h-8 rounded-md object-cover bg-white shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-md bg-white/10 flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4 text-white" />
            </div>
          )}
          <span className="font-display font-bold text-sm text-white truncate">
            {settings.businessName}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div>
          <p className="px-3 mb-2 text-xs font-medium text-slate-400">Operations</p>
          <div className="space-y-1">
            {coreNav.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 font-semibold'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {isAdmin && (
          <div>
            <p className="px-3 mb-2 text-xs font-medium text-slate-400">Administration</p>
            <div className="space-y-1">
              {adminNav.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-900 font-semibold'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-white truncate">{user?.fullName}</p>
          <p className="text-xs text-slate-400 truncate">
            {user?.username} · {user?.role === 'admin' ? 'Administrator' : 'Staff'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenChangePassword();
            }}
            className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Password</span>
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-300 bg-slate-800 hover:bg-red-900/60 hover:text-white rounded-md transition-colors whitespace-nowrap"
            title="Sign out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className={`min-h-screen bg-slate-50 flex ${hideOnPrint ? 'print:hidden' : ''}`}>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex print:hidden">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 flex">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            {canGoBack && onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}
            <div className="text-sm text-slate-500 truncate">
              <span className="font-medium text-slate-900">Workspace</span>
              <span className="mx-2 text-slate-300">/</span>
              <span>{SECTION_LABELS[activeSection]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenNewBooking}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Booking</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
