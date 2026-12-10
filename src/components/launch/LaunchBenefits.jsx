// Seção benefícios qualitativos — sem percentuais ou promessas numéricas fabricadas
import { motion } from 'framer-motion';
import { BellRing, LayoutDashboard, Award, Clock, Sparkles } from 'lucide-react';
import SectionBadge from '@/components/landing/SectionBadge';

const BENEFITS = [
  {
    icon: BellRing,
    title: 'Menos faltas na agenda',
    desc: 'Lembretes automáticos por WhatsApp ajudam seus clientes a lembrarem do horário marcado.',
  },
  {
    icon: LayoutDashboard,
    title: 'Operação centralizada',
    desc: 'Agenda, finanças, comissões e histórico de clientes reunidos num só lugar.',
  },
  {
    icon: Award,
    title: 'Atendimento profissional',
    desc: 'Link público exclusivo para o cliente agendar pelo celular com a marca da barbearia.',
  },
  {
    icon: Clock,
    title: 'Menos trabalho manual',
    desc: 'Automatize confirmações, cálculo de repasses e fechamento diário de caixa.',
  },
];

export default function LaunchBenefits() {
  return (
    <section id="beneficios" className="relative py-24 px-5 md:px-8">
      <div className="max-w-6xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <div className="flex justify-center mb-5">
            <SectionBadge icon={Sparkles}>O que muda no seu dia a dia</SectionBadge>
          </div>
          <h2 className="text-4xl md:text-5xl font-black tracking-[-0.02em] mb-4">
            <span className="bg-gradient-to-b from-slate-900 to-slate-700 dark:from-white dark:to-white/70 bg-clip-text text-transparent">
              Mais organização na rotina da barbearia
            </span>
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {BENEFITS.map((b, i) => (
            <motion.div
              key={b.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: i * 0.08 }}
              className="relative rounded-2xl border border-slate-200/90 dark:border-white/8 bg-white dark:bg-white/[0.025] backdrop-blur-md p-5 sm:p-6 overflow-hidden shadow-xs dark:shadow-none"
            >
              <div className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-[#2563EB]/8 dark:bg-[#60A5FA]/10 blur-3xl" />
              <div className="relative">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/25 flex items-center justify-center mb-4">
                  <b.icon className="w-5 h-5 text-[#2563EB] dark:text-[#93C5FD]" />
                </div>
                <div className="text-base font-bold text-slate-900 dark:text-white">{b.title}</div>
                <p className="text-xs sm:text-[13px] text-slate-600 dark:text-white/55 leading-relaxed mt-2">{b.desc}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}