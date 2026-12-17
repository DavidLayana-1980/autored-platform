-- ============================================================================
-- AutoRed — Esquema PostgreSQL Definitivo (Ecuador / Fase 1 + Base Escalable)
-- Arquitectura de 3 Capas de Privacidad + Activos Vehiculares/Piezas + RLS
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- ENUMS DE DOMINIO
-- ----------------------------------------------------------------------------

CREATE TYPE workflow_mode AS ENUM (
  'EXPRESS',         -- Lubricadora, tecnicentro, vulcanizadora, lavadora
  'DIAGNOSTIC',      -- Mecánica general, diésel, electrónica, motos
  'BENCH_COMPONENT', -- Rectificadora, laboratorio inyección, turbos, ECUs (piezas sueltas)
  'STAGE_PIPELINE'   -- Enderezada y pintura, reconstrucciones largas
);

CREATE TYPE asset_type AS ENUM (
  'VEHICLE_LIGHT',
  'VEHICLE_HEAVY',
  'MOTORCYCLE',
  'MACHINERY',
  'STANDALONE_PART'
);

CREATE TYPE usage_unit AS ENUM ('KM', 'MILES', 'ENGINE_HOURS', 'NONE');

CREATE TYPE work_order_status AS ENUM (
  'RECEIVED',
  'INSPECTING',
  'AWAITING_APPROVAL',
  'IN_PROGRESS',
  'READY_FOR_PICKUP',
  'DELIVERED',
  'CANCELLED'
);

CREATE TYPE traffic_light AS ENUM ('GREEN', 'YELLOW', 'RED');

CREATE TYPE part_origin AS ENUM (
  'WORKSHOP_STOCK',     -- Repuesto del taller (con garantía)
  'THIRD_PARTY_BOUGHT', -- Comprado por taller a tercero (con garantía)
  'CUSTOMER_SUPPLIED'   -- Traído por el cliente (sin garantía sobre pieza)
);

CREATE TYPE approval_state AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TYPE sub_order_status AS ENUM (
  'SENT',
  'RECEIVED_BY_PARTNER',
  'IN_PROGRESS',
  'READY',
  'RETURNED',
  'SETTLED'
);

CREATE TYPE payment_method AS ENUM (
  'CASH',
  'BANK_TRANSFER',
  'DEUNA',
  'CARD',
  'CREDIT_ACCOUNT'
);

CREATE TYPE billing_doc_type AS ENUM (
  'PROFORMA',
  'INTERNAL_RECEIPT',
  'SRI_ELECTRONIC_INVOICE' -- Desacoplado para integración API Fase 2
);

-- ----------------------------------------------------------------------------
-- 1. ORGANIZACIONES (TALLERES) Y PERFILES CONFIGURABLES
-- ----------------------------------------------------------------------------

CREATE TABLE organizations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_name          TEXT NOT NULL,
  legal_name          TEXT,
  ruc                 VARCHAR(13),
  city                TEXT NOT NULL DEFAULT 'Quito',
  whatsapp_phone      VARCHAR(20) NOT NULL,
  default_workflow    workflow_mode NOT NULL DEFAULT 'DIAGNOSTIC',
  default_usage_unit  usage_unit NOT NULL DEFAULT 'KM',
  specialties         TEXT[] NOT NULL DEFAULT '{}',
  capabilities        JSONB NOT NULL DEFAULT '{
    "subOrders": true,
    "benchParts": false,
    "stagePipeline": false,
    "inventoryLight": false,
    "sriIntegration": false,
    "privateLibrary": true
  }'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. CLIENTES Y ACTIVOS (VEHÍCULOS POR PLACA + VIN PROGRESIVO + PIEZAS SUELTAS)
-- ----------------------------------------------------------------------------

CREATE TABLE customers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  full_name           TEXT NOT NULL,
  id_number           VARCHAR(13),
  whatsapp_phone      VARCHAR(20) NOT NULL,
  email               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_customers_org_phone ON customers(organization_id, whatsapp_phone);

CREATE TABLE assets (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_type          asset_type NOT NULL DEFAULT 'VEHICLE_LIGHT',
  plate_normalized    VARCHAR(16),
  plate_display       VARCHAR(20),
  vin                 VARCHAR(32),
  brand               TEXT NOT NULL,
  model               TEXT NOT NULL,
  year                SMALLINT,
  fuel_type           TEXT,
  color               TEXT,
  component_category  TEXT,
  component_serial    TEXT,
  passport_token      UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_assets_plate_nonnull
  ON assets(plate_normalized)
  WHERE plate_normalized IS NOT NULL;

CREATE UNIQUE INDEX uq_assets_vin_nonnull
  ON assets(vin)
  WHERE vin IS NOT NULL;

CREATE TABLE asset_ownerships (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id            UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  customer_id         UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  is_current          BOOLEAN NOT NULL DEFAULT TRUE,
  valid_from          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_to            TIMESTAMPTZ
);

-- ----------------------------------------------------------------------------
-- 3. ÓRDENES DE TRABAJO (CABECERA OPERATIVA)
-- ----------------------------------------------------------------------------

CREATE TABLE work_orders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_number        VARCHAR(24) NOT NULL,
  asset_id            UUID NOT NULL REFERENCES assets(id),
  customer_id         UUID NOT NULL REFERENCES customers(id),
  workflow_mode       workflow_mode NOT NULL,
  status              work_order_status NOT NULL DEFAULT 'RECEIVED',
  stage_name          TEXT,
  usage_reading       INTEGER,
  usage_unit          usage_unit NOT NULL DEFAULT 'KM',
  fuel_level_pct      SMALLINT,
  assigned_technician TEXT,
  client_share_token  UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  next_service_date   DATE,
  next_service_km     INTEGER,
  created_offline_at  TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, order_number)
);

