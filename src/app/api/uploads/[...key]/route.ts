import { NextRequest, NextResponse } from 'next/server';
import { requireGarageSession } from '@/lib/auth';
import { readImageObject } from '@/lib/objectStorage';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

const VALID_SCOPES = new Set(['workshop', 'suborder', 'garage']);

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ key: string[] }> }
) {
  try {
    const { key } = await context.params;
    if (!Array.isArray(key) || key.length !== 3) {
      return NextResponse.json({ error: 'Archivo no encontrado.' }, { status: 404 });
    }

    const [scope, tenantId, filename] = key;
    if (
      !VALID_SCOPES.has(scope) ||
      !UUID_REGEX.test(tenantId) ||
      !FILENAME_REGEX.test(filename)
    ) {
      return NextResponse.json({ error: 'Archivo no encontrado.' }, { status: 404 });
    }

    // Bóveda y comprobantes de Garage son estrictamente privados del propietario
    if (scope === 'garage') {
      const { session, errorResponse } = await requireGarageSession();
      if (errorResponse) return errorResponse;
      if (session.ownerAccountId !== tenantId) {
        return NextResponse.json({ error: 'Acceso no autorizado a este documento.' }, { status: 403 });
      }
    }

    const objectKey = `${scope}/${tenantId}/${filename}`;
    const stored = await readImageObject(objectKey);
    if (!stored) {
      return NextResponse.json({ error: 'Archivo no encontrado.' }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(stored.buffer), {
      status: 200,
      headers: {
        'Content-Type': stored.contentType,
        'Content-Length': String(stored.buffer.length),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control':
          scope === 'garage'
            ? 'private, no-store'
            : 'public, max-age=31536000, immutable',
      },
    });
  } catch (error) {
    console.error('[GET /api/uploads/[...key]]', error);
    return NextResponse.json({ error: 'Error al obtener la imagen.' }, { status: 500 });
  }
}