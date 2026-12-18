import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { assets, organizations } from './schema';

// ============================================================================
// BODEGAS DE INVENTARIO (B2B — AUTORED TALLERES)
// ============================================================================

export const warehouses = pgTable('warehouses', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(), // ej. "Bodega Principal", "Mostrador Express"
  code: varchar('code', { length: 16 }).notNull(),
  isDefault: boolean('is_default').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// PUENTE ECOSISTEMA AUTORED GARAGE (B2C — AISLADO DEL TALLER)
// Regla de privacidad del ecosistema:
//   - Ningún taller (organization_id) puede consultar owner_* tables.
//   - La única intersección controlada entre Talleres (B2B) y Garage (B2C)
//     es la entidad neutra `assets` + `technical_records` (Capa 1 técnica).
// ============================================================================

export const garageExpenseCategoryEnum = pgEnum('garage_expense_category', [
  'FUEL',
  'TOLL_PARKING',
  'INSURANCE_PREMIUM',
  'MATRICULACION_RTV',
  'MAINTENANCE_EXTERNAL',
  'ACCESSORIES',
  'OTHER',
]);

export const garageDocumentTypeEnum = pgEnum('garage_document_type', [
  'MATRICULA',
  'RTV_CERTIFICADO',
  'POLIZA_SEGURO',
  'LICENCIA',
  'FACTURA_COMPRA',
  'OTRO',
]);

export const ownerAccounts = pgTable(
  'owner_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    fullName: text('full_name').notNull(),
    email: text('email').unique(),
    whatsappPhone: varchar('whatsapp_phone', { length: 20 }).notNull(),
    idNumber: varchar('id_number', { length: 13 }),
    city: text('city').default('Quito').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_owner_accounts_phone').on(table.whatsappPhone)]
);

/**
 * Un propietario (particular o empresa) puede vincular múltiples vehículos en Garage.
 * Al transferir/vender el auto, isActive pasa a false y sus gastos privados jamás pasan al comprador.
 */
export const ownerVehicles = pgTable('owner_vehicles', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerAccountId: uuid('owner_account_id')
    .references(() => ownerAccounts.id, { onDelete: 'cascade' })
    .notNull(),
  assetId: uuid('asset_id')
    .references(() => assets.id, { onDelete: 'cascade' })
    .notNull(),
  nickname: text('nickname'), // ej. "Camioneta de la finca", "Auto de María"
  // Último dígito de placa define mes obligatorio de Matriculación/RTV en Ecuador (1=Feb ... 0=Nov)
  rtvCalendarMonth: smallint('rtv_calendar_month'),
  isActive: boolean('is_active').default(true).notNull(),
  allowWorkshopHistorySync: boolean('allow_workshop_history_sync').default(true).notNull(),
  linkedAt: timestamp('linked_at', { withTimezone: true }).defaultNow().notNull(),
  unlinkedAt: timestamp('unlinked_at', { withTimezone: true }),
});

/** Gastos privados del dueño en Garage (invisibles para cualquier taller) */
export const ownerPrivateExpenses = pgTable('owner_private_expenses', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerAccountId: uuid('owner_account_id')
    .references(() => ownerAccounts.id, { onDelete: 'cascade' })
    .notNull(),
  assetId: uuid('asset_id')
    .references(() => assets.id, { onDelete: 'cascade' })
    .notNull(),
  category: garageExpenseCategoryEnum('category').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  odometerReading: integer('odometer_reading'),
  expenseDate: date('expense_date').notNull(),
  notes: text('notes'),
  receiptUrl: text('receipt_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

/** Bóveda privada de documentos (matrícula, póliza, RTV) del propietario */
export const ownerDocumentVault = pgTable('owner_document_vault', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerAccountId: uuid('owner_account_id')
    .references(() => ownerAccounts.id, { onDelete: 'cascade' })
    .notNull(),
  assetId: uuid('asset_id')
    .references(() => assets.id, { onDelete: 'cascade' })
    .notNull(),
  docType: garageDocumentTypeEnum('doc_type').notNull(),
  title: text('title').notNull(),
  fileUrl: text('file_url').notNull(),
  expiresOn: date('expires_on'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

/** Alertas de matriculación, RTV (AMT/ATM/EMOV), seguro y mantenimiento en Garage */
export const ownerAlerts = pgTable('owner_alerts', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerAccountId: uuid('owner_account_id')
    .references(() => ownerAccounts.id, { onDelete: 'cascade' })
    .notNull(),
  assetId: uuid('asset_id')
    .references(() => assets.id, { onDelete: 'cascade' })
    .notNull(),
  alertType: varchar('alert_type', { length: 32 }).notNull(), // RTV | MATRICULA | INSURANCE | MAINTENANCE
  title: text('title').notNull(),
  dueDate: date('due_date'),
  dueKm: integer('due_km'),
  isResolved: boolean('is_resolved').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// AUTENTICACIÓN, SESIONES Y ROLES (B2B TALLERES + B2C GARAGE)
// ============================================================================

export const userRoleEnum = pgEnum('user_role', [
  'WORKSHOP_OWNER',
  'WORKSHOP_ADVISOR',
  'WORKSHOP_TECHNICIAN',
  'GARAGE_OWNER',
]);

export const authUsers = pgTable(
  'auth_users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    fullName: text('full_name').notNull(),
    role: userRoleEnum('role').notNull(),
    organizationId: uuid('organization_id').references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    ownerAccountId: uuid('owner_account_id').references(() => ownerAccounts.id, {
      onDelete: 'cascade',
    }),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_auth_users_org').on(table.organizationId),
    index('idx_auth_users_owner').on(table.ownerAccountId),
  ]
);

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => authUsers.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_auth_sessions_user').on(table.userId)]
);