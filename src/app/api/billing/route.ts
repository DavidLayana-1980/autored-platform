import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from '@/db';
import {
  billingDocuments,
  commercialLineItems,
  customers,
  organizations,
  workOrders,
} from '@/db/schema';
import { requireWorkshopSession, verifySameOrigin } from '@/lib/auth';
import { calculateEcuadorTaxes } from '@/lib/sri';
import type { BillingDocType } from '@/types/autored';
import type { BillingDocumentRecord, TaxRegime } from '@/types/autored-extended';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_DOC_TYPES = new Set<BillingDocType>([
  'PROFORMA',
  'INTERNAL_RECEIPT',
  'SRI_ELECTRONIC_INVOICE',
]);

const VALID_TAX_REGIMES = new Set<TaxRegime>([
  'GENERAL',
  'RIMPE_EMPRENDEDOR',
  'RIMPE_NEGOCIO_POPULAR',
]);

function normalizeSriStatus(raw: string): BillingDocumentRecord['sriStatus'] {
  if (raw === 'READY_FOR_SRI' || raw === 'AUTHORIZED_SANDBOX') {
    return raw;
  }
  return 'INTERNAL_ONLY';
}

function extractSequenceTail(sequenceNumber: string): number {
  const parts = sequenceNumber.split('-');
  const tail = parts[parts.length - 1] ?? '';
  const parsed = Number.parseInt(tail, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export async function GET() {
  const { session, errorResponse } = await requireWorkshopSession([
    'WORKSHOP_OWNER',
    'WORKSHOP_ADVISOR',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const organizationId = session.organizationId;

    const rows = await db
      .select({
        doc: billingDocuments,
        orderNumber: workOrders.orderNumber,
        orgTaxRegime: organizations.taxRegime,
      })
      .from(billingDocuments)
      .innerJoin(workOrders, eq(billingDocuments.workOrderId, workOrders.id))
      .innerJoin(organizations, eq(billingDocuments.organizationId, organizations.id))
      .where(eq(billingDocuments.organizationId, organizationId))
      .orderBy(desc(billingDocuments.issuedAt));

    const documents: BillingDocumentRecord[] = rows.map(({ doc, orderNumber, orgTaxRegime }) => {
      const inferredRegime: TaxRegime = doc.sriLegend?.includes('NEGOCIO POPULAR')
        ? 'RIMPE_NEGOCIO_POPULAR'
        : doc.sriLegend?.includes('RIMPE')
          ? 'RIMPE_EMPRENDEDOR'
          : orgTaxRegime;

      return {
        id: doc.id,
        workOrderId: doc.workOrderId,
        orderNumber,
        docType: doc.docType,
        taxRegime: inferredRegime,
        buyerName: doc.buyerName,
        buyerIdNumber: doc.buyerIdNumber,
        sequenceNumber: doc.sequenceNumber,
        subtotalZeroTax: Number(doc.subtotalZeroTax),
        subtotalTaxed: Number(doc.subtotalTaxed),
        taxRate: Number(doc.taxRate),
        taxAmount: Number(doc.taxAmount),
        total: Number(doc.total),
        sriAccessKey: doc.sriAccessKey ?? undefined,
        sriStatus: normalizeSriStatus(doc.sriStatus),
        sriLegend: doc.sriLegend ?? undefined,
        issuedAt: doc.issuedAt.toISOString(),
      };
    });

    return NextResponse.json({ organizationId, documents });
  } catch (error) {
    console.error('[GET /api/billing]', error);
    return NextResponse.json(
      { error: 'Error al consultar el historial de comprobantes.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireWorkshopSession([
    'WORKSHOP_OWNER',
    'WORKSHOP_ADVISOR',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const organizationId = session.organizationId;
    const body = (await request.json()) as {
      workOrderId?: string;
      docType?: BillingDocType;
      taxRegime?: TaxRegime;
      buyerName?: string;
      buyerIdNumber?: string;
    };

    if (!body.workOrderId || !UUID_REGEX.test(body.workOrderId)) {
      return NextResponse.json({ error: 'Orden de trabajo inválida.' }, { status: 400 });
    }

    const docType: BillingDocType =
      body.docType && VALID_DOC_TYPES.has(body.docType) ? body.docType : 'PROFORMA';

    const [orderRow] = await db
      .select({
        order: workOrders,
        customer: customers,
        org: organizations,
      })
      .from(workOrders)
      .innerJoin(customers, eq(workOrders.customerId, customers.id))
      .innerJoin(organizations, eq(workOrders.organizationId, organizations.id))
      .where(
        and(eq(workOrders.id, body.workOrderId), eq(workOrders.organizationId, organizationId))
      )
      .limit(1);

    if (!orderRow) {
      return NextResponse.json({ error: 'Orden de trabajo no encontrada.' }, { status: 404 });
    }

    const effectiveTaxRegime: TaxRegime =
      body.taxRegime && VALID_TAX_REGIMES.has(body.taxRegime)
        ? body.taxRegime
        : orderRow.org.taxRegime;

    // Recalcula el subtotal directamente en servidor desde las líneas de la orden
    const lineRows = await db
      .select({
        quantity: commercialLineItems.quantity,
        unitPrice: commercialLineItems.unitPrice,
        approvalState: commercialLineItems.approvalState,
      })
      .from(commercialLineItems)
      .where(
        and(
          eq(commercialLineItems.workOrderId, orderRow.order.id),
          eq(commercialLineItems.organizationId, organizationId),
          docType === 'PROFORMA'
            ? ne(commercialLineItems.approvalState, 'REJECTED')
            : eq(commercialLineItems.approvalState, 'APPROVED')
        )
      );

    const subtotal = lineRows.reduce(
      (sum, line) => sum + Number(line.quantity) * Number(line.unitPrice),
      0
    );

    if (docType !== 'PROFORMA' && subtotal <= 0) {
      return NextResponse.json(
        {
          error:
            'No hay ítems aprobados con valor mayor a $0 en esta orden para emitir este comprobante.',
        },
        { status: 400 }
      );
    }

    const tax = calculateEcuadorTaxes(subtotal, effectiveTaxRegime, docType);
    const cleanBuyerName = body.buyerName?.trim() || orderRow.customer.fullName;
    const rawIdDigits = (body.buyerIdNumber ?? orderRow.customer.idNumber ?? '').replace(/\D/g, '');
    const cleanBuyerId =
      rawIdDigits.length === 10 || rawIdDigits.length === 13 ? rawIdDigits : '9999999999999';

    // Transacción con bloqueo de fila en organizations para evitar colisiones de secuencial en concurrencia
    const created = await db.transaction(async (tx) => {
      await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, organizationId))
        .for('update');

      const existingDocs = await tx
        .select({ sequenceNumber: billingDocuments.sequenceNumber })
        .from(billingDocuments)
        .where(
          and(
            eq(billingDocuments.organizationId, organizationId),
            eq(billingDocuments.docType, docType)
          )
        );

      const maxSeq = existingDocs.reduce(
        (max, row) => Math.max(max, extractSequenceTail(row.sequenceNumber)),
        0
      );
      const nextSeq = maxSeq + 1;
      const est = (orderRow.org.sriEstablishmentCode || '001').padStart(3, '0').slice(0, 3);
      const pto = (orderRow.org.sriEmissionPointCode || '001').padStart(3, '0').slice(0, 3);
      const sequenceNumber = `${est}-${pto}-${String(nextSeq).padStart(9, '0')}`;

      const sriStatus: BillingDocumentRecord['sriStatus'] =
        docType === 'SRI_ELECTRONIC_INVOICE' ? 'READY_FOR_SRI' : 'INTERNAL_ONLY';

      const [inserted] = await tx
        .insert(billingDocuments)
        .values({
          workOrderId: orderRow.order.id,
          organizationId,
          docType,
          buyerName: cleanBuyerName,
          buyerIdNumber: cleanBuyerId,
          sequenceNumber,
          subtotalZeroTax: tax.subtotalZeroTax.toFixed(2),
          subtotalTaxed: tax.subtotalTaxed.toFixed(2),
          taxRate: tax.taxRate.toFixed(4),
          taxAmount: tax.taxAmount.toFixed(2),
          total: tax.total.toFixed(2),
          // Durante el piloto no se firma XML/.p12 nativo; se prepara el puente limpio al portal SRI
          sriAccessKey: null,
          sriStatus,
          sriLegend: tax.sriLegend ?? null,
        })
        .returning();

      return inserted;
    });

    const record: BillingDocumentRecord = {
      id: created.id,
      workOrderId: created.workOrderId,
      orderNumber: orderRow.order.orderNumber,
      docType: created.docType,
      taxRegime: effectiveTaxRegime,
      buyerName: created.buyerName,
      buyerIdNumber: created.buyerIdNumber,
      sequenceNumber: created.sequenceNumber,
      subtotalZeroTax: Number(created.subtotalZeroTax),
      subtotalTaxed: Number(created.subtotalTaxed),
      taxRate: Number(created.taxRate),
      taxAmount: Number(created.taxAmount),
      total: Number(created.total),
      sriAccessKey: created.sriAccessKey ?? undefined,
      sriStatus: normalizeSriStatus(created.sriStatus),
      sriLegend: created.sriLegend ?? undefined,
      issuedAt: created.issuedAt.toISOString(),
    };

    return NextResponse.json({ document: record }, { status: 201 });
  } catch (error) {
    console.error('[POST /api/billing]', error);
    return NextResponse.json(
      { error: 'No se pudo registrar el comprobante de cierre.' },
      { status: 500 }
    );
  }
}