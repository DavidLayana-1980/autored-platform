import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { subWorkOrders } from '@/db/schema';
import { getCurrentSession, verifySameOrigin } from '@/lib/auth';
import {
  detectVerifiedImageType,
  uploadImageObject,
  type UploadScope,
} from '@/lib/objectStorage';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  try {
    const formData = await request.formData();
    const fileEntry = formData.get('file');
    const guestTokenEntry = formData.get('guestToken');
    const guestToken = typeof guestTokenEntry === 'string' ? guestTokenEntry.trim() : '';

    if (!(fileEntry instanceof File)) {
      return NextResponse.json({ error: 'Debes adjuntar una imagen válida.' }, { status: 400 });
    }

    if (fileEntry.size <= 0 || fileEntry.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'La imagen debe pesar entre 1 byte y 5 MB.' },
        { status: 413 }
      );
    }

    let scope: UploadScope;
    let tenantId: string;

    if (guestToken) {
      if (!UUID_REGEX.test(guestToken)) {
        return NextResponse.json({ error: 'Token de suborden inválido.' }, { status: 403 });
      }
      const [sub] = await db
        .select({ originOrgId: subWorkOrders.originOrgId })
        .from(subWorkOrders)
        .where(eq(subWorkOrders.guestToken, guestToken))
        .limit(1);

      if (!sub) {
        return NextResponse.json({ error: 'Suborden no autorizada.' }, { status: 403 });
      }

      scope = 'suborder';
      tenantId = sub.originOrgId;
    } else {
      const session = await getCurrentSession();
      if (!session) {
        return NextResponse.json(
          { error: 'Debes iniciar sesión para subir fotografías.' },
          { status: 401 }
        );
      }

      if (session.role === 'GARAGE_OWNER' && session.ownerAccountId) {
        scope = 'garage';
        tenantId = session.ownerAccountId;
      } else if (session.organizationId) {
        scope = 'workshop';
        tenantId = session.organizationId;
      } else {
        return NextResponse.json({ error: 'Cuenta sin espacio asignado.' }, { status: 403 });
      }
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const verifiedImage = detectVerifiedImageType(buffer);

    if (!verifiedImage) {
      return NextResponse.json(
        { error: 'Formato no permitido. Solo se aceptan imágenes JPG, PNG o WebP.' },
        { status: 415 }
      );
    }

    const saved = await uploadImageObject({
      scope,
      tenantId,
      buffer,
      imageInfo: verifiedImage,
    });

    return NextResponse.json(
      {
        url: saved.url,
        key: saved.key,
        sizeKb: Math.max(1, Math.round(buffer.length / 1024)),
        storage: saved.storage,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[POST /api/uploads]', error);
    return NextResponse.json({ error: 'No se pudo subir la imagen.' }, { status: 500 });
  }
}