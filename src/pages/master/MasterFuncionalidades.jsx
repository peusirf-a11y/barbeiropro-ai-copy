// Aba "Funcionalidades" do Master — tela central do catálogo de funcionalidades
// comerciais + flags experimentais. Edição por plano vai em Assinaturas
// (/master/assinaturas). Edição por empresa vai em /master/barbearias/:id.

import { Link } from 'react-router-dom';
import FeatureCatalogManager from '@/components/master/FeatureCatalogManager';
import FeatureFlagsManager from '@/components/master/FeatureFlagsManager';

export default function MasterFuncionalidades() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black text-foreground tracking-tight">Funcionalidades</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Catálogo central de funcionalidades comerciais do produto. Para liberar ou bloquear recursos em planos, acesse{' '}
          <Link to="/master/assinaturas" className="font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline">
            Assinaturas
          </Link>
          . Para overrides individuais, abra a barbearia em{' '}
          <Link to="/master/barbearias" className="font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline">
            Barbearias
          </Link>
          .
        </p>
      </div>

      <FeatureCatalogManager />

      <div>
        <h3 className="text-base font-bold text-foreground tracking-tight mb-2">Flags experimentais</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Para rollout/A-B testing — independente do catálogo de features comerciais.
        </p>
        <FeatureFlagsManager />
      </div>
    </div>
  );
}