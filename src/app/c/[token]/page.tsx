import { Suspense } from 'react';
import { PublicClientApprovalClient } from '@/components/public/PublicClientApprovalClient';

export default function PublicClientApprovalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
          Cargando presupuesto...
        </div>
      }
    >
      <PublicClientApprovalClient />
    </Suspense>
  );
}