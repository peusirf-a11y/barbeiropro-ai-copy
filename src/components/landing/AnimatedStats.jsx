// Banda de destaques qualitativos da plataforma (sem métricas ou contadores fabricados).
import { CalendarCheck, Repeat, Brain, Building2 } from 'lucide-react';
import { BlurReveal, SpotlightCard, HairlineDivider } from '@/components/motion/MotionPrimitives';

const PILLARS = [
  {
    icon: CalendarCheck,
    title: 'Agenda online',
    desc: 'Marcações pelo celular sem depender de respostas manuais.',
  },
  {
    icon: Repeat,
    title: 'Recorrência mensal',
    desc: 'Clubes de assinatura com cobrança automática integrada.',
  },
  {
    icon: Brain,
    title: 'Retenção com IA',
    desc: 'Alertas inteligentes para reativar clientes sem retorno.',
  },
  {
    icon: Building2,
    title: 'Gestão completa',
    desc: 'Equipe, comissões, caixa e relatórios em um só painel.',
  },
];

export default function AnimatedStats() {
  return (
    <section className="relative py-14 px-6">
      <div className="max-w-6xl mx-auto">
        <HairlineDivider className="mb-10" />
        <SpotlightCard hoverLift={false} className="rounded-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-white/[0.06]">
            {PILLARS.map((p, i) => (
              <BlurReveal
                key={p.title}
                inView
                delay={i * 0.06}
                y={10}
                className="text-center py-7 px-5 flex flex-col items-center"
              >
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/25 flex items-center justify-center mb-3">
                  <p.icon className="w-5 h-5 text-[#2563EB] dark:text-[#93C5FD]" strokeWidth={1.75} />
                </div>
                <div className="text-base font-extrabold text-slate-900 dark:text-white">
                  {p.title}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed max-w-[220px]">
                  {p.desc}
                </p>
              </BlurReveal>
            ))}
          </div>
        </SpotlightCard>
      </div>
    </section>
  );
}