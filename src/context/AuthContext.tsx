import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { firebaseAuth, signInWithGooglePopup } from '../lib/firebase.ts';
import {
  apiRequest,
  clearAllSessionState,
  registerUnauthorizedHandler,
  setSessionTokens,
  type AppSettings,
  type UserProfile,
} from '../services/api.ts';

interface AuthContextValue {
  user: UserProfile | null;
  settings: AppSettings;
  needsSetup: boolean;
  initializing: boolean;
  loginWithCredentials: (
    username: string,
    password: string,
    portal?: 'admin' | 'staff',
  ) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  bootstrapAdmin: (payload: {
    username: string;
    fullName: string;
    mobile?: string;
    password: string;
    seedSamples: boolean;
  }) => Promise<void>;
  changePassword: (currentPassword: string | undefined, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshBootstrapStatus: () => Promise<void>;
}

const DEFAULT_SETTINGS: AppSettings = {
  businessName: 'Vehicle Service Manager',
  logoUrl: '',
  currencyCode: 'INR',
  currencySymbol: '₹',
  currencyLocale: 'en-IN',
  receiptFooter: 'Thank you for your business.',
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [initializing, setInitializing] = useState(true);

  const refreshSettings = useCallback(async () => {
    try {
      const endpoint = user ? '/api/settings' : '/api/settings/public';
      const data = await apiRequest<{ settings: AppSettings }>(endpoint, { skipAuth: !user });
      if (data.settings) setSettings(data.settings);
    } catch {
      // keep default settings if unauthenticated or offline
    }
  }, [user]);

  const refreshBootstrapStatus = useCallback(async () => {
    try {
      const data = await apiRequest<{ needsSetup: boolean }>('/api/auth/bootstrap-status', {
        skipAuth: true,
      });
      setNeedsSetup(data.needsSetup);
    } catch {
      setNeedsSetup(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await clearAllSessionState();
    setUser(null);
    await refreshBootstrapStatus();
  }, [refreshBootstrapStatus]);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setUser(null);
      setSessionTokens(null, null, null);
    });
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.all([refreshBootstrapStatus(), refreshSettings()]);
      const unsub = onAuthStateChanged(firebaseAuth, async (fbUser) => {
        if (!active) return;
        if (fbUser && !user) {
          try {
            const idToken = await fbUser.getIdToken();
            setSessionTokens(idToken, null, 'firebase');
            const me = await apiRequest<{ user: UserProfile }>('/api/auth/me');
            if (active) {
              setUser(me.user);
              setNeedsSetup(false);
            }
          } catch {
            setSessionTokens(null, null, null);
          }
        }
        if (active) setInitializing(false);
      });
      return unsub;
    }

    const unsubPromise = init();
    return () => {
      active = false;
      void unsubPromise.then((unsub) => unsub?.());
    };
  }, []);

  useEffect(() => {
    if (user) {
      void refreshSettings();
    }
  }, [user, refreshSettings]);

  const loginWithCredentials = async (
    username: string,
    password: string,
    portal?: 'admin' | 'staff',
  ) => {
    const data = await apiRequest<{
      accessToken: string;
      refreshToken: string;
      user: UserProfile;
    }>('/api/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ username, password, portal }),
    });
    setSessionTokens(data.accessToken, data.refreshToken, 'jwt');
    setUser(data.user);
    setNeedsSetup(false);
  };

  const loginWithGoogle = async () => {
    const idToken = await signInWithGooglePopup();
    setSessionTokens(idToken, null, 'firebase');
    try {
      const data = await apiRequest<{ user: UserProfile }>('/api/auth/me');
      setUser(data.user);
      setNeedsSetup(false);
    } catch (err) {
      await clearAllSessionState();
      throw err;
    }
  };

  const bootstrapAdmin = async (payload: {
    username: string;
    fullName: string;
    mobile?: string;
    password: string;
    seedSamples: boolean;
  }) => {
    const data = await apiRequest<{
      accessToken: string;
      refreshToken: string;
      user: UserProfile;
    }>('/api/auth/bootstrap', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(payload),
    });
    setSessionTokens(data.accessToken, data.refreshToken, 'jwt');
    setUser(data.user);
    setNeedsSetup(false);
  };

  const changePassword = async (currentPassword: string | undefined, newPassword: string) => {
    const data = await apiRequest<{
      accessToken: string;
      refreshToken: string;
      user: UserProfile;
    }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (data.accessToken && data.refreshToken) {
      setSessionTokens(data.accessToken, data.refreshToken, 'jwt');
    }
    setUser(data.user);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        needsSetup,
        initializing,
        loginWithCredentials,
        loginWithGoogle,
        bootstrapAdmin,
        changePassword,
        logout,
        refreshSettings,
        refreshBootstrapStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
