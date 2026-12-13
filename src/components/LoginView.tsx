import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Shield, ShieldCheck, Truck, User, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

type LoginPortal = 'staff' | 'admin';

function detectInitialPortal(needsSetup: boolean): LoginPortal {
  if (needsSetup) return 'admin';
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (path.startsWith('/admin') || hash.includes('admin')) return 'admin';
  return 'staff';
}

export function LoginView() {
  const { settings, needsSetup, loginWithCredentials, loginWithGoogle, bootstrapAdmin } = useAuth();

  const [portal, setPortal] = useState<LoginPortal>(() => detectInitialPortal(needsSetup));
  const [username, setUsername] = useState(needsSetup ? 'admin' : '');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [seedSamples, setSeedSamples] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (needsSetup) {
      setPortal('admin');
      if (!username) setUsername('admin');
    }
  }, [needsSetup]);

  const switchPortal = (next: LoginPortal) => {
    setPortal(next);
    setError(null);
    setPassword('');
    const targetPath = next === 'admin' ? '/admin-login' : '/staff-login';
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(null, '', targetPath);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await loginWithCredentials(username.trim(), password, portal);
      window.history.replaceState(null, '', '/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrap = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await bootstrapAdmin({
        username: username.trim(),
        fullName: fullName.trim(),
        mobile: mobile.trim() || undefined,
        password,
        seedSamples,
      });
      window.history.replaceState(null, '', '/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Initial setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await loginWithGoogle();
      window.history.replaceState(null, '', '/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const isAdminPortal = portal === 'admin';

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left context column */}
        <div className="lg:col-span-5 bg-slate-900 text-white p-8 sm:p-10 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="w-10 h-10 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <Truck className="w-5 h-5 text-white" />
              </div>
              <span className="font-display text-lg font-bold tracking-tight">
                {settings.businessName}
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white mb-4 [text-wrap:balance]">
              Transport Dispatch &amp; Payment Ledger
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed mb-8">
              {isAdminPortal
                ? 'Administrator portal for managing staff accounts, vehicle types, audit logs, business settings, and full financial reporting.'
                : 'Staff operations portal for logging vehicle bookings, recording trip payments, and printing customer receipts.'}
            </p>

            <div className="space-y-4 border-t border-white/10 pt-6 text-sm text-slate-300">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium text-white">Role-Separated Access</p>
                  <p className="text-xs text-slate-400">
                    Dedicated Staff and Administrator sign-in gates with 5-attempt lockout protection.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Lock className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium text-white">Audit-Safe Financials</p>
                  <p className="text-xs text-slate-400">
                    Every fare adjustment, payment installment, and export is logged automatically.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400 mt-8 pt-6 border-t border-white/10">
            Currency: {settings.currencyCode} ({settings.currencySymbol}) · Direct links: /staff-login · /admin-login
          </p>
        </div>

        {/* Right authentication / portal switcher column */}
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
          <div className="max-w-md w-full mx-auto">
            {/* Portal Switcher */}
            {!needsSetup && (
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg mb-6">
                <button
                  type="button"
                  onClick={() => switchPortal('staff')}
                  className={`flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    portal === 'staff'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Staff Login</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchPortal('admin')}
                  className={`flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    portal === 'admin'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Admin Login</span>
                </button>
              </div>
            )}

            <h2 className="font-display text-xl font-bold text-slate-900 mb-1">
              {needsSetup
                ? 'Initialize Administrator Account'
                : isAdminPortal
                  ? 'Administrator Sign In'
                  : 'Staff Member Sign In'}
            </h2>
            <p className="text-sm text-slate-500 mb-6">
              {needsSetup
                ? 'No accounts exist yet. Create your primary administrator credentials to get started.'
                : isAdminPortal
                  ? 'Sign in with your Administrator User ID and password.'
                  : 'Enter the Staff User ID and password assigned by your administrator.'}
            </p>

            {error && (
              <div
                role="alert"
                className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            {needsSetup ? (
              <form onSubmit={handleBootstrap} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Admin User ID
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="admin"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Fleet Administrator"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Mobile Number (Optional)
                  </label>
                  <input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Password (min 8 chars)
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Confirm Password
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-xs text-slate-600 cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={seedSamples}
                    onChange={(e) => setSeedSamples(e.target.checked)}
                    className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                  />
                  <span>Load 5 sample vehicle bookings and payment entries to preview the ledger</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Setting up workspace...' : 'Create Administrator & Enter'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {isAdminPortal ? 'Administrator User ID' : 'Staff User ID'}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={isAdminPortal ? 'admin' : 'e.g. staff01'}
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-10 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 p-0.5"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50"
                >
                  {submitting
                    ? 'Signing in...'
                    : isAdminPortal
                      ? 'Sign In as Administrator'
                      : 'Sign In as Staff'}
                </button>
              </form>
            )}

            {isAdminPortal && (
              <>
                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-white px-3 text-slate-400">or</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogleLogin}
                  className="w-full py-2.5 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <span>
                    {needsSetup
                      ? 'Initialize Admin with Google Sign-In'
                      : 'Sign in with Google (Admin)'}
                  </span>
                </button>
              </>
            )}

            {!needsSetup && (
              <div className="mt-6 pt-4 border-t border-slate-100 flex justify-start">
                <button
                  type="button"
                  onClick={() => switchPortal(isAdminPortal ? 'staff' : 'admin')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>
                    {isAdminPortal ? 'Back to Staff Login' : 'Go to Admin Login'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
