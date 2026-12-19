import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { insuranceClaims, workOrders } from '@/db/schema';
import { requireWorkshopSession, verifySameOrigin } from '@/lib/auth';
import type {
  InsuranceClaim,
  InsuranceClaimMode,
  InsuranceClaimStatus,
} from '@/types/autored-extended';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_CLAIM_STATUSES = new Set<InsuranceClaimStatus>([
  'REPORTED',
  'INSPECTION_PENDING',
  'APPROVED_BY_INSURER',
  'IN_REPAIR',
  'LIQUIDATED',
]);

const VALID_CLAIM_MODES = new Set<InsuranceClaimMode>([
  'INSURER_NETWORK',
  'TRUSTED_REIMBURSEMENT',
  'PRIVATE_BELOW_DEDUCTIBLE',
]);

const MODE_PREFIX_REGEX = /^\[MODO:(INSURER_NETWORK|TRUSTED_REIMBURSEMENT|PRIVATE_BELOW_DEDUCTIBLE)\]\s*/;

function encodeNotesWithMode(mode: InsuranceClaimMode, notes: string): string {
  const cleanNotes = notes.replace(MODE_PREFIX_REGEX, '').trim().slice(0, 1500);
  if (mode === 'INSURER_NETWORK') return cleanNotes;
  return cleanNotes ? `[MODO:${mode}] ${cleanNotes}` : `[MODO:${mode}]`;
}

function decodeNotesAndMode(rawNotes: string | null): {
  claimMode: InsuranceClaimMode;
  notes: string;
} {
  const text = rawNotes ?? '';
  const match = text.match(MODE_PREFIX_REGEX);
  if (match && VALID_CLAIM_MODES.has(match[1] as InsuranceClaimMode)) {
    return {
      claimMode: match[1] as InsuranceClaimMode,
      notes: text.replace(MODE_PREFIX_REGEX, '').trim(),
    };
  }
  return {
    claimMode: 'INSURER_NETWORK',
    notes: text,
  };
}

