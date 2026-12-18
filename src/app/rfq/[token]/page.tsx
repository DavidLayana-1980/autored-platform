import { Suspense } from 'react';
import { PublicRfqSupplierClient } from '@/components/public/PublicRfqSupplierClient';

export default function PublicRfqSupplierPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
          Cargando solicitud de cotización...
        </div>
      }
    >
      <PublicRfqSupplierClient />
    </Suspense>
  );
}