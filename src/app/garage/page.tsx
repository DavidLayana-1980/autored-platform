import type { Metadata } from 'next';
import { AutoRedGarageApp } from '@/components/garage/AutoRedGarageApp';

export const metadata: Metadata = {
  title: 'AutoRed Garage — Control privado de tus vehículos en Ecuador',
  description:
    'Gestiona uno o varios vehículos, gastos privados, bóveda de documentos, calendario RTV Ecuador, Pasaporte Técnico y presupuestos con talleres verificados.',
};

export default function GaragePage() {
  return <AutoRedGarageApp />;
}