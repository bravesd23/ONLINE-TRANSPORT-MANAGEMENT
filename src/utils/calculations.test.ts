import { describe, expect, it } from 'vitest';
import {
  calculatePaymentSummary,
  derivePaymentStatus,
  formatCurrency,
  generateBookingNumber,
  normalizeMobileNumber,
  normalizeVehicleNumber,
  validateMobileNumber,
  validateNewPayment,
  validateVehicleNumber,
} from './calculations.ts';

describe('Balance and Payment Calculation Logic', () => {
  it('calculates Unpaid status when advance and payments are zero', () => {
    const summary = calculatePaymentSummary(25000, 0, []);
    expect(summary.totalFare).toBe(25000);
    expect(summary.advanceAmount).toBe(0);
    expect(summary.totalPaid).toBe(0);
    expect(summary.balanceAmount).toBe(25000);
    expect(summary.paymentStatus).toBe('Unpaid');
  });

  it('calculates Partially Paid status when advance and partial payments exist', () => {
    const summary = calculatePaymentSummary(18500, 5000, [3500, 2000]);
    expect(summary.laterPaymentsTotal).toBe(5500);
    expect(summary.totalPaid).toBe(10500);
    expect(summary.balanceAmount).toBe(8000);
    expect(summary.paymentStatus).toBe('Partially Paid');
  });

  it('calculates Fully Paid status when advance + payments equal total fare', () => {
    const summary = calculatePaymentSummary(12000.5, 4000.25, [5000, 3000.25]);
    expect(summary.totalPaid).toBe(12000.5);
    expect(summary.balanceAmount).toBe(0);
    expect(summary.paymentStatus).toBe('Fully Paid');
  });

  it('handles floating point decimal precision accurately', () => {
    const summary = calculatePaymentSummary(1000.1, 333.37, [333.37, 333.36]);
    expect(summary.totalPaid).toBe(1000.1);
    expect(summary.balanceAmount).toBe(0);
    expect(summary.paymentStatus).toBe('Fully Paid');
  });

  it('throws when advance + payments exceed total fare', () => {
    expect(() => calculatePaymentSummary(10000, 6000, [5000])).toThrow(
      'Total paid cannot exceed total fare.',
    );
  });

  it('throws when total fare is zero or negative', () => {
    expect(() => calculatePaymentSummary(0, 0, [])).toThrow(
      'Total fare must be greater than zero.',
    );
    expect(() => calculatePaymentSummary(-500, 0, [])).toThrow(
      'Total fare must be greater than zero.',
    );
  });

  it('blocks new payments exceeding remaining balance', () => {
    const result = validateNewPayment(5001, 5000);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.error).toContain('exceeds the remaining balance');
    }
  });

  it('allows exact remaining balance payment', () => {
    const result = validateNewPayment(4250.75, 4250.75);
    expect(result).toEqual({ valid: true, amount: 4250.75, newBalance: 0 });
  });

  it('blocks payments on already fully paid bookings', () => {
    const result = validateNewPayment(100, 0);
    expect(result.valid).toBe(false);
  });

  it('derives payment status accurately', () => {
    expect(derivePaymentStatus(1000, 0)).toBe('Unpaid');
    expect(derivePaymentStatus(1000, 1)).toBe('Partially Paid');
    expect(derivePaymentStatus(1000, 1000)).toBe('Fully Paid');
  });
});

describe('Vehicle, Mobile, and Formatting Validation', () => {
  it('validates and normalizes Indian vehicle registration numbers', () => {
    expect(normalizeVehicleNumber('od-02-ab-1234')).toBe('OD02AB1234');
    expect(validateVehicleNumber('OD02AB1234')).toBe(true);
    expect(validateVehicleNumber('MH 12 DE 1433')).toBe(true);
    expect(validateVehicleNumber('INVALID')).toBe(false);
  });

  it('validates and normalizes 10-digit mobile numbers', () => {
    expect(normalizeMobileNumber('+91 98765-43210')).toBe('9876543210');
    expect(validateMobileNumber('9876543210')).toBe(true);
    expect(validateMobileNumber('1234567890')).toBe(false);
    expect(validateMobileNumber('98765')).toBe(false);
  });

  it('generates formatted booking numbers and INR currency', () => {
    expect(generateBookingNumber(2026, 1)).toBe('VSM-2026-0001');
    expect(generateBookingNumber(2026, 42)).toBe('VSM-2026-0042');
    expect(formatCurrency(125000.5)).toBe('₹1,25,000.50');
  });
});