function mapClaimRow(row: typeof insuranceClaims.$inferSelect): InsuranceClaim {
  const { claimMode, notes } = decodeNotesAndMode(row.notes);
  return {
    id: row.id,
    workOrderId: row.workOrderId,
    claimMode,
    insurerName: row.insurerName,
    policyNumber: row.policyNumber,
    claimNumber: row.claimNumber,
    adjusterName: row.adjusterName ?? '',
    adjusterPhone: row.adjusterPhone ?? '',
    status: row.status as InsuranceClaimStatus,
    approvedBudget: Number(row.approvedBudget),
    deductibleAmount: Number(row.deductibleAmount),
    insurerPaysAmount: Number(row.insurerPaysAmount),
    affectedPanels: Array.isArray(row.affectedPanels) ? row.affectedPanels : [],
    notes,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function GET() {
  const { session, errorResponse } = await requireWorkshopSession();
  if (errorResponse) return errorResponse;

  // El rol Técnico no accede a datos comerciales ni liquidación de aseguradoras
  if (session.role === 'WORKSHOP_TECHNICIAN') {
    return NextResponse.json({
      organizationId: session.organizationId,
      claims: [],
    });
  }

  try {
    const rows = await db
      .select()
      .from(insuranceClaims)
      .where(eq(insuranceClaims.organizationId, session.organizationId))
      .orderBy(desc(insuranceClaims.updatedAt));

    return NextResponse.json({
      organizationId: session.organizationId,
      claims: rows.map(mapClaimRow),
    });
  } catch (error) {
    console.error('[GET /api/insurance]', error);
    return NextResponse.json(
      { error: 'Error al cargar los expedientes de siniestros.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireWorkshopSession();
  if (errorResponse) return errorResponse;

  if (session.role === 'WORKSHOP_TECHNICIAN') {
    return NextResponse.json(
      { error: 'Solo el Dueño o Asesor puede registrar expedientes de siniestros.' },
      { status: 403 }
    );
  }

  try {
    const orgId = session.organizationId;
    const body = (await request.json()) as {
      workOrderId?: string;
      claimMode?: InsuranceClaimMode;
      insurerName?: string;
      policyNumber?: string;
      claimNumber?: string;
      adjusterName?: string;
      adjusterPhone?: string;
      status?: InsuranceClaimStatus;
      approvedBudget?: number;
      deductibleAmount?: number;
      insurerPaysAmount?: number;
      affectedPanels?: string[];
      notes?: string;
    };

    if (!body.workOrderId || !UUID_REGEX.test(body.workOrderId)) {
      return NextResponse.json({ error: 'Orden de trabajo inválida.' }, { status: 400 });
    }

    // Verificar que la orden pertenezca al taller de la sesión
    const [order] = await db
      .select({ id: workOrders.id })
      .from(workOrders)
      .where(and(eq(workOrders.id, body.workOrderId), eq(workOrders.organizationId, orgId)))
      .limit(1);

    if (!order) {
      return NextResponse.json({ error: 'Orden de trabajo no encontrada.' }, { status: 404 });
    }

    const claimMode: InsuranceClaimMode =
      body.claimMode && VALID_CLAIM_MODES.has(body.claimMode)
        ? body.claimMode
        : 'INSURER_NETWORK';

    const status: InsuranceClaimStatus =
      body.status && VALID_CLAIM_STATUSES.has(body.status) ? body.status : 'REPORTED';

    const approvedBudget =
      typeof body.approvedBudget === 'number' && Number.isFinite(body.approvedBudget)
        ? Math.max(0, body.approvedBudget)
        : 0;
    const deductibleAmount =
      typeof body.deductibleAmount === 'number' && Number.isFinite(body.deductibleAmount)
        ? Math.max(0, body.deductibleAmount)
        : 0;
    const insurerPaysAmount =
      claimMode === 'PRIVATE_BELOW_DEDUCTIBLE'
        ? 0
        : Math.max(0, approvedBudget - deductibleAmount);

    const affectedPanels = Array.isArray(body.affectedPanels)
      ? body.affectedPanels
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .map((p) => p.trim().slice(0, 80))
          .slice(0, 40)
      : [];

    const insurerName =
      claimMode === 'PRIVATE_BELOW_DEDUCTIBLE'
        ? 'Particular (sin seguro)'
        : (body.insurerName?.trim() || 'Por definir').slice(0, 120);

    const policyNumber = (body.policyNumber?.trim() || 'S/N').slice(0, 48);
    const claimNumber = (body.claimNumber?.trim() || 'S/N').slice(0, 48);
    const adjusterName = body.adjusterName?.trim().slice(0, 100) || null;
    const adjusterPhone = (body.adjusterPhone ?? '').replace(/\D/g, '').slice(0, 20) || null;
    const encodedNotes = encodeNotesWithMode(claimMode, body.notes ?? '');

    const [existing] = await db
      .select({ id: insuranceClaims.id })
      .from(insuranceClaims)
      .where(
        and(
          eq(insuranceClaims.workOrderId, body.workOrderId),
          eq(insuranceClaims.organizationId, orgId)
        )
      )
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(insuranceClaims)
        .set({
          insurerName,
          policyNumber,
          claimNumber,
          adjusterName,
          adjusterPhone,
          status,
          approvedBudget: approvedBudget.toFixed(2),
          deductibleAmount: deductibleAmount.toFixed(2),
          insurerPaysAmount: insurerPaysAmount.toFixed(2),
          affectedPanels,
          notes: encodedNotes,
          updatedAt: new Date(),
        })
        .where(eq(insuranceClaims.id, existing.id))
        .returning();

      return NextResponse.json({ claim: mapClaimRow(updated) });
    }

    const [created] = await db
      .insert(insuranceClaims)
      .values({
        organizationId: orgId,
        workOrderId: body.workOrderId,
        insurerName,
        policyNumber,
        claimNumber,
        adjusterName,
        adjusterPhone,
        status,
        approvedBudget: approvedBudget.toFixed(2),
        deductibleAmount: deductibleAmount.toFixed(2),
        insurerPaysAmount: insurerPaysAmount.toFixed(2),
        affectedPanels,
        notes: encodedNotes,
      })
      .returning();

    return NextResponse.json({ claim: mapClaimRow(created) }, { status: 201 });
  } catch (error) {
    console.error('[POST /api/insurance]', error);
    return NextResponse.json(
      { error: 'Error al guardar el expediente de siniestro.' },
      { status: 500 }
    );
  }
}