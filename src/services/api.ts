import { getFreshFirebaseIdToken, signOutFirebase } from '../lib/firebase.ts';

export interface UserProfile {
  id: number;
  username: string;
  fullName: string;
  mobile: string | null;
  email: string | null;
  role: 'admin' | 'staff';
  canManageAll: boolean;
  isActive: boolean;
  mustChangePassword: boolean;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
  lastLogin?: string | null;
  createdAt?: string;
}

export interface AppSettings {
  id?: number;
  businessName: string;
  businessAddress?: string;
  businessPhone?: string;
  logoUrl: string;
  currencyCode: string;
  currencySymbol: string;
  currencyLocale: string;
  receiptFooter?: string;
}

export interface VehicleType {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
}

export interface BookingRecord {
  id: number;
  bookingNo: string;
  bookingDate: string;
  vehicleNumber: string;
  vehicleTypeId: number;
  vehicleTypeName: string;
  ownerName: string;
  ownerMobile: string;
  customerName: string | null;
  customerMobile: string | null;
  factoryName: string | null;
  materials: string | null;
  fromLocation: string;
  toLocation: string;
  tripDate: string;
  totalFare: string;
  advanceAmount: string;
  totalPaid: string;
  balanceAmount: string;
  paymentStatus: 'Unpaid' | 'Partially Paid' | 'Fully Paid';
  remarks: string | null;
  createdBy: number;
  creatorName: string;
  creatorUsername: string;
  canEdit?: boolean;
  canDelete?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BookingSuggestionsResponse {
  factories: string[];
  materials: string[];
  locations: string[];
  customers: Array<{ name: string; mobile: string | null }>;
  vehicles: Array<{
    vehicleNumber: string;
    vehicleTypeId: number;
    ownerName: string;
    ownerMobile: string;
  }>;
}

export interface PaymentRecord {
  id: number;
  bookingId: number;
  amount: string;
  mode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque';
  referenceNo: string | null;
  paidAt: string;
  receivedBy: number;
  receivedByName: string;
  note: string | null;
  createdAt: string;
}

export interface DashboardSummary {
  totals: {
    totalBookings: number;
    totalFare: number;
    totalReceived: number;
    totalPendingBalance: number;
    todayCollection: number;
    weekCollection: number;
    monthCollection: number;
  };
  statusCounts: {
    unpaid: number;
    partiallyPaid: number;
    fullyPaid: number;
  };
  monthlyRevenue: Array<{
    key: string;
    label: string;
    totalFare: number;
    totalCollected: number;
    bookings: number;
  }>;
  recentBookings: Array<{
    id: number;
    bookingNo: string;
    bookingDate: string;
    vehicleNumber: string;
    vehicleTypeName: string;
    ownerName: string;
    fromLocation: string;
    toLocation: string;
    tripDate: string;
    totalFare: string;
    totalPaid: string;
    balanceAmount: string;
    paymentStatus: 'Unpaid' | 'Partially Paid' | 'Fully Paid';
  }>;
}

export interface ReportResponse {
  reportType: string;
  title: string;
  columns: Array<{
    key: string;
    label: string;
    align?: 'left' | 'right';
    isCurrency?: boolean;
  }>;
  rows: Array<Record<string, string | number>>;
  totals: {
    bookingsCount: number;
    totalFare: number;
    totalPaid: number;
    balanceAmount: number;
  };
}

export interface AuditLogEntry {
  id: number;
  userId: number | null;
  actorUsername: string;
  action: string;
  entity: string;
  entityId: string | null;
  oldValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Keep tokens strictly in memory (never in localStorage or sessionStorage)
let memoryAccessToken: string | null = null;
let memoryRefreshToken: string | null = null;
let memoryAuthMode: 'jwt' | 'firebase' | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setSessionTokens(
  accessToken: string | null,
  refreshToken: string | null,
  mode: 'jwt' | 'firebase' | null = 'jwt',
) {
  memoryAccessToken = accessToken;
  memoryRefreshToken = refreshToken;
  memoryAuthMode = mode;
}

export function getRefreshToken(): string | null {
  return memoryRefreshToken;
}

export function registerUnauthorizedHandler(cb: () => void) {
  onUnauthorizedCallback = cb;
}

async function resolveAuthToken(): Promise<string | null> {
  if (memoryAuthMode === 'firebase') {
    return getFreshFirebaseIdToken();
  }
  return memoryAccessToken;
}

async function tryRefreshJwt(): Promise<boolean> {
  if (!memoryRefreshToken || memoryAuthMode !== 'jwt') return false;
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: memoryRefreshToken }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { accessToken: string; refreshToken: string };
    memoryAccessToken = data.accessToken;
    memoryRefreshToken = data.refreshToken;
    return true;
  } catch {
    return false;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {},
): Promise<T> {
  const { skipAuth = false, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (typeof rest.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!skipAuth) {
    const token = await resolveAuthToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  let response = await fetch(path, { ...rest, headers });

  if (response.status === 401 && !skipAuth && memoryAuthMode === 'jwt' && memoryRefreshToken) {
    const refreshed = await tryRefreshJwt();
    if (refreshed && memoryAccessToken) {
      headers.set('Authorization', `Bearer ${memoryAccessToken}`);
      response = await fetch(path, { ...rest, headers });
    }
  }

  if (!response.ok) {
    let errorMsg = `Request failed (${response.status})`;
    let errorCode: string | undefined;
    try {
      const body = (await response.json()) as { error?: string; code?: string };
      if (body.error) errorMsg = body.error;
      if (body.code) errorCode = body.code;
    } catch {
      // ignore non-json errors
    }
    if (response.status === 401 && !skipAuth && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
    throw new ApiError(errorMsg, response.status, errorCode);
  }

  return (await response.json()) as T;
}

export async function apiFetchBlob(path: string): Promise<Blob> {
  const token = await resolveAuthToken();
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let res = await fetch(path, { headers });
  if (res.status === 401 && memoryAuthMode === 'jwt' && memoryRefreshToken) {
    const refreshed = await tryRefreshJwt();
    if (refreshed && memoryAccessToken) {
      headers.set('Authorization', `Bearer ${memoryAccessToken}`);
      res = await fetch(path, { headers });
    }
  }

  if (!res.ok) {
    let msg = 'Download failed.';
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new ApiError(msg, res.status);
  }

  return res.blob();
}

export async function apiDownloadBlob(path: string, filename: string): Promise<void> {
  const blob = await apiFetchBlob(path);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function clearAllSessionState() {
  if (memoryRefreshToken) {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: memoryRefreshToken }),
      });
    } catch {
      // ignore logout network errors
    }
  }
  await signOutFirebase();
  setSessionTokens(null, null, null);
}
