/**
 * DemoAIGrowth — Espelho fiel do AppAIGrowth usando o mesmo motor de insights
 * e o mesmo componente acionável com dados demonstrativos relativos à data atual.
 */
import { useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import { subDays, subMonths, startOfMonth } from 'date-fns';
import DemoLayout from '@/components/layout/DemoLayout.jsx';
import AppPageHeader from '@/components/app/AppPageHeader';
import AIGrowthFeed from '@/components/ai-growth/AIGrowthFeed';
import { demoCompany, demoCustomers, demoServices } from '@/lib/demoData';
import { buildGrowthInsights } from '@/lib/aiGrowthEngine';

// Datas relativas por cliente demo para exercitar cadência individual,
// exclusão de faltas, deduplicação entre cards e afinidade por serviço sem venda.
const DEMO_DAYS_AGO_BY_ID = {
  c1: 24, // VIP (ciclo ~18d) → atrasado
  c2: 19, // Frequente (ciclo ~20d) → próximo do retorno
  c3: 42, // Regular → +30d atrasado (com uma falta recente ignorada)
  c4: 29, // VIP (ciclo ~22d) → atrasado
  c5: 55, // Regular → +30d atrasado
  c6: 22, // Frequente (ciclo ~21d, histórico de Acabamento s4)
  c7: 68, // Regular → +30d atrasado
  c8: 16, // VIP frequente (ciclo ~18d, histórico de Hidratação s6) → dentro do ciclo, não atrasado
  c9: 27, // Frequente (ciclo ~25d, histórico de Sobrancelha s5)
  c10: 34, // Regular → +30d atrasado
  c11: 38, // Regular → +30d atrasado
  c12: 18, // Recorrente em retorno (ciclo ~20d)
};

export default function DemoAIGrowth() {
  const { insights, stats } = useMemo(() => {
    const now = new Date();
    const at = (daysBack, hour = 10) => {
      const d = subDays(now, daysBack);
      d.setHours(hour, 0, 0, 0);
      return d.toISOString();
    };

    const extraDemoCustomers = [
      {
        id: 'c13',
        name: 'Henrique Duarte',
        phone: '(11) 99210-4411',
        status: 'regular',
        total_appointments: 5,
        favorite_service: 'Corte Degradê',
        last_appointment_at: at(3, 10),
        last_completed_at: at(3, 10),
      },
      {
        id: 'c14',
        name: 'Vinícius Rocha',
        phone: '(11) 99345-8820',
        status: 'regular',
        total_appointments: 6,
        favorite_service: 'Corte Degradê',
        last_appointment_at: at(21, 10),
        last_completed_at: at(21, 10),
      },
      {
        id: 'c15',
        name: 'Gustavo Nogueira',
        phone: '(11) 99472-1903',
        status: 'regular',
        total_appointments: 5,
        favorite_service: 'Barba Completa',
        last_appointment_at: at(17, 10),
        last_completed_at: at(17, 10),
      },
    ];

    const relativeCustomers = [
      ...demoCustomers.map((c) => {
        const daysAgo = DEMO_DAYS_AGO_BY_ID[c.id] ?? 20;
        const dt = at(daysAgo, 10);
        return {
          ...c,
          last_appointment_at: dt,
          last_completed_at: dt,
        };
      }),
      ...extraDemoCustomers,
    ];

    // Histórico real demonstrativo com múltiplas visitas por cliente (para cadência individual),
    // uma falta recente (`faltou`) que deve ser ignorada, serviços sem venda específicos por cliente
    // e horários de baixa demanda no mês passado.
    const prevMonthAnchor = startOfMonth(subMonths(now, 1));
    const prevMonthDate = (day, hour) =>
      new Date(prevMonthAnchor.getFullYear(), prevMonthAnchor.getMonth(), day, hour, 0).toISOString();
    const currentMonthDay = Math.max(1, Math.min(now.getDate(), 15));
    const currentMonthDate = (hour) =>
      new Date(now.getFullYear(), now.getMonth(), currentMonthDay, hour, 0).toISOString();

    const demoHistoryAppointments = [
      // Cadência individual de VIPs atrasados (c1 ~18d, c4 ~22d)
      { id: 'dh_c1_1', customer_id: 'c1', service_id: 's3', scheduled_at: at(60, 10), status: 'concluido' },
      { id: 'dh_c1_2', customer_id: 'c1', service_id: 's3', scheduled_at: at(42, 10), status: 'concluido' },
      { id: 'dh_c1_3', customer_id: 'c1', service_id: 's3', scheduled_at: at(24, 10), status: 'concluido' },

      { id: 'dh_c4_1', customer_id: 'c4', service_id: 's3', scheduled_at: at(73, 10), status: 'concluido' },
      { id: 'dh_c4_2', customer_id: 'c4', service_id: 's3', scheduled_at: at(51, 10), status: 'concluido' },
      { id: 'dh_c4_3', customer_id: 'c4', service_id: 's3', scheduled_at: at(29, 10), status: 'concluido' },

      // Falta recente de c3 — ignorada pelo motor (não mascara os 42 dias sem visita real)
      { id: 'dh_c3_noshow', customer_id: 'c3', service_id: 's2', scheduled_at: at(2, 14), status: 'faltou' },
      { id: 'dh_c3_1', customer_id: 'c3', service_id: 's2', scheduled_at: at(74, 11), status: 'concluido' },
      { id: 'dh_c3_2', customer_id: 'c3', service_id: 's2', scheduled_at: at(42, 11), status: 'concluido' },

      // Clientes próximos do retorno com afinidade para serviços sem venda (s4 Acabamento, s5 Sobrancelha, s6 Hidratação)
      { id: 'dh_c6_1', customer_id: 'c6', service_id: 's4', scheduled_at: at(64, 15), status: 'concluido' },
      { id: 'dh_c6_2', customer_id: 'c6', service_id: 's4', scheduled_at: at(43, 15), status: 'concluido' },
      { id: 'dh_c6_3', customer_id: 'c6', service_id: 's4', scheduled_at: at(22, 15), status: 'concluido' },

      { id: 'dh_c9_1', customer_id: 'c9', service_id: 's5', scheduled_at: at(77, 15), status: 'concluido' },
      { id: 'dh_c9_2', customer_id: 'c9', service_id: 's5', scheduled_at: at(52, 15), status: 'concluido' },
      { id: 'dh_c9_3', customer_id: 'c9', service_id: 's5', scheduled_at: at(27, 15), status: 'concluido' },

      { id: 'dh_c8_1', customer_id: 'c8', service_id: 's6', scheduled_at: at(52, 11), status: 'concluido' },
      { id: 'dh_c8_2', customer_id: 'c8', service_id: 's6', scheduled_at: at(34, 11), status: 'concluido' },
      { id: 'dh_c8_3', customer_id: 'c8', service_id: 's6', scheduled_at: at(16, 11), status: 'concluido' },

      // Outros clientes frequentes próximos do retorno (garantindo deduplicação limpa entre Serviços sem Venda e Horários Fracos)
      { id: 'dh_c2_1', customer_id: 'c2', service_id: 's1', scheduled_at: at(59, 10), status: 'concluido' },
      { id: 'dh_c2_2', customer_id: 'c2', service_id: 's1', scheduled_at: at(39, 10), status: 'concluido' },
      { id: 'dh_c2_3', customer_id: 'c2', service_id: 's1', scheduled_at: at(19, 10), status: 'concluido' },

      { id: 'dh_c12_1', customer_id: 'c12', service_id: 's1', scheduled_at: at(58, 10), status: 'concluido' },
      { id: 'dh_c12_2', customer_id: 'c12', service_id: 's1', scheduled_at: at(38, 10), status: 'concluido' },
      { id: 'dh_c12_3', customer_id: 'c12', service_id: 's1', scheduled_at: at(18, 10), status: 'concluido' },

      { id: 'dh_c14_1', customer_id: 'c14', service_id: 's1', scheduled_at: at(65, 10), status: 'concluido' },
      { id: 'dh_c14_2', customer_id: 'c14', service_id: 's1', scheduled_at: at(43, 10), status: 'concluido' },
      { id: 'dh_c14_3', customer_id: 'c14', service_id: 's1', scheduled_at: at(21, 10), status: 'concluido' },

      { id: 'dh_c15_1', customer_id: 'c15', service_id: 's2', scheduled_at: at(55, 10), status: 'concluido' },
      { id: 'dh_c15_2', customer_id: 'c15', service_id: 's2', scheduled_at: at(36, 10), status: 'concluido' },
      { id: 'dh_c15_3', customer_id: 'c15', service_id: 's2', scheduled_at: at(17, 10), status: 'concluido' },

      // Amostra de baixa demanda no mês passado (09:00, 14:00, 16:00 com 1 atendimento cada)
      { id: 'dh_prev_9', customer_id: 'c13', service_id: 's1', scheduled_at: prevMonthDate(5, 9), status: 'concluido' },
      { id: 'dh_prev_14', customer_id: 'c13', service_id: 's1', scheduled_at: prevMonthDate(8, 14), status: 'concluido' },
      { id: 'dh_prev_16', customer_id: 'c13', service_id: 's2', scheduled_at: prevMonthDate(12, 16), status: 'concluido' },

      // Vendas do mês atual (s1, s2, s3) via cliente recente c13 — deixando s4, s5 e s6 sem saída no mês
      { id: 'dh_cur_1', customer_id: 'c13', service_id: 's1', scheduled_at: currentMonthDate(10), status: 'concluido' },
      { id: 'dh_cur_2', customer_id: 'c13', service_id: 's2', scheduled_at: currentMonthDate(11), status: 'concluido' },
      { id: 'dh_cur_3', customer_id: 'c13', service_id: 's3', scheduled_at: currentMonthDate(15), status: 'concluido' },
    ];

    return buildGrowthInsights({
      customers: relativeCustomers,
      appointments: demoHistoryAppointments,
      services: demoServices,
      company: demoCompany,
      now,
      maxClientsPerCard: 5,
    });
  }, []);

  return (
    <DemoLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1160px] mx-auto animate-fade-in">
        <AppPageHeader
          title="AI Growth Engine"
          subtitle="Ações rápidas com clientes reais da sua barbearia prontas para enviar no WhatsApp"
          icon={Sparkles}
        />

        <AIGrowthFeed
          insights={insights}
          isLoading={false}
          hasRealCustomers={stats.realCustomersCount > 0}
          sessionScopeKey="demo_studio47"
        />
      </div>
    </DemoLayout>
  );
}