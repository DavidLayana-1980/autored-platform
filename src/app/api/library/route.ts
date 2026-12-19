import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { privateTechnicalLibrary } from '@/db/schema';
import { requireWorkshopSession, verifySameOrigin } from '@/lib/auth';
import type { PrivateLibraryDoc } from '@/types/autored';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_CATEGORIES = new Set<PrivateLibraryDoc['category']>([
  'Pinout',
  'Torques',
  'Diagrama Eléctrico',
  'Procedimiento',
]);

function mapLibraryRow(row: typeof privateTechnicalLibrary.$inferSelect): PrivateLibraryDoc {
  const category: PrivateLibraryDoc['category'] = VALID_CATEGORIES.has(
    row.category as PrivateLibraryDoc['category']
  )
    ? (row.category as PrivateLibraryDoc['category'])
    : 'Procedimiento';

  return {
    id: row.id,
    title: row.title,
    vehicleTag: row.vehicleTag,
    category,
    notes: row.notes ?? '',
    updatedAt: row.createdAt.toISOString().slice(0, 10),
  };
}

export async function GET() {
  const { session, errorResponse } = await requireWorkshopSession();
  if (errorResponse) return errorResponse;

  try {
    const rows = await db
      .select()
      .from(privateTechnicalLibrary)
      .where(eq(privateTechnicalLibrary.organizationId, session.organizationId))
      .orderBy(desc(privateTechnicalLibrary.createdAt));

    return NextResponse.json({
      organizationId: session.organizationId,
      docs: rows.map(mapLibraryRow),
    });
  } catch (error) {
    console.error('[GET /api/library]', error);
    return NextResponse.json(
      { error: 'Error al cargar la biblioteca técnica privada.' },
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

  try {
    const body = (await request.json()) as {
      title?: string;
      vehicleTag?: string;
      category?: PrivateLibraryDoc['category'];
      notes?: string;
    };

    const title = body.title?.trim();
    const vehicleTag = body.vehicleTag?.trim();

    if (!title || !vehicleTag) {
      return NextResponse.json(
        { error: 'El modelo/motor y el título de la ficha son obligatorios.' },
        { status: 400 }
      );
    }

    const category: PrivateLibraryDoc['category'] =
      body.category && VALID_CATEGORIES.has(body.category) ? body.category : 'Procedimiento';

    const [created] = await db
      .insert(privateTechnicalLibrary)
      .values({
        organizationId: session.organizationId,
        title: title.slice(0, 160),
        vehicleTag: vehicleTag.slice(0, 120),
        category,
        notes: (body.notes ?? '').trim().slice(0, 3000),
      })
      .returning();

    return NextResponse.json({ doc: mapLibraryRow(created) }, { status: 201 });
  } catch (error) {
    console.error('[POST /api/library]', error);
    return NextResponse.json(
      { error: 'Error al guardar la ficha en la biblioteca privada.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireWorkshopSession();
  if (errorResponse) return errorResponse;

  if (session.role === 'WORKSHOP_TECHNICIAN') {
    return NextResponse.json(
      { error: 'Solo el Dueño o Asesor puede eliminar fichas de la biblioteca.' },
      { status: 403 }
    );
  }

  try {
    const docId = request.nextUrl.searchParams.get('id');
    if (!docId || !UUID_REGEX.test(docId)) {
      return NextResponse.json({ error: 'ID de ficha inválido.' }, { status: 400 });
    }

    const [deleted] = await db
      .delete(privateTechnicalLibrary)
      .where(
        and(
          eq(privateTechnicalLibrary.id, docId),
          eq(privateTechnicalLibrary.organizationId, session.organizationId)
        )
      )
      .returning({ id: privateTechnicalLibrary.id });

    if (!deleted) {
      return NextResponse.json({ error: 'Ficha técnica no encontrada.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, id: deleted.id });
  } catch (error) {
    console.error('[DELETE /api/library]', error);
    return NextResponse.json(
      { error: 'Error al eliminar la ficha de la biblioteca.' },
      { status: 500 }
    );
  }
}