-- ----------------------------------------------------------------------------
-- CAPA 1: CAPA TÉCNICA (COMPARTIBLE CON PASAPORTE VEHICULAR — CERO PRECIOS)
-- ----------------------------------------------------------------------------

CREATE TABLE technical_records (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id       UUID NOT NULL UNIQUE REFERENCES work_orders(id) ON DELETE CASCADE,
  asset_id            UUID NOT NULL REFERENCES assets(id),
  organization_id     UUID NOT NULL REFERENCES organizations(id),
  customer_complaint  TEXT,
  technical_diagnosis TEXT,
  dtc_codes           TEXT[] NOT NULL DEFAULT '{}',
  reception_photos    JSONB NOT NULL DEFAULT '[]'::jsonb,
  share_in_passport   BOOLEAN NOT NULL DEFAULT TRUE,
  completed_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE inspection_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  technical_record_id UUID NOT NULL REFERENCES technical_records(id) ON DELETE CASCADE,
  catalog_code        VARCHAR(64),
  label               TEXT NOT NULL,
  system_group        TEXT NOT NULL,
  condition           traffic_light NOT NULL DEFAULT 'GREEN',
  finding_note        TEXT,
  photo_url           TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- CAPA 2A: COMERCIAL TALLER A <-> CLIENTE
-- ----------------------------------------------------------------------------

CREATE TABLE commercial_line_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id       UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  organization_id     UUID NOT NULL REFERENCES organizations(id),
  catalog_code        VARCHAR(64),
  line_type           VARCHAR(16) NOT NULL CHECK (line_type IN ('LABOR', 'PART', 'SUBCONTRACT_RESALE')),
  description         TEXT NOT NULL,
  part_origin         part_origin,
  warranty_months     SMALLINT NOT NULL DEFAULT 0,
  quantity            NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit_price          NUMERIC(12,2) NOT NULL DEFAULT 0,
  approval_state      approval_state NOT NULL DEFAULT 'PENDING',
  approved_at         TIMESTAMPTZ,
  linked_sub_order_id UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE payments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id       UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  organization_id     UUID NOT NULL REFERENCES organizations(id),
  method              payment_method NOT NULL,
  amount              NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  reference_code      TEXT,
  receipt_photo_url   TEXT,
  paid_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE billing_documents (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id       UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  organization_id     UUID NOT NULL REFERENCES organizations(id),
  doc_type            billing_doc_type NOT NULL DEFAULT 'INTERNAL_RECEIPT',
  sequence_number     VARCHAR(32),
  subtotal            NUMERIC(12,2) NOT NULL,
  tax_rate            NUMERIC(5,4) NOT NULL DEFAULT 0.1500,
  tax_amount          NUMERIC(12,2) NOT NULL DEFAULT 0,
  total               NUMERIC(12,2) NOT NULL,
  sri_access_key      VARCHAR(49),
  sri_status          VARCHAR(24),
  issued_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- CAPA 2B: SUBÓRDENES INTER-TALLER (PRIVACIDAD BIDIRECCIONAL + GUEST LINK)
-- ----------------------------------------------------------------------------

CREATE TABLE sub_work_orders (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id           UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  origin_org_id           UUID NOT NULL REFERENCES organizations(id),
  partner_org_id          UUID REFERENCES organizations(id),
  partner_name            TEXT NOT NULL,
  partner_whatsapp        VARCHAR(20) NOT NULL,
  guest_token             UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  hide_customer_identity  BOOLEAN NOT NULL DEFAULT TRUE,
  technical_brief         TEXT NOT NULL,
  component_description   TEXT NOT NULL,
  origin_photos           JSONB NOT NULL DEFAULT '[]'::jsonb,
  partner_report          TEXT,
  partner_photos          JSONB NOT NULL DEFAULT '[]'::jsonb,
  partner_cost            NUMERIC(12,2),
  status                  sub_order_status NOT NULL DEFAULT 'SENT',
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- CAPA 3: ESPACIO PRIVADO INTERNO DEL TALLER (MÁRGENES, COSTOS REALES, NOTAS)
-- ----------------------------------------------------------------------------

CREATE TABLE internal_order_ledger (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id       UUID NOT NULL UNIQUE REFERENCES work_orders(id) ON DELETE CASCADE,
  organization_id     UUID NOT NULL REFERENCES organizations(id),
  parts_actual_cost   NUMERIC(12,2) NOT NULL DEFAULT 0,
  private_notes       TEXT,
  supplier_references JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE private_technical_library (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title               TEXT NOT NULL,
  vehicle_tag         TEXT NOT NULL,
  category            TEXT NOT NULL,
  file_url            TEXT NOT NULL,
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- ROW-LEVEL SECURITY (RLS) MULTI-TENANT ESTRICTO
-- ----------------------------------------------------------------------------

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_line_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE sub_work_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE internal_order_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE private_technical_library ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_work_orders ON work_orders
  USING (organization_id = current_setting('app.current_org_id', true)::uuid);

CREATE POLICY tenant_isolation_commercial_lines ON commercial_line_items
  USING (organization_id = current_setting('app.current_org_id', true)::uuid);

CREATE POLICY tenant_isolation_internal_ledger ON internal_order_ledger
  USING (organization_id = current_setting('app.current_org_id', true)::uuid);

CREATE POLICY tenant_isolation_sub_orders ON sub_work_orders
  USING (
    origin_org_id = current_setting('app.current_org_id', true)::uuid
    OR partner_org_id = current_setting('app.current_org_id', true)::uuid
  );