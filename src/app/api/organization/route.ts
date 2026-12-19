import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { organizations } from '@/db/schema';
import { WORKSHOP_PRESETS } from '@/data/presets';
import { requireWorkshopSession, verifySameOrigin } from '@/lib/auth';
import type { UsageUnit, WorkflowMode, WorkshopProfile } from '@/types/autored';
import type { TaxRegime } from '@/types/autored-extended';

const VALID_WORKFLOWS = new Set<WorkflowMode>([
  'DIAGNOSTIC',
  'EXPRESS',
  'BENCH_COMPONENT',
  'STAGE_PIPELINE',
]);

const VALID_USAGE_UNITS = new Set<UsageUnit>(['KM', 'ENGINE_HOURS', 'NONE']);

const VALID_TAX_REGIMES = new Set<TaxRegime>([
  'GENERAL',
  'RIMPE_EMPRENDEDOR',
  'RIMPE_NEGOCIO_POPULAR',
]);

function buildProfileResponse(org: typeof organizations.$inferSelect) {
  const preset = WORKSHOP_PRESETS[org.defaultWorkflow] ?? WORKSHOP_PRESETS.DIAGNOSTIC;
  const dbCaps = org.capabilities ?? {
    subOrders: preset.capabilities.subOrders,
    benchParts: preset.capabilities.benchParts,
    stagePipeline: preset.capabilities.stagePipeline,
    inventory: true,
    fleets: true,
    partsRfq: true,
    insurance: true,
    sriBilling: preset.capabilities.sriReady,
    privateLibrary: preset.capabilities.privateLibrary,
  };

  const profile: WorkshopProfile = {
    ...preset,
    id: org.id,
    tradeName: org.tradeName,
    city: org.city,
    whatsappPhone: org.whatsappPhone,
    ruc: org.ruc ?? '',
    workflowMode: org.defaultWorkflow,
    usageUnit: org.defaultUsageUnit,
    specialties:
      Array.isArray(org.specialties) && org.specialties.length > 0
        ? org.specialties
        : preset.specialties,
    capabilities: {
      subOrders: Boolean(dbCaps.subOrders),
      benchParts: Boolean(dbCaps.benchParts),
      stagePipeline: Boolean(dbCaps.stagePipeline),
      privateLibrary: Boolean(dbCaps.privateLibrary),
      sriReady: Boolean(dbCaps.sriBilling),
    },
  };

  const fiscalSettings = {
    legalName: org.legalName?.trim() || org.tradeName,
    taxRegime: org.taxRegime as TaxRegime,
    sriEnabled: Boolean(dbCaps.sriBilling),
    isPublicListed: org.isPublicListed,
  };

  return {
    organization: {
      id: org.id,
      tradeName: org.tradeName,
      legalName: org.legalName,
      ruc: org.ruc,
      taxRegime: org.taxRegime,
      sriEstablishmentCode: org.sriEstablishmentCode,
      sriEmissionPointCode: org.sriEmissionPointCode,
      city: org.city,
      sector: org.sector,
      address: org.address,
      whatsappPhone: org.whatsappPhone,
      defaultWorkflow: org.defaultWorkflow,
      defaultUsageUnit: org.defaultUsageUnit,
      specialties: org.specialties,
      capabilities: dbCaps,
      isPublicListed: org.isPublicListed,
      isVerified: org.isVerified,
      acceptsSubOrders: org.acceptsSubOrders,
    },
    profile,
    fiscalSettings,
  };
}

