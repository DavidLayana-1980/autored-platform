import { NextResponse } from 'next/server';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { organizations, subWorkOrders } from '@/db/schema';
import type { WorkflowMode } from '@/types/autored';
import type { VerifiedWorkshopListing } from '@/types/autored-extended';

/**
 * Directorio público de talleres que activaron visibilidad en red (`is_public_listed = true`).
 * Solo expone datos públicos de contacto y especialidades (nunca RUC, razón social ni usuarios internos).
 */
export async function GET() {
  try {
    const orgRows = await db
      .select({
        id: organizations.id,
        tradeName: organizations.tradeName,
        city: organizations.city,
        sector: organizations.sector,
        whatsappPhone: organizations.whatsappPhone,
        defaultWorkflow: organizations.defaultWorkflow,
        specialties: organizations.specialties,
        capabilities: organizations.capabilities,
        isVerified: organizations.isVerified,
        acceptsSubOrders: organizations.acceptsSubOrders,
        avgResponseMinutes: organizations.avgResponseMinutes,
        createdAt: organizations.createdAt,
      })
      .from(organizations)
      .where(eq(organizations.isPublicListed, true))
      .orderBy(desc(organizations.isVerified), asc(organizations.tradeName));

    const orgIds = orgRows.map((o) => o.id);
    const completedSubCounts = new Map<string, number>();

    if (orgIds.length > 0) {
      const completedSubs = await db
        .select({
          partnerOrgId: subWorkOrders.partnerOrgId,
        })
        .from(subWorkOrders)
        .where(
          and(
            inArray(subWorkOrders.partnerOrgId, orgIds),
            inArray(subWorkOrders.status, ['READY', 'RETURNED', 'SETTLED'])
          )
        );

      for (const row of completedSubs) {
        if (!row.partnerOrgId) continue;
        completedSubCounts.set(row.partnerOrgId, (completedSubCounts.get(row.partnerOrgId) ?? 0) + 1);
      }
    }

    const workshops: VerifiedWorkshopListing[] = orgRows.map((org) => ({
      id: org.id,
      tradeName: org.tradeName,
      city: org.city,
      sector: org.sector?.trim() || 'Zona Urbana',
      whatsappPhone: org.whatsappPhone,
      workflowMode: org.defaultWorkflow as WorkflowMode,
      specialties: Array.isArray(org.specialties) ? org.specialties : [],
      acceptsSubOrders: org.acceptsSubOrders,
      acceptsBenchParts: Boolean(org.capabilities?.benchParts),
      verifiedSince: org.createdAt.toISOString().slice(0, 7),
      completedSubOrders: completedSubCounts.get(org.id) ?? 0,
      avgResponseMinutes: org.avgResponseMinutes,
    }));

    return NextResponse.json({ workshops });
  } catch (error) {
    console.error('[GET /api/directory]', error);
    return NextResponse.json(
      { error: 'No se pudo cargar el directorio de talleres.' },
      { status: 500 }
    );
  }
}