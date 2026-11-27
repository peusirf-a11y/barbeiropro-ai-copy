import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import AppPageHeader from '@/components/app/AppPageHeader';
import AIGrowthFeed from '@/components/ai-growth/AIGrowthFeed';
import { base44 } from '@/api/base44Client';
import { useCompany } from '@/hooks/useCompany';
import { useActiveUnit } from '@/hooks/useActiveUnit';
import { filterByUnit } from '@/lib/unitFilter';
import { buildGrowthInsights } from '@/lib/aiGrowthEngine';

export default function AppAIGrowth() {
  const { company, companyId, isLoading: loadingCompany } = useCompany();
  const { activeUnitId, isMultiUnit } = useActiveUnit();

  const { data: customers = [], isLoading: loadingCustomers } = useQuery({
    queryKey: ['customers', companyId],
    queryFn: () => base44.entities.Customer.filter({ company_id: companyId }),
    enabled: !!companyId,
  });

  const { data: appointments = [], isLoading: loadingAppts } = useQuery({
    queryKey: ['appointments', companyId],
    queryFn: () => base44.entities.Appointment.filter({ company_id: companyId }),
    enabled: !!companyId,
  });

  const { data: services = [], isLoading: loadingServices } = useQuery({
    queryKey: ['services', companyId],
    queryFn: () => base44.entities.Service.filter({ company_id: companyId }),
    enabled: !!companyId,
  });

  const { insights, stats } = useMemo(() => {
    const apptsScoped = filterByUnit(appointments, activeUnitId, isMultiUnit);
    return buildGrowthInsights({
      customers,
      appointments: apptsScoped,
      services,
      company,
      maxClientsPerCard: 5,
    });
  }, [appointments, activeUnitId, isMultiUnit, customers, services, company]);

  const isLoading = loadingCompany || loadingCustomers || loadingAppts || loadingServices;

  return (
    <AppLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1160px] mx-auto animate-fade-in">
        <AppPageHeader
          title="AI Growth Engine"
          subtitle="Ações rápidas com clientes reais da sua barbearia prontas para enviar no WhatsApp"
          icon={Sparkles}
        />

        <AIGrowthFeed
          insights={insights}
          isLoading={isLoading}
          hasRealCustomers={stats.realCustomersCount > 0}
          sessionScopeKey={`${companyId || 'app'}_${activeUnitId || 'all'}`}
        />
      </div>
    </AppLayout>
  );
}