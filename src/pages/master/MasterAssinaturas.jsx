// Assinaturas — gestão de planos da plataforma, preços, limites e regras de cobrança.
// O catálogo completo de funcionalidades comerciais fica centralizado em /master/funcionalidades.
import { Link } from 'react-router-dom';
import PlansManager from '@/components/master/PlansManager';

export default function MasterAssinaturas() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black text-foreground tracking-tight">Assinaturas</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Gerencie planos da plataforma, preços, limites e regras de cobrança. Para consultar o catálogo completo de funcionalidades comerciais, acesse{' '}
          <Link to="/master/funcionalidades" className="font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline">
            Funcionalidades
          </Link>
          .
        </p>
      </div>
      <PlansManager />
    </div>
  );
}