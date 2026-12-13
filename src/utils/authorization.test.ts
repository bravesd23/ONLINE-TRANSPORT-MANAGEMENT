import { describe, expect, it } from 'vitest';
import { canModifyBooking } from './authorization.ts';

describe('canModifyBooking authorization rule', () => {
  it('allows staff to modify bookings they created', () => {
    expect(canModifyBooking({ id: 7, role: 'staff', canManageAll: false }, 7)).toBe(true);
  });

  it('blocks staff from modifying bookings created by other staff', () => {
    expect(canModifyBooking({ id: 7, role: 'staff', canManageAll: false }, 12)).toBe(false);
  });

  it('allows staff with canManageAll permission to modify all bookings', () => {
    expect(canModifyBooking({ id: 7, role: 'staff', canManageAll: true }, 12)).toBe(true);
  });

  it('allows administrators to view, edit, and delete all staff bookings', () => {
    expect(canModifyBooking({ id: 1, role: 'admin', canManageAll: false }, 12)).toBe(true);
  });
});
