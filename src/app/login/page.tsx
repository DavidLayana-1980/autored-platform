import { Suspense } from 'react';
import { AuthScreen } from '@/components/auth/AuthScreen';

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
          Cargando acceso...
        </div>
      }
    >
      <AuthScreen />
    </Suspense>
  );
}