export async function GET() {
  const { session, errorResponse } = await requireWorkshopSession();
  if (errorResponse) return errorResponse;

  try {
    const [org] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, session.organizationId))
      .limit(1);

    if (!org) {
      return NextResponse.json({ error: 'Taller no encontrado.' }, { status: 404 });
    }

    return NextResponse.json(buildProfileResponse(org));
  } catch (error) {
    console.error('[GET /api/organization]', error);
    return NextResponse.json(
      { error: 'No se pudo cargar el perfil del taller.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireWorkshopSession(['WORKSHOP_OWNER']);
  if (errorResponse) return errorResponse;

  try {
    const [current] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, session.organizationId))
      .limit(1);

    if (!current) {
      return NextResponse.json({ error: 'Taller no encontrado.' }, { status: 404 });
    }

    const body = (await request.json()) as {
      tradeName?: string;
      legalName?: string;
      ruc?: string;
      taxRegime?: TaxRegime | 'INFORMAL';
      city?: string;
      whatsappPhone?: string;
      defaultWorkflow?: WorkflowMode;
      defaultUsageUnit?: UsageUnit;
      specialties?: string[];
      isPublicListed?: boolean;
      sriEnabled?: boolean;
      capabilities?: {
        subOrders?: boolean;
        benchParts?: boolean;
        stagePipeline?: boolean;
        privateLibrary?: boolean;
        sriReady?: boolean;
      };
    };

    const nextTradeName = body.tradeName?.trim() || current.tradeName;
    const nextLegalName = body.legalName?.trim() || nextTradeName;
    const cleanRuc =
      body.ruc !== undefined ? body.ruc.replace(/\D/g, '').slice(0, 13) || null : current.ruc;
    const nextCity = body.city?.trim() || current.city;
    const nextPhone =
      body.whatsappPhone !== undefined
        ? body.whatsappPhone.replace(/\D/g, '').slice(0, 20) || current.whatsappPhone
        : current.whatsappPhone;

    const nextWorkflow: WorkflowMode =
      body.defaultWorkflow && VALID_WORKFLOWS.has(body.defaultWorkflow)
        ? body.defaultWorkflow
        : current.defaultWorkflow;

    const nextUsageUnit: UsageUnit =
      body.defaultUsageUnit && VALID_USAGE_UNITS.has(body.defaultUsageUnit)
        ? body.defaultUsageUnit
        : current.defaultUsageUnit;

    const nextTaxRegime: TaxRegime =
      body.taxRegime && body.taxRegime !== 'INFORMAL' && VALID_TAX_REGIMES.has(body.taxRegime)
        ? body.taxRegime
        : current.taxRegime;

    const nextSpecialties = Array.isArray(body.specialties)
      ? body.specialties
          .map((s) => (typeof s === 'string' ? s.trim() : ''))
          .filter(Boolean)
          .slice(0, 12)
      : current.specialties;

    const nextSriBilling =
      body.sriEnabled !== undefined
        ? Boolean(body.sriEnabled)
        : body.capabilities?.sriReady !== undefined
          ? Boolean(body.capabilities.sriReady)
          : current.capabilities.sriBilling;

    const nextCapabilities = {
      ...current.capabilities,
      subOrders:
        body.capabilities?.subOrders !== undefined
          ? Boolean(body.capabilities.subOrders)
          : current.capabilities.subOrders,
      benchParts:
        body.capabilities?.benchParts !== undefined
          ? Boolean(body.capabilities.benchParts)
          : current.capabilities.benchParts,
      stagePipeline:
        body.capabilities?.stagePipeline !== undefined
          ? Boolean(body.capabilities.stagePipeline)
          : current.capabilities.stagePipeline,
      privateLibrary:
        body.capabilities?.privateLibrary !== undefined
          ? Boolean(body.capabilities.privateLibrary)
          : current.capabilities.privateLibrary,
      sriBilling: nextSriBilling,
    };

    const [updated] = await db
      .update(organizations)
      .set({
        tradeName: nextTradeName,
        legalName: nextLegalName,
        ruc: cleanRuc,
        taxRegime: nextTaxRegime,
        city: nextCity,
        whatsappPhone: nextPhone,
        defaultWorkflow: nextWorkflow,
        defaultUsageUnit: nextUsageUnit,
        specialties: nextSpecialties,
        capabilities: nextCapabilities,
        isPublicListed:
          body.isPublicListed !== undefined
            ? Boolean(body.isPublicListed)
            : current.isPublicListed,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, session.organizationId))
      .returning();

    return NextResponse.json(buildProfileResponse(updated));
  } catch (error) {
    console.error('[PATCH /api/organization]', error);
    return NextResponse.json(
      { error: 'No se pudo actualizar el perfil del taller.' },
      { status: 500 }
    );
  }
}