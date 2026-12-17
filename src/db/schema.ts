import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// ============================================================================
// ENUMS DE DOMINIO (ECUADOR — FASES 1, 2 Y 3)
// ============================================================================

export const workflowModeEnum = pgEnum('workflow_mode', [
  'EXPRESS',
  'DIAGNOSTIC',
  'BENCH_COMPONENT',
  'STAGE_PIPELINE',
]);

export const assetTypeEnum = pgEnum('asset_type', [
  'VEHICLE_LIGHT',
  'VEHICLE_HEAVY',
  'MOTORCYCLE',
  'MACHINERY',
  'STANDALONE_PART',
]);

export const usageUnitEnum = pgEnum('usage_unit', ['KM', 'MILES', 'ENGINE_HOURS', 'NONE']);

export const workOrderStatusEnum = pgEnum('work_order_status', [
  'RECEIVED',
  'INSPECTING',
  'AWAITING_APPROVAL',
  'IN_PROGRESS',
  'READY_FOR_PICKUP',
  'DELIVERED',
  'CANCELLED',
]);

export const trafficLightEnum = pgEnum('traffic_light', ['GREEN', 'YELLOW', 'RED']);

export const partOriginEnum = pgEnum('part_origin', [
  'WORKSHOP_STOCK',
  'THIRD_PARTY_BOUGHT',
  'CUSTOMER_SUPPLIED',
]);

export const approvalStateEnum = pgEnum('approval_state', ['PENDING', 'APPROVED', 'REJECTED']);

export const subOrderStatusEnum = pgEnum('sub_order_status', [
  'SENT',
  'RECEIVED_BY_PARTNER',
  'IN_PROGRESS',
  'READY',
  'RETURNED',
  'SETTLED',
]);

export const paymentMethodEnum = pgEnum('payment_method', [
  'CASH',
  'BANK_TRANSFER',
  'DEUNA',
  'CARD',
  'CREDIT_ACCOUNT',
]);

export const billingDocTypeEnum = pgEnum('billing_doc_type', [
  'PROFORMA',
  'INTERNAL_RECEIPT',
  'SRI_ELECTRONIC_INVOICE',
]);

export const taxRegimeEnum = pgEnum('tax_regime', [
  'GENERAL',
  'RIMPE_EMPRENDEDOR',
  'RIMPE_NEGOCIO_POPULAR',
]);

export const inventoryMovementTypeEnum = pgEnum('inventory_movement_type', [
  'PURCHASE_IN',
  'WORK_ORDER_OUT',
  'RETURN_IN',
  'MANUAL_ADJUSTMENT',
]);

export const rfqStatusEnum = pgEnum('rfq_status', ['OPEN', 'COMPARING', 'AWARDED', 'CANCELLED']);

export const partQualityEnum = pgEnum('part_quality', ['OEM_ORIGINAL', 'AFTERMARKET_AAA', 'USED_VERIFIED']);

export const claimStatusEnum = pgEnum('claim_status', [
  'REPORTED',
  'INSPECTION_PENDING',
  'APPROVED_BY_INSURER',
  'IN_REPAIR',
  'LIQUIDATED',
]);

// ============================================================================
// 1. ORGANIZACIONES (TALLERES + PERFIL RED PÚBLICA VERIFICADA + CONFIG SRI)
// ============================================================================

