import { Suspense } from 'react';
import { PublicPassportClient } from '@/components/public/PublicPassportClient';

export default function PublicPassportPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
          Cargando Pasaporte Técnico...
        </div>
      }
    >
      <PublicPassportClient />
    </Suspense>
  );
}