import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

/**
 * Application Users (Admin & Staff)
 * - Supports credential login (User ID + bcrypt password hash)
 * - Optional Firebase UID link for Google Sign-In admin authentication
 */
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').unique(),
    username: text('username').notNull().unique(),
    passwordHash: text('password_hash'),
    fullName: text('full_name').notNull(),
    mobile: text('mobile'),
    email: text('email'),
    role: text('role').notNull().default('staff'), // 'admin' | 'staff'
    canManageAll: boolean('can_manage_all').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(true),
    failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until'),
    lastLogin: timestamp('last_login'),
    createdBy: integer('created_by'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_users_username').on(table.username),
    index('idx_users_role').on(table.role),
  ],
);

/**
 * Refresh Tokens for JWT session rotation & revocation
 */
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_refresh_tokens_user_id').on(table.userId)],
);

/**
 * Vehicle Types managed by Admin (Truck, Car, Bus, Tempo, Pickup, Other)
 */
export const vehicleTypes = pgTable(
  'vehicle_types',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull().unique(),
    description: text('description'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_vehicle_types_active').on(table.isActive)],
);

/**
 * Core Vehicle Booking / Trip Records
 * - Uses soft delete (is_deleted) so financial records are never permanently lost
 */
export const bookings = pgTable(
  'bookings',
  {
    id: serial('id').primaryKey(),
    bookingNo: text('booking_no').notNull().unique(), // e.g. VSM-2026-0001
    bookingDate: timestamp('booking_date').defaultNow().notNull(),
    vehicleNumber: text('vehicle_number').notNull(), // e.g. OD02AB1234
    vehicleTypeId: integer('vehicle_type_id')
      .references(() => vehicleTypes.id)
      .notNull(),
    ownerName: text('owner_name').notNull(),
    ownerMobile: text('owner_mobile').notNull(),
    customerName: text('customer_name'),
    customerMobile: text('customer_mobile'),
    factoryName: text('factory_name'),
    materials: text('materials'),
    fromLocation: text('from_location').notNull(),
    toLocation: text('to_location').notNull(),
    tripDate: timestamp('trip_date').notNull(),
    totalFare: numeric('total_fare', { precision: 12, scale: 2 }).notNull(),
    advanceAmount: numeric('advance_amount', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    totalPaid: numeric('total_paid', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    balanceAmount: numeric('balance_amount', { precision: 12, scale: 2 }).notNull(),
    paymentStatus: text('payment_status').notNull().default('Unpaid'), // 'Unpaid' | 'Partially Paid' | 'Fully Paid'
    remarks: text('remarks'),
    createdBy: integer('created_by')
      .references(() => users.id)
      .notNull(),
    updatedBy: integer('updated_by').references(() => users.id),
    isDeleted: boolean('is_deleted').notNull().default(false),
    deletedAt: timestamp('deleted_at'),
    deletedBy: integer('deleted_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_bookings_booking_no').on(table.bookingNo),
    index('idx_bookings_vehicle_number').on(table.vehicleNumber),
    index('idx_bookings_owner_mobile').on(table.ownerMobile),
    index('idx_bookings_payment_status').on(table.paymentStatus),
    index('idx_bookings_trip_date').on(table.tripDate),
    index('idx_bookings_created_by').on(table.createdBy),
    index('idx_bookings_is_deleted').on(table.isDeleted),
  ],
);

/**
 * Shared Factory Names automatically collected from bookings for all staff
 */
export const factories = pgTable(
  'factories',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull().unique(),
    createdBy: integer('created_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_factories_name').on(table.name)],
);

/**
 * Shared Materials automatically collected from bookings for all staff
 */
export const materials = pgTable(
  'materials',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull().unique(),
    createdBy: integer('created_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_materials_name').on(table.name)],
);

/**
 * Payment Entries per Booking (supports multiple partial payments + soft delete)
 */
export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('booking_id')
      .references(() => bookings.id, { onDelete: 'cascade' })
      .notNull(),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    mode: text('mode').notNull(), // 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque'
    referenceNo: text('reference_no'),
    paidAt: timestamp('paid_at').defaultNow().notNull(),
    receivedBy: integer('received_by')
      .references(() => users.id)
      .notNull(),
    note: text('note'),
    isDeleted: boolean('is_deleted').notNull().default(false),
    deletedAt: timestamp('deleted_at'),
    deletedBy: integer('deleted_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_payments_booking_id').on(table.bookingId),
    index('idx_payments_paid_at').on(table.paidAt),
    index('idx_payments_received_by').on(table.receivedBy),
  ],
);

/**
 * Immutable Activity & Audit Log
 */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id),
    actorUsername: text('actor_username').notNull(),
    action: text('action').notNull(), // CREATE, UPDATE, DELETE, LOGIN, LOCKOUT, RESET_PASSWORD, CHANGE_PASSWORD, EXPORT
    entity: text('entity').notNull(), // booking, payment, user, vehicle_type, settings, auth, report
    entityId: text('entity_id'),
    oldValue: jsonb('old_value'),
    newValue: jsonb('new_value'),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_logs_entity').on(table.entity),
    index('idx_audit_logs_user_id').on(table.userId),
    index('idx_audit_logs_created_at').on(table.createdAt),
  ],
);

/**
 * Business & Currency Settings (single-row config managed by Admin)
 */
export const appSettings = pgTable('app_settings', {
  id: serial('id').primaryKey(),
  businessName: text('business_name').notNull().default('Vehicle Service Manager'),
  businessAddress: text('business_address').notNull().default(''),
  businessPhone: text('business_phone').notNull().default(''),
  logoUrl: text('logo_url').notNull().default(''),
  currencyCode: text('currency_code').notNull().default('INR'),
  currencySymbol: text('currency_symbol').notNull().default('₹'),
  currencyLocale: text('currency_locale').notNull().default('en-IN'),
  receiptFooter: text('receipt_footer')
    .notNull()
    .default('Thank you for your business. Subject to local jurisdiction.'),
  updatedBy: integer('updated_by').references(() => users.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ many }) => ({
  createdBookings: many(bookings, { relationName: 'bookingCreator' }),
  receivedPayments: many(payments, { relationName: 'paymentReceiver' }),
  refreshTokens: many(refreshTokens),
  auditLogs: many(auditLogs),
}));

export const vehicleTypesRelations = relations(vehicleTypes, ({ many }) => ({
  bookings: many(bookings),
}));

export const bookingsRelations = relations(bookings, ({ one, many }) => ({
  vehicleType: one(vehicleTypes, {
    fields: [bookings.vehicleTypeId],
    references: [vehicleTypes.id],
  }),
  creator: one(users, {
    fields: [bookings.createdBy],
    references: [users.id],
    relationName: 'bookingCreator',
  }),
  payments: many(payments),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  booking: one(bookings, {
    fields: [payments.bookingId],
    references: [bookings.id],
  }),
  receiver: one(users, {
    fields: [payments.receivedBy],
    references: [users.id],
    relationName: 'paymentReceiver',
  }),
}));
