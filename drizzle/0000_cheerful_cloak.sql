CREATE TYPE "public"."approval_state" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."asset_type" AS ENUM('VEHICLE_LIGHT', 'VEHICLE_HEAVY', 'MOTORCYCLE', 'MACHINERY', 'STANDALONE_PART');--> statement-breakpoint
CREATE TYPE "public"."billing_doc_type" AS ENUM('PROFORMA', 'INTERNAL_RECEIPT', 'SRI_ELECTRONIC_INVOICE');--> statement-breakpoint
CREATE TYPE "public"."claim_status" AS ENUM('REPORTED', 'INSPECTION_PENDING', 'APPROVED_BY_INSURER', 'IN_REPAIR', 'LIQUIDATED');--> statement-breakpoint
CREATE TYPE "public"."inventory_movement_type" AS ENUM('PURCHASE_IN', 'WORK_ORDER_OUT', 'RETURN_IN', 'MANUAL_ADJUSTMENT');--> statement-breakpoint
CREATE TYPE "public"."part_origin" AS ENUM('WORKSHOP_STOCK', 'THIRD_PARTY_BOUGHT', 'CUSTOMER_SUPPLIED');--> statement-breakpoint
CREATE TYPE "public"."part_quality" AS ENUM('OEM_ORIGINAL', 'AFTERMARKET_AAA', 'USED_VERIFIED');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('CASH', 'BANK_TRANSFER', 'DEUNA', 'CARD', 'CREDIT_ACCOUNT');--> statement-breakpoint
CREATE TYPE "public"."rfq_status" AS ENUM('OPEN', 'COMPARING', 'AWARDED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."sub_order_status" AS ENUM('SENT', 'RECEIVED_BY_PARTNER', 'IN_PROGRESS', 'READY', 'RETURNED', 'SETTLED');--> statement-breakpoint
CREATE TYPE "public"."tax_regime" AS ENUM('GENERAL', 'RIMPE_EMPRENDEDOR', 'RIMPE_NEGOCIO_POPULAR');--> statement-breakpoint
CREATE TYPE "public"."traffic_light" AS ENUM('GREEN', 'YELLOW', 'RED');--> statement-breakpoint
CREATE TYPE "public"."usage_unit" AS ENUM('KM', 'MILES', 'ENGINE_HOURS', 'NONE');--> statement-breakpoint
CREATE TYPE "public"."work_order_status" AS ENUM('RECEIVED', 'INSPECTING', 'AWAITING_APPROVAL', 'IN_PROGRESS', 'READY_FOR_PICKUP', 'DELIVERED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."workflow_mode" AS ENUM('EXPRESS', 'DIAGNOSTIC', 'BENCH_COMPONENT', 'STAGE_PIPELINE');--> statement-breakpoint
CREATE TYPE "public"."garage_document_type" AS ENUM('MATRICULA', 'RTV_CERTIFICADO', 'POLIZA_SEGURO', 'LICENCIA', 'FACTURA_COMPRA', 'OTRO');--> statement-breakpoint
CREATE TYPE "public"."garage_expense_category" AS ENUM('FUEL', 'TOLL_PARKING', 'INSURANCE_PREMIUM', 'MATRICULACION_RTV', 'MAINTENANCE_EXTERNAL', 'ACCESSORIES', 'OTHER');--> statement-breakpoint
CREATE TABLE "asset_ownerships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asset_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"fleet_account_id" uuid,
	"organization_id" uuid NOT NULL,
	"is_current" boolean DEFAULT true NOT NULL,
	"valid_from" timestamp with time zone DEFAULT now() NOT NULL,
	"valid_to" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asset_type" "asset_type" DEFAULT 'VEHICLE_LIGHT' NOT NULL,
	"plate_normalized" varchar(16),
	"plate_display" varchar(20),
	"vin" varchar(32),
	"brand" text NOT NULL,
	"model" text NOT NULL,
	"year" smallint,
	"fuel_type" text,
	"color" text,
	"component_category" text,
	"component_serial" text,
	"passport_token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assets_passport_token_unique" UNIQUE("passport_token")
);
--> statement-breakpoint
CREATE TABLE "billing_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_order_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"doc_type" "billing_doc_type" DEFAULT 'INTERNAL_RECEIPT' NOT NULL,
	"buyer_name" text NOT NULL,
	"buyer_id_number" varchar(13) NOT NULL,
	"sequence_number" varchar(20) NOT NULL,
	"subtotal_zero_tax" numeric(12, 2) DEFAULT '0' NOT NULL,
	"subtotal_taxed" numeric(12, 2) DEFAULT '0' NOT NULL,
	"tax_rate" numeric(5, 4) DEFAULT '0.1500' NOT NULL,
	"tax_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"total" numeric(12, 2) NOT NULL,
	"sri_access_key" varchar(49),
	"sri_authorization_number" varchar(49),
	"sri_status" varchar(24) DEFAULT 'INTERNAL_ONLY' NOT NULL,
	"sri_legend" text,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commercial_line_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_order_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"catalog_code" varchar(64),
	"line_type" varchar(24) NOT NULL,
	"description" text NOT NULL,
	"part_origin" "part_origin",
	"inventory_item_id" uuid,
	"stock_deducted" boolean DEFAULT false NOT NULL,
	"warranty_months" smallint DEFAULT 0 NOT NULL,
	"quantity" numeric(10, 2) DEFAULT '1' NOT NULL,
	"unit_price" numeric(12, 2) DEFAULT '0' NOT NULL,
	"approval_state" "approval_state" DEFAULT 'PENDING' NOT NULL,
	"approved_at" timestamp with time zone,
	"linked_sub_order_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"fleet_account_id" uuid,
	"full_name" text NOT NULL,
	"id_number" varchar(13),
	"whatsapp_phone" varchar(20) NOT NULL,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fleet_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"company_name" text NOT NULL,
	"ruc" varchar(13),
	"manager_name" text NOT NULL,
	"manager_whatsapp" varchar(20) NOT NULL,
	"credit_days" smallint DEFAULT 15 NOT NULL,
	"portal_token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fleet_accounts_portal_token_unique" UNIQUE("portal_token")
);
--> statement-breakpoint
CREATE TABLE "inspection_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"technical_record_id" uuid NOT NULL,
	"catalog_code" varchar(64),
	"label" text NOT NULL,
	"system_group" text NOT NULL,
	"condition" "traffic_light" DEFAULT 'GREEN' NOT NULL,
	"finding_note" text,
	"photo_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "insurance_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"work_order_id" uuid NOT NULL,
	"insurer_name" text NOT NULL,
	"policy_number" varchar(48) NOT NULL,
	"claim_number" varchar(48) NOT NULL,
	"adjuster_name" text,
	"adjuster_phone" varchar(20),
	"status" "claim_status" DEFAULT 'REPORTED' NOT NULL,
	"approved_budget" numeric(12, 2) DEFAULT '0' NOT NULL,
	"deductible_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"insurer_pays_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"affected_panels" text[] DEFAULT '{}' NOT NULL,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "insurance_claims_work_order_id_unique" UNIQUE("work_order_id")
);
--> statement-breakpoint
CREATE TABLE "internal_order_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_order_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"parts_actual_cost" numeric(12, 2) DEFAULT '0' NOT NULL,
	"private_notes" text,
	"supplier_notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "internal_order_ledger_work_order_id_unique" UNIQUE("work_order_id")
);
--> statement-breakpoint
CREATE TABLE "inventory_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"sku" varchar(48) NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"brand" text,
	"compatible_models" text,
	"unit" varchar(16) DEFAULT 'UND' NOT NULL,
	"stock_on_hand" numeric(10, 2) DEFAULT '0' NOT NULL,
	"min_stock_alert" numeric(10, 2) DEFAULT '2' NOT NULL,
	"average_cost" numeric(12, 2) DEFAULT '0' NOT NULL,
	"sale_price" numeric(12, 2) DEFAULT '0' NOT NULL,
	"default_warranty_months" smallint DEFAULT 6 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"inventory_item_id" uuid NOT NULL,
	"work_order_id" uuid,
	"commercial_line_id" uuid,
	"movement_type" "inventory_movement_type" NOT NULL,
	"quantity_delta" numeric(10, 2) NOT NULL,
	"balance_after" numeric(10, 2) NOT NULL,
	"unit_cost" numeric(12, 2) DEFAULT '0' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trade_name" text NOT NULL,
	"legal_name" text,
	"ruc" varchar(13),
	"tax_regime" "tax_regime" DEFAULT 'RIMPE_EMPRENDEDOR' NOT NULL,
	"sri_establishment_code" varchar(3) DEFAULT '001' NOT NULL,
	"sri_emission_point_code" varchar(3) DEFAULT '001' NOT NULL,
	"city" text DEFAULT 'Quito' NOT NULL,
	"sector" text,
	"address" text,
	"whatsapp_phone" varchar(20) NOT NULL,
	"default_workflow" "workflow_mode" DEFAULT 'DIAGNOSTIC' NOT NULL,
	"default_usage_unit" "usage_unit" DEFAULT 'KM' NOT NULL,
	"specialties" text[] DEFAULT '{}' NOT NULL,
	"capabilities" jsonb NOT NULL,
	"is_public_listed" boolean DEFAULT false NOT NULL,
	"is_verified" boolean DEFAULT false NOT NULL,
	"accepts_sub_orders" boolean DEFAULT true NOT NULL,
	"avg_response_minutes" integer DEFAULT 30 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parts_quote_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"supplier_name" text NOT NULL,
	"supplier_city" text DEFAULT 'Quito' NOT NULL,
	"supplier_whatsapp" varchar(20) NOT NULL,
	"brand_offered" text NOT NULL,
	"quality" "part_quality" DEFAULT 'AFTERMARKET_AAA' NOT NULL,
	"unit_cost" numeric(12, 2) NOT NULL,
	"delivery_hours" smallint DEFAULT 2 NOT NULL,
	"warranty_months" smallint DEFAULT 6 NOT NULL,
	"in_stock" boolean DEFAULT true NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parts_quote_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"work_order_id" uuid NOT NULL,
	"part_description" text NOT NULL,
	"oem_code" varchar(64),
	"quantity" smallint DEFAULT 1 NOT NULL,
	"vehicle_reference" text NOT NULL,
	"status" "rfq_status" DEFAULT 'OPEN' NOT NULL,
	"awarded_offer_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_order_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"payer_type" varchar(16) DEFAULT 'CUSTOMER' NOT NULL,
	"method" "payment_method" NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"reference_code" text,
	"receipt_photo_url" text,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "private_technical_library" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"title" text NOT NULL,
	"vehicle_tag" text NOT NULL,
	"category" text NOT NULL,
	"file_url" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sub_work_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_order_id" uuid NOT NULL,
	"origin_org_id" uuid NOT NULL,
	"partner_org_id" uuid,
	"partner_name" text NOT NULL,
	"partner_whatsapp" varchar(20) NOT NULL,
	"guest_token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"hide_customer_identity" boolean DEFAULT true NOT NULL,
	"technical_brief" text NOT NULL,
	"component_description" text NOT NULL,
	"origin_photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"partner_report" text,
	"partner_photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"partner_cost" numeric(12, 2),
	"status" "sub_order_status" DEFAULT 'SENT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sub_work_orders_guest_token_unique" UNIQUE("guest_token")
);
--> statement-breakpoint
CREATE TABLE "technical_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_order_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"customer_complaint" text,
	"technical_diagnosis" text,
	"voice_transcript_raw" text,
	"dtc_codes" text[] DEFAULT '{}' NOT NULL,
	"reception_photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"share_in_passport" boolean DEFAULT true NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "technical_records_work_order_id_unique" UNIQUE("work_order_id")
);
--> statement-breakpoint
CREATE TABLE "work_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"order_number" varchar(24) NOT NULL,
	"asset_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"fleet_account_id" uuid,
	"workflow_mode" "workflow_mode" NOT NULL,
	"status" "work_order_status" DEFAULT 'RECEIVED' NOT NULL,
	"stage_name" text,
	"usage_reading" integer,
	"usage_unit" "usage_unit" DEFAULT 'KM' NOT NULL,
	"fuel_level_pct" smallint,
	"assigned_technician" text,
	"client_share_token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"next_service_date" date,
	"next_service_km" integer,
	"created_offline_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_orders_client_share_token_unique" UNIQUE("client_share_token")
);
--> statement-breakpoint
CREATE TABLE "owner_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"email" text,
	"whatsapp_phone" varchar(20) NOT NULL,
	"id_number" varchar(13),
	"city" text DEFAULT 'Quito' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_accounts_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "owner_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_account_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"alert_type" varchar(32) NOT NULL,
	"title" text NOT NULL,
	"due_date" date,
	"due_km" integer,
	"is_resolved" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "owner_document_vault" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_account_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"doc_type" "garage_document_type" NOT NULL,
	"title" text NOT NULL,
	"file_url" text NOT NULL,
	"expires_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "owner_private_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_account_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"category" "garage_expense_category" NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"odometer_reading" integer,
	"expense_date" date NOT NULL,
	"notes" text,
	"receipt_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "owner_vehicles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_account_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"nickname" text,
	"rtv_calendar_month" smallint,
	"is_active" boolean DEFAULT true NOT NULL,
	"allow_workshop_history_sync" boolean DEFAULT true NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"unlinked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "warehouses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"code" varchar(16) NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "asset_ownerships" ADD CONSTRAINT "asset_ownerships_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_ownerships" ADD CONSTRAINT "asset_ownerships_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_ownerships" ADD CONSTRAINT "asset_ownerships_fleet_account_id_fleet_accounts_id_fk" FOREIGN KEY ("fleet_account_id") REFERENCES "public"."fleet_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_ownerships" ADD CONSTRAINT "asset_ownerships_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_documents" ADD CONSTRAINT "billing_documents_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_documents" ADD CONSTRAINT "billing_documents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_line_items" ADD CONSTRAINT "commercial_line_items_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_line_items" ADD CONSTRAINT "commercial_line_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_line_items" ADD CONSTRAINT "commercial_line_items_inventory_item_id_inventory_items_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_fleet_account_id_fleet_accounts_id_fk" FOREIGN KEY ("fleet_account_id") REFERENCES "public"."fleet_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fleet_accounts" ADD CONSTRAINT "fleet_accounts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspection_items" ADD CONSTRAINT "inspection_items_technical_record_id_technical_records_id_fk" FOREIGN KEY ("technical_record_id") REFERENCES "public"."technical_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internal_order_ledger" ADD CONSTRAINT "internal_order_ledger_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internal_order_ledger" ADD CONSTRAINT "internal_order_ledger_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_inventory_item_id_inventory_items_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_commercial_line_id_commercial_line_items_id_fk" FOREIGN KEY ("commercial_line_id") REFERENCES "public"."commercial_line_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parts_quote_offers" ADD CONSTRAINT "parts_quote_offers_request_id_parts_quote_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."parts_quote_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parts_quote_requests" ADD CONSTRAINT "parts_quote_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parts_quote_requests" ADD CONSTRAINT "parts_quote_requests_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "private_technical_library" ADD CONSTRAINT "private_technical_library_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sub_work_orders" ADD CONSTRAINT "sub_work_orders_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sub_work_orders" ADD CONSTRAINT "sub_work_orders_origin_org_id_organizations_id_fk" FOREIGN KEY ("origin_org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sub_work_orders" ADD CONSTRAINT "sub_work_orders_partner_org_id_organizations_id_fk" FOREIGN KEY ("partner_org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "technical_records" ADD CONSTRAINT "technical_records_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "technical_records" ADD CONSTRAINT "technical_records_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "technical_records" ADD CONSTRAINT "technical_records_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_fleet_account_id_fleet_accounts_id_fk" FOREIGN KEY ("fleet_account_id") REFERENCES "public"."fleet_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_alerts" ADD CONSTRAINT "owner_alerts_owner_account_id_owner_accounts_id_fk" FOREIGN KEY ("owner_account_id") REFERENCES "public"."owner_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_alerts" ADD CONSTRAINT "owner_alerts_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_document_vault" ADD CONSTRAINT "owner_document_vault_owner_account_id_owner_accounts_id_fk" FOREIGN KEY ("owner_account_id") REFERENCES "public"."owner_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_document_vault" ADD CONSTRAINT "owner_document_vault_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_private_expenses" ADD CONSTRAINT "owner_private_expenses_owner_account_id_owner_accounts_id_fk" FOREIGN KEY ("owner_account_id") REFERENCES "public"."owner_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_private_expenses" ADD CONSTRAINT "owner_private_expenses_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_vehicles" ADD CONSTRAINT "owner_vehicles_owner_account_id_owner_accounts_id_fk" FOREIGN KEY ("owner_account_id") REFERENCES "public"."owner_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_vehicles" ADD CONSTRAINT "owner_vehicles_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_assets_plate" ON "assets" USING btree ("plate_normalized");--> statement-breakpoint
CREATE INDEX "idx_assets_vin" ON "assets" USING btree ("vin");--> statement-breakpoint
CREATE INDEX "idx_customers_org_phone" ON "customers" USING btree ("organization_id","whatsapp_phone");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_inventory_org_sku" ON "inventory_items" USING btree ("organization_id","sku");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_org_order_number" ON "work_orders" USING btree ("organization_id","order_number");--> statement-breakpoint
CREATE INDEX "idx_owner_accounts_phone" ON "owner_accounts" USING btree ("whatsapp_phone");