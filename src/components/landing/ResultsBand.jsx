// Banda de entregas operacionais qualitativas — sem métricas ou percentuais fabricados.
import { MessageSquare, Repeat, Smartphone, BarChart3 } from 'lucide-react';
import SectionBadge from './SectionBadge';
import { BlurReveal, SpotlightCard } from '@/components/motion/MotionPrimitives';

const OUTCOMES = [
  {
    icon: MessageSquare,
    title: 'Confirmação pelo WhatsApp',
    desc: 'Lembretes e confirmações automáticas ajudam o cliente a não esquecer o horário marcado.',
    spot: 'rgba(16, 185, 129, 0.14)',
    tone: 'from-emerald-500/15',
    iconColor: 'text-emerald-600 dark:text-emerald-300',
  },
  {
    icon: Repeat,
    title: 'Clubes de assinatura',
    desc: 'Crie planos mensais com cobrança recorrente automática e controle de usos direto na agenda.',
    spot: 'rgba(96, 165, 250, 0.16)',
    tone: 'from-blue-500/15',
    iconColor: 'text-blue-600 dark:text-blue-300',
  },
  {
    icon: Smartphone,
    title: 'Agendamento pelo link público',
    desc: 'Seu cliente escolhe serviço, barbeiro e horário disponível direto pelo celular.',
    spot: 'rgba(167, 139, 250, 0.14)',
    tone: 'from-violet-500/15',
    iconColor: 'text-violet-600 dark:text-violet-300',
  },
  {
    icon: BarChart3,
    title: 'Financeiro e comissões claros',
    desc: 'Acompanhe entradas, saídas, fechamento de caixa e repasses por profissional no painel.',
    spot: 'rgba(245, 158, 11, 0.14)',
    tone: 'from-amber-500/15',
    iconColor: 'text-amber-600 dark:text-amber-300',
  },
];

export default function ResultsBand() {
  return (
    <section id="resultados" className="relative py-24 md:py-32 px-5 md:px-8">
      <div className="max-w-7xl mx-auto">
        <BlurReveal inView className="text-center mb-14 max-w-2xl mx-auto">
          <div className="flex justify-center mb-5"><SectionBadge>Na prática</SectionBadge></div>
          <h2 className="text-4xl md:text-5xl font-extrabold tracking-[-0.025em] mb-5">
            <span className="bg-gradient-to-b from-slate-900 to-slate-700 dark:from-white dark:to-white/75 bg-clip-text text-transparent">
              Feito para a rotina real da barbearia.
            </span>
          </h2>
          <p className="text-slate-600 dark:text-slate-300/75 text-base md:text-lg">
            Fluxos pensados para reduzir trabalho manual, organizar a agenda e dar clareza financeira.
          </p>
        </BlurReveal>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {OUTCOMES.map((r, i) => (
            <BlurReveal key={r.title} inView delay={i * 0.06} y={12}>
              <SpotlightCard spotlightColor={r.spot} className="rounded-2xl p-6 md:p-7 h-full">
                <div className={`absolute inset-0 bg-gradient-to-br ${r.tone} to-transparent opacity-35 dark:opacity-60 pointer-events-none`} />
                <div className="relative">
                  <div className="w-10 h-10 rounded-xl bg-white/90 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/10 flex items-center justify-center mb-4">
                    <r.icon className={`w-5 h-5 ${r.iconColor}`} strokeWidth={1.75} />
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white mb-2">
                    {r.title}
                  </h3>
                  <p className="text-xs md:text-sm text-slate-700 dark:text-slate-300/80 leading-relaxed">
                    {r.desc}
                  </p>
                </div>
              </SpotlightCard>
            </BlurReveal>
          ))}
        </div>
      </div>
    </section>
  );
}