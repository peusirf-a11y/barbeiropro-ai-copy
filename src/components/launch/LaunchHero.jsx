// Hero da launch landing — headline + oferta de lançamento + CTAs (sem contadores fabricados).
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Rocket, CheckCircle2, ShieldCheck } from 'lucide-react';
import GlowButton from '@/components/landing/GlowButton';
import SectionBadge from '@/components/landing/SectionBadge';

const HIGHLIGHTS = [
  'Configuração rápida',
  'Agendamento online',
  'Controle financeiro',
  'Gestão de barbeiros',
  'Relatórios inteligentes',
  'Pagamentos integrados',
];

export default function LaunchHero() {
  return (
    <section className="relative pt-36 md:pt-40 pb-20 px-5 md:px-8 overflow-hidden">
      <div className="max-w-6xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7 }}
          className="text-center max-w-4xl mx-auto"
        >
          <div className="flex justify-center mb-6">
            <SectionBadge icon={Rocket}>OFERTA DE LANÇAMENTO ATIVA · Plano Master R$ 79,90/mês</SectionBadge>
          </div>

          <h1 className="text-[40px] sm:text-6xl md:text-7xl lg:text-[80px] font-black leading-[0.97] tracking-[-0.03em] mb-6">
            <span className="block bg-gradient-to-b from-slate-900 via-slate-900 to-slate-700 dark:from-white dark:via-white dark:to-white/70 bg-clip-text text-transparent">
              O sistema completo
            </span>
            <span className="block bg-gradient-to-r from-[#1D4ED8] via-[#2563EB] to-[#3B82F6] dark:from-[#60A5FA] dark:via-[#93C5FD] dark:to-[#3B82F6] bg-clip-text text-transparent">
              para modernizar sua barbearia.
            </span>
          </h1>

          <p className="text-base md:text-xl text-slate-600 dark:text-white/65 max-w-2xl mx-auto leading-relaxed mb-6">
            Agendamentos online, controle financeiro, equipe, clientes e pagamentos em um único lugar.
          </p>

          {/* Banner amarelo de destaque da Oferta de Lançamento */}
          <Link
            to="/checkout?promo=lancamento"
            className="block max-w-2xl mx-auto mb-8 rounded-2xl border border-amber-300/90 dark:border-amber-400/40 bg-gradient-to-br from-amber-50 via-amber-50/90 to-orange-50/70 dark:from-amber-500/15 dark:via-amber-500/10 dark:to-amber-500/5 backdrop-blur-md p-4 text-left hover:border-amber-400 dark:hover:border-amber-400/70 hover:scale-[1.01] transition-all cursor-pointer group shadow-xs dark:shadow-none"
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5 mb-1">
              <Rocket className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 group-hover:translate-x-0.5 transition-transform" />
              OFERTA DE LANÇAMENTO ATIVA · Clique para aproveitar
            </div>
            <p className="text-xs sm:text-sm text-amber-950 dark:text-amber-100 font-medium leading-relaxed">
              Plano <strong className="font-bold">Master</strong> com condição especial: <strong className="font-bold tabular-nums">R$ 79,90/mês nos primeiros 3 meses</strong>. Depois, <span className="tabular-nums">R$ 119,00/mês</span>. Experimente com 7 dias grátis →
            </p>
          </Link>

          {/* Highlights checkmark grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 max-w-3xl mx-auto mb-10">
            {HIGHLIGHTS.map((h) => (
              <div
                key={h}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-white/[0.03] border border-slate-200/90 dark:border-white/8 text-left shadow-xs dark:shadow-none"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-300 flex-shrink-0" strokeWidth={1.75} />
                <span className="text-[13px] font-semibold text-slate-800 dark:text-white/85">{h}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mb-8">
            <GlowButton to="/checkout?promo=lancamento" className="w-full sm:w-auto">
              Experimentar 7 dias grátis
            </GlowButton>
            <GlowButton to="/login" variant="ghost" className="w-full sm:w-auto">
              Entrar na minha conta
            </GlowButton>
            <GlowButton to="/demo/dashboard" variant="ghost" className="w-full sm:w-auto">
              Ver demonstração
            </GlowButton>
          </div>

          <div className="inline-flex items-center justify-center gap-2 text-xs text-slate-600 dark:text-white/60">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-300" strokeWidth={1.75} />
            <span>Sem fidelidade · Cancele quando quiser direto no painel</span>
          </div>
        </motion.div>
      </div>
    </section>
  );
}