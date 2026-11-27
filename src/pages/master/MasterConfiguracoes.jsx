// Configurações gerais da área Master.
// Planos da plataforma ficam em /master/assinaturas.
// Catálogo de funcionalidades comerciais e flags experimentais ficam em /master/funcionalidades.

import LandingModeCard from '@/components/master/LandingModeCard';

export default function MasterConfiguracoes() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black text-[#111827] dark:text-white tracking-tight">Configurações</h2>
        <p className="text-sm text-[#6B7280] dark:text-slate-400 mt-1">
          Configurações gerais da área Master e comportamento da vitrine pública da plataforma.
        </p>
      </div>
      <LandingModeCard />
    </div>
  );
}