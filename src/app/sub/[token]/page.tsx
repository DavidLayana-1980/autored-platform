import { Suspense } from 'react';
import { PublicSubOrderClient } from '@/components/public/PublicSubOrderClient';

export default function PublicSubOrderPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
          Cargando suborden...
        </div>
      }
    >
      <PublicSubOrderClient />
    </Suspense>
  );
}