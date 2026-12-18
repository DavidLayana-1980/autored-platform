import { NextResponse } from 'next/server';
import { eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { authUsers } from '@/db/garage-schema';
import { getCurrentSession } from '@/lib/auth';

export async function GET() {
  try {
    const [user, workshopUsers, garageUsers] = await Promise.all([
      getCurrentSession(),
      db
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(
          inArray(authUsers.role, [
            'WORKSHOP_OWNER',
            'WORKSHOP_ADVISOR',
            'WORKSHOP_TECHNICIAN',
          ])
        )
        .limit(1),
      db
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(eq(authUsers.role, 'GARAGE_OWNER'))
        .limit(1),
    ]);

    return NextResponse.json({
      authenticated: Boolean(user),
      user,
      hasAnyWorkshopUser: workshopUsers.length > 0,
      hasAnyGarageUser: garageUsers.length > 0,
    });
  } catch (error) {
    console.error('[GET /api/auth/me]', error);
    return NextResponse.json({ error: 'Error al verificar la sesión.' }, { status: 500 });
  }
}