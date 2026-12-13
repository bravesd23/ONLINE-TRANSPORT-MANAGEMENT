export interface AuthUserScope {
  id: number;
  role: 'admin' | 'staff';
  canManageAll: boolean;
}

/**
 * All authenticated staff can view every booking, while only the booking creator
 * (matching bookings.createdBy), an administrator, or a user granted canManageAll
 * can edit, update, delete, or record payment modifications on that booking.
 */
export function canModifyBooking(user: AuthUserScope, createdBy: number): boolean {
  return user.role === 'admin' || user.canManageAll || createdBy === user.id;
}
