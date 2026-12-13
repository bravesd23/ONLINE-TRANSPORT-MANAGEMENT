export type PaymentStatus = 'Unpaid' | 'Partially Paid' | 'Fully Paid';

export interface PaymentSummary {
  totalFare: number;
  advanceAmount: number;
  laterPaymentsTotal: number;
  totalPaid: number;
  balanceAmount: number;
  paymentStatus: PaymentStatus;
}

export interface CurrencyConfig {
  currencyCode: string;
  currencySymbol: string;
  currencyLocale: string;
}

const INDIAN_VEHICLE_REGEX = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/;
const MOBILE_10_DIGIT_REGEX = /^[6-9][0-9]{9}$/;

/**
 * Round to 2 decimal places using integer paisa arithmetic to eliminate floating-point drift.
 */
export function roundCurrency(value: number | string): number {
  const num = typeof value === 'string' ? Number.parseFloat(value) : value;
  if (!Number.isFinite(num)) {
    throw new Error('Invalid monetary amount.');
  }
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Derive payment status from total fare and total paid.
 */
export function derivePaymentStatus(totalFare: number, totalPaid: number): PaymentStatus {
  const fareCents = Math.round(roundCurrency(totalFare) * 100);
  const paidCents = Math.round(roundCurrency(totalPaid) * 100);

  if (paidCents <= 0) {
    return 'Unpaid';
  }
  if (paidCents >= fareCents) {
    return 'Fully Paid';
  }
  return 'Partially Paid';
}

/**
 * Compute full fare, total paid, balance, and status for a booking.
 * Balance = Total Fare - Total Paid, where Total Paid = Advance + all later payments.
 */
export function calculatePaymentSummary(
  totalFareInput: number | string,
  advanceInput: number | string = 0,
  laterPayments: Array<number | string> = [],
): PaymentSummary {
  const totalFare = roundCurrency(totalFareInput);
  const advanceAmount = roundCurrency(advanceInput);

  if (totalFare <= 0) {
    throw new Error('Total fare must be greater than zero.');
  }
  if (advanceAmount < 0) {
    throw new Error('Advance amount cannot be negative.');
  }

  let laterCents = 0;
  for (const p of laterPayments) {
    const val = roundCurrency(p);
    if (val <= 0) {
      throw new Error('Each payment entry must be greater than zero.');
    }
    laterCents += Math.round(val * 100);
  }

  const fareCents = Math.round(totalFare * 100);
  const advanceCents = Math.round(advanceAmount * 100);
  const totalPaidCents = advanceCents + laterCents;

  if (totalPaidCents > fareCents) {
    throw new Error('Total paid cannot exceed total fare.');
  }

  const laterPaymentsTotal = laterCents / 100;
  const totalPaid = totalPaidCents / 100;
  const balanceAmount = (fareCents - totalPaidCents) / 100;
  const paymentStatus = derivePaymentStatus(totalFare, totalPaid);

  return {
    totalFare,
    advanceAmount,
    laterPaymentsTotal,
    totalPaid,
    balanceAmount,
    paymentStatus,
  };
}

/**
 * Validate a proposed payment against remaining balance before persisting.
 */
export function validateNewPayment(
  newPaymentAmount: number | string,
  currentBalance: number | string,
): { valid: true; amount: number; newBalance: number } | { valid: false; error: string } {
  let amount: number;
  let balance: number;

  try {
    amount = roundCurrency(newPaymentAmount);
    balance = roundCurrency(currentBalance);
  } catch {
    return { valid: false, error: 'Payment amount must be a valid number.' };
  }

  if (amount <= 0) {
    return { valid: false, error: 'Payment amount must be greater than zero.' };
  }

  const amountCents = Math.round(amount * 100);
  const balanceCents = Math.round(balance * 100);

  if (balanceCents <= 0) {
    return { valid: false, error: 'This booking is already fully paid.' };
  }

  if (amountCents > balanceCents) {
    return {
      valid: false,
      error: `Payment of ${amount.toFixed(2)} exceeds the remaining balance of ${balance.toFixed(2)}.`,
    };
  }

  return {
    valid: true,
    amount,
    newBalance: (balanceCents - amountCents) / 100,
  };
}

/**
 * Normalize and validate Indian vehicle registration number (e.g., OD02AB1234, MH12DE1433).
 */
export function normalizeVehicleNumber(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function validateVehicleNumber(raw: string): boolean {
  const normalized = normalizeVehicleNumber(raw);
  return INDIAN_VEHICLE_REGEX.test(normalized);
}

/**
 * Normalize and validate 10-digit mobile number.
 */
export function normalizeMobileNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function validateMobileNumber(raw: string): boolean {
  const normalized = normalizeMobileNumber(raw);
  return MOBILE_10_DIGIT_REGEX.test(normalized);
}

/**
 * Generate sequential booking code: VSM-YYYY-0001
 */
export function generateBookingNumber(year: number, sequenceNumber: number): string {
  const padded = String(sequenceNumber).padStart(4, '0');
  return `VSM-${year}-${padded}`;
}

/**
 * Format currency using configurable symbol and locale (defaults to INR ₹ en-IN).
 */
export function formatCurrency(
  amount: number | string,
  config: Partial<CurrencyConfig> = {},
): string {
  const num = typeof amount === 'string' ? Number.parseFloat(amount) : amount;
  const safeNum = Number.isFinite(num) ? num : 0;
  const symbol = config.currencySymbol ?? '₹';
  const locale = config.currencyLocale ?? 'en-IN';

  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeNum);

  return `${symbol}${formatted}`;
}