export const organizations = pgTable('organizations', {
  id: uuid('id').defaultRandom().primaryKey(),
  tradeName: text('trade_name').notNull(),
  legalName: text('legal_name'),
  ruc: varchar('ruc', { length: 13 }),
  taxRegime: taxRegimeEnum('tax_regime').default('RIMPE_EMPRENDEDOR').notNull(),
  sriEstablishmentCode: varchar('sri_establishment_code', { length: 3 }).default('001').notNull(),
  sriEmissionPointCode: varchar('sri_emission_point_code', { length: 3 }).default('001').notNull(),
  city: text('city').default('Quito').notNull(),
  sector: text('sector'),
  address: text('address'),
  whatsappPhone: varchar('whatsapp_phone', { length: 20 }).notNull(),
  defaultWorkflow: workflowModeEnum('default_workflow').default('DIAGNOSTIC').notNull(),
  defaultUsageUnit: usageUnitEnum('default_usage_unit').default('KM').notNull(),
  specialties: text('specialties').array().default([]).notNull(),
  capabilities: jsonb('capabilities')
    .$type<{
      subOrders: boolean;
      benchParts: boolean;
      stagePipeline: boolean;
      inventory: boolean;
      fleets: boolean;
      partsRfq: boolean;
      insurance: boolean;
      sriBilling: boolean;
      privateLibrary: boolean;
    }>()
    .notNull(),
  // Red pública / Directorio de talleres verificados
  isPublicListed: boolean('is_public_listed').default(false).notNull(),
  isVerified: boolean('is_verified').default(false).notNull(),
  acceptsSubOrders: boolean('accepts_sub_orders').default(true).notNull(),
  avgResponseMinutes: integer('avg_response_minutes').default(30).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// 2. FLOTAS, CLIENTES Y ACTIVOS (VEHÍCULOS POR PLACA + VIN + PIEZAS EN MESÓN)
// ============================================================================

export const fleetAccounts = pgTable('fleet_accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  companyName: text('company_name').notNull(),
  ruc: varchar('ruc', { length: 13 }),
  managerName: text('manager_name').notNull(),
  managerWhatsapp: varchar('manager_whatsapp', { length: 20 }).notNull(),
  creditDays: smallint('credit_days').default(15).notNull(),
  portalToken: uuid('portal_token').defaultRandom().unique().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    fleetAccountId: uuid('fleet_account_id').references(() => fleetAccounts.id, {
      onDelete: 'set null',
    }),
    fullName: text('full_name').notNull(),
    idNumber: varchar('id_number', { length: 13 }),
    whatsappPhone: varchar('whatsapp_phone', { length: 20 }).notNull(),
    email: text('email'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_customers_org_phone').on(table.organizationId, table.whatsappPhone)]
);

export const assets = pgTable(
  'assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    assetType: assetTypeEnum('asset_type').default('VEHICLE_LIGHT').notNull(),
    plateNormalized: varchar('plate_normalized', { length: 16 }),
    plateDisplay: varchar('plate_display', { length: 20 }),
    vin: varchar('vin', { length: 32 }),
    brand: text('brand').notNull(),
    model: text('model').notNull(),
    year: smallint('year'),
    fuelType: text('fuel_type'),
    color: text('color'),
    componentCategory: text('component_category'),
    componentSerial: text('component_serial'),
    passportToken: uuid('passport_token').defaultRandom().unique().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_assets_plate').on(table.plateNormalized),
    index('idx_assets_vin').on(table.vin),
  ]
);

export const assetOwnerships = pgTable('asset_ownerships', {
  id: uuid('id').defaultRandom().primaryKey(),
  assetId: uuid('asset_id')
    .references(() => assets.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: uuid('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  fleetAccountId: uuid('fleet_account_id').references(() => fleetAccounts.id, {
    onDelete: 'set null',
  }),
  organizationId: uuid('organization_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  isCurrent: boolean('is_current').default(true).notNull(),
  validFrom: timestamp('valid_from', { withTimezone: true }).defaultNow().notNull(),
  validTo: timestamp('valid_to', { withTimezone: true }),
});

// ============================================================================
// 3. ÓRDENES DE TRABAJO + 3 CAPAS DE PRIVACIDAD
// ============================================================================

export const workOrders = pgTable(
  'work_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    orderNumber: varchar('order_number', { length: 24 }).notNull(),
    assetId: uuid('asset_id')
      .references(() => assets.id)
      .notNull(),
    customerId: uuid('customer_id')
      .references(() => customers.id)
      .notNull(),
    fleetAccountId: uuid('fleet_account_id').references(() => fleetAccounts.id, {
      onDelete: 'set null',
    }),
    workflowMode: workflowModeEnum('workflow_mode').notNull(),
    status: workOrderStatusEnum('status').default('RECEIVED').notNull(),
    stageName: text('stage_name'),
    usageReading: integer('usage_reading'),
    usageUnit: usageUnitEnum('usage_unit').default('KM').notNull(),
    fuelLevelPct: smallint('fuel_level_pct'),
    assignedTechnician: text('assigned_technician'),
    clientShareToken: uuid('client_share_token').defaultRandom().unique().notNull(),
    nextServiceDate: date('next_service_date'),
    nextServiceKm: integer('next_service_km'),
    createdOfflineAt: timestamp('created_offline_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_org_order_number').on(table.organizationId, table.orderNumber)]
);

// CAPA 1: Técnica (compartible en Pasaporte Vehicular — jamás precios)
export const technicalRecords = pgTable('technical_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  workOrderId: uuid('work_order_id')
    .references(() => workOrders.id, { onDelete: 'cascade' })
    .unique()
    .notNull(),
  assetId: uuid('asset_id')
    .references(() => assets.id)
    .notNull(),
  organizationId: uuid('organization_id')
    .references(() => organizations.id)
    .notNull(),
  customerComplaint: text('customer_complaint'),
  technicalDiagnosis: text('technical_diagnosis'),
  voiceTranscriptRaw: text('voice_transcript_raw'),
  dtcCodes: text('dtc_codes').array().default([]).notNull(),
  receptionPhotos: jsonb('reception_photos').default([]).notNull(),
  shareInPassport: boolean('share_in_passport').default(true).notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const inspectionItems = pgTable('inspection_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  technicalRecordId: uuid('technical_record_id')
    .references(() => technicalRecords.id, { onDelete: 'cascade' })
    .notNull(),
  catalogCode: varchar('catalog_code', { length: 64 }),
  label: text('label').notNull(),
  systemGroup: text('system_group').notNull(),
  condition: trafficLightEnum('condition').default('GREEN').notNull(),
  findingNote: text('finding_note'),
  photoUrl: text('photo_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// 4. INVENTARIO CON KARDEX INTELIGENTE (SOLO DESCUENTA WORKSHOP_STOCK)
// ============================================================================

export const inventoryItems = pgTable(
  'inventory_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    sku: varchar('sku', { length: 48 }).notNull(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    brand: text('brand'),
    compatibleModels: text('compatible_models'),
    unit: varchar('unit', { length: 16 }).default('UND').notNull(),
    stockOnHand: numeric('stock_on_hand', { precision: 10, scale: 2 }).default('0').notNull(),
    minStockAlert: numeric('min_stock_alert', { precision: 10, scale: 2 }).default('2').notNull(),
    averageCost: numeric('average_cost', { precision: 12, scale: 2 }).default('0').notNull(),
    salePrice: numeric('sale_price', { precision: 12, scale: 2 }).default('0').notNull(),
    defaultWarrantyMonths: smallint('default_warranty_months').default(6).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_inventory_org_sku').on(table.organizationId, table.sku)]
);

// CAPA 2A: Comercial Cliente
export const commercialLineItems = pgTable('commercial_line_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  workOrderId: uuid('work_order_id')
    .references(() => workOrders.id, { onDelete: 'cascade' })
    .notNull(),
  organizationId: uuid('organization_id')
    .references(() => organizations.id)
    .notNull(),
  catalogCode: varchar('catalog_code', { length: 64 }),
  lineType: varchar('line_type', { length: 24 }).notNull(), // LABOR | PART | SUBCONTRACT_RESALE
  description: text('description').notNull(),
  partOrigin: partOriginEnum('part_origin'),
  inventoryItemId: uuid('inventory_item_id').references(() => inventoryItems.id, {
    onDelete: 'set null',
  }),
  stockDeducted: boolean('stock_deducted').default(false).notNull(),
  warrantyMonths: smallint('warranty_months').default(0).notNull(),
  quantity: numeric('quantity', { precision: 10, scale: 2 }).default('1').notNull(),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).default('0').notNull(),
  approvalState: approvalStateEnum('approval_state').default('PENDING').notNull(),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  linkedSubOrderId: uuid('linked_sub_order_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const inventoryMovements = pgTable('inventory_movements', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  inventoryItemId: uuid('inventory_item_id')
    .references(() => inventoryItems.id, { onDelete: 'cascade' })
    .notNull(),
  workOrderId: uuid('work_order_id').references(() => workOrders.id, { onDelete: 'set null' }),
  commercialLineId: uuid('commercial_line_id').references(() => commercialLineItems.id, {
    onDelete: 'set null',
  }),
  movementType: inventoryMovementTypeEnum('movement_type').notNull(),
  quantityDelta: numeric('quantity_delta', { precision: 10, scale: 2 }).notNull(),
  balanceAfter: numeric('balance_after', { precision: 10, scale: 2 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 12, scale: 2 }).default('0').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  workOrderId: uuid('work_order_id')
    .references(() => workOrders.id, { onDelete: 'cascade' })
    .notNull(),
  organizationId: uuid('organization_id')
    .references(() => organizations.id)
    .notNull(),
  payerType: varchar('payer_type', { length: 16 }).default('CUSTOMER').notNull(), // CUSTOMER | INSURER | FLEET
  method: paymentMethodEnum('method').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  referenceCode: text('reference_code'),
  receiptPhotoUrl: text('receipt_photo_url'),
  paidAt: timestamp('paid_at', { withTimezone: true }).defaultNow().notNull(),
});

// Facturación electrónica SRI desacoplada
export const billingDocuments = pgTable('billing_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  workOrderId: uuid('work_order_id')
    .references(() => workOrders.id, { onDelete: 'cascade' })
    .notNull(),
  organizationId: uuid('organization_id')
    .references(() => organizations.id)
    .notNull(),
  docType: billingDocTypeEnum('doc_type').default('INTERNAL_RECEIPT').notNull(),
  buyerName: text('buyer_name').notNull(),
  buyerIdNumber: varchar('buyer_id_number', { length: 13 }).notNull(),
  sequenceNumber: varchar('sequence_number', { length: 20 }).notNull(),
  subtotalZeroTax: numeric('subtotal_zero_tax', { precision: 12, scale: 2 }).default('0').notNull(),
  subtotalTaxed: numeric('subtotal_taxed', { precision: 12, scale: 2 }).default('0').notNull(),
  taxRate: numeric('tax_rate', { precision: 5, scale: 4 }).default('0.1500').notNull(),
  taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).default('0').notNull(),
  total: numeric('total', { precision: 12, scale: 2 }).notNull(),
  sriAccessKey: varchar('sri_access_key', { length: 49 }),
  sriAuthorizationNumber: varchar('sri_authorization_number', { length: 49 }),
  sriStatus: varchar('sri_status', { length: 24 }).default('INTERNAL_ONLY').notNull(),
  sriLegend: text('sri_legend'),
  issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
});

// CAPA 2B: Subórdenes Inter-Taller (Guest Link + Privacidad Bidireccional)
export const subWorkOrders = pgTable('sub_work_orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  workOrderId: uuid('work_order_id')
    .references(() => workOrders.id, { onDelete: 'cascade' })
    .notNull(),
  originOrgId: uuid('origin_org_id')
    .references(() => organizations.id)
    .notNull(),
  partnerOrgId: uuid('partner_org_id').references(() => organizations.id),
  partnerName: text('partner_name').notNull(),
  partnerWhatsapp: varchar('partner_whatsapp', { length: 20 }).notNull(),
  guestToken: uuid('guest_token').defaultRandom().unique().notNull(),
  hideCustomerIdentity: boolean('hide_customer_identity').default(true).notNull(),
  technicalBrief: text('technical_brief').notNull(),
  componentDescription: text('component_description').notNull(),
  originPhotos: jsonb('origin_photos').default([]).notNull(),
  partnerReport: text('partner_report'),
  partnerPhotos: jsonb('partner_photos').default([]).notNull(),
  partnerCost: numeric('partner_cost', { precision: 12, scale: 2 }),
  status: subOrderStatusEnum('status').default('SENT').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// CAPA 3: Privada Interna del Taller
export const internalOrderLedger = pgTable('internal_order_ledger', {
  id: uuid('id').defaultRandom().primaryKey(),
  workOrderId: uuid('work_order_id')
    .references(() => workOrders.id, { onDelete: 'cascade' })
    .unique()
    .notNull(),
  organizationId: uuid('organization_id')
    .references(() => organizations.id)
    .notNull(),
  partsActualCost: numeric('parts_actual_cost', { precision: 12, scale: 2 }).default('0').notNull(),
  privateNotes: text('private_notes'),
  supplierNotes: text('supplier_notes'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// 5. COTIZACIONES CON ALMACENES DE REPUESTOS (RFQ + COMPARADOR)
// ============================================================================

export const partsQuoteRequests = pgTable('parts_quote_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  workOrderId: uuid('work_order_id')
    .references(() => workOrders.id, { onDelete: 'cascade' })
    .notNull(),
  partDescription: text('part_description').notNull(),
  oemCode: varchar('oem_code', { length: 64 }),
  quantity: smallint('quantity').default(1).notNull(),
  vehicleReference: text('vehicle_reference').notNull(),
  status: rfqStatusEnum('status').default('OPEN').notNull(),
  awardedOfferId: uuid('awarded_offer_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const partsQuoteOffers = pgTable('parts_quote_offers', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id')
    .references(() => partsQuoteRequests.id, { onDelete: 'cascade' })
    .notNull(),
  supplierName: text('supplier_name').notNull(),
  supplierCity: text('supplier_city').default('Quito').notNull(),
  supplierWhatsapp: varchar('supplier_whatsapp', { length: 20 }).notNull(),
  brandOffered: text('brand_offered').notNull(),
  quality: partQualityEnum('quality').default('AFTERMARKET_AAA').notNull(),
  unitCost: numeric('unit_cost', { precision: 12, scale: 2 }).notNull(),
  deliveryHours: smallint('delivery_hours').default(2).notNull(),
  warrantyMonths: smallint('warranty_months').default(6).notNull(),
  inStock: boolean('in_stock').default(true).notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// 6. FLUJO DE ASEGURADORAS Y SINIESTROS (ENDEREZADA / PINTURA)
// ============================================================================

export const insuranceClaims = pgTable('insurance_claims', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  workOrderId: uuid('work_order_id')
    .references(() => workOrders.id, { onDelete: 'cascade' })
    .unique()
    .notNull(),
  insurerName: text('insurer_name').notNull(),
  policyNumber: varchar('policy_number', { length: 48 }).notNull(),
  claimNumber: varchar('claim_number', { length: 48 }).notNull(),
  adjusterName: text('adjuster_name'),
  adjusterPhone: varchar('adjuster_phone', { length: 20 }),
  status: claimStatusEnum('status').default('REPORTED').notNull(),
  approvedBudget: numeric('approved_budget', { precision: 12, scale: 2 }).default('0').notNull(),
  deductibleAmount: numeric('deductible_amount', { precision: 12, scale: 2 }).default('0').notNull(),
  insurerPaysAmount: numeric('insurer_pays_amount', { precision: 12, scale: 2 }).default('0').notNull(),
  affectedPanels: text('affected_panels').array().default([]).notNull(),
  notes: text('notes'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// 7. BIBLIOTECA TÉCNICA PRIVADA POR TALLER
// ============================================================================

export const privateTechnicalLibrary = pgTable('private_technical_library', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  vehicleTag: text('vehicle_tag').notNull(),
  category: text('category').notNull(),
  fileUrl: text('file_url'),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  
});

export * from './garage-schema';