// Seção de validação em lançamento — sem depoimentos, nomes, barbearias ou métricas inventadas.
import { Quote } from 'lucide-react';
import SectionBadge from './SectionBadge';
import { BlurReveal, SpotlightCard } from '@/components/motion/MotionPrimitives';

const EMPTY_SLOTS = [1, 2, 3];

export default function PremiumTestimonials() {
  return (
    <section className="relative py-24 md:py-32 px-5 md:px-8">
      <div className="max-w-7xl mx-auto">
        <BlurReveal inView className="text-center mb-14 max-w-2xl mx-auto">
          <div className="flex justify-center mb-5"><SectionBadge>Primeiras barbearias</SectionBadge></div>
          <h2 className="text-4xl md:text-5xl font-extrabold tracking-[-0.025em] mb-4">
            <span className="bg-gradient-to-b from-slate-900 to-slate-700 dark:from-white dark:to-white/75 bg-clip-text text-transparent">
              Construído com foco na operação real.
            </span>
          </h2>
          <p className="text-slate-600 dark:text-slate-300/75 text-base md:text-lg">
            O CORTE está em fase de lançamento. Os relatos e avaliações das primeiras barbearias usuárias serão exibidos aqui assim que validados.
          </p>
        </BlurReveal>

        <div className="grid md:grid-cols-3 gap-5">
          {EMPTY_SLOTS.map((slot, i) => (
            <BlurReveal key={slot} inView delay={i * 0.08} y={14}>
              <SpotlightCard hoverLift={false} className="rounded-3xl border-dashed p-6 h-full">
                <div className="flex items-center justify-between mb-5">
                  <Quote className="w-6 h-6 text-slate-300 dark:text-white/15" strokeWidth={1.75} />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Em breve
                  </span>
                </div>
                <div className="space-y-2.5 mb-6">
                  <div className="h-2.5 rounded-full bg-slate-200/80 dark:bg-white/[0.06] w-full" />
                  <div className="h-2.5 rounded-full bg-slate-200/80 dark:bg-white/[0.06] w-11/12" />
                  <div className="h-2.5 rounded-full bg-slate-200/80 dark:bg-white/[0.06] w-4/5" />
                </div>
                <div className="flex items-center gap-3 pt-4 border-t border-slate-200 dark:border-white/[0.06]">
                  <div className="w-9 h-9 rounded-full bg-slate-200/90 dark:bg-white/[0.08] border border-slate-300/70 dark:border-white/10" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-2.5 rounded-full bg-slate-200/90 dark:bg-white/[0.08] w-28" />
                    <div className="h-2 rounded-full bg-slate-200/70 dark:bg-white/[0.05] w-36" />
                  </div>
                </div>
              </SpotlightCard>
            </BlurReveal>
          ))}
        </div>
      </div>
    </section>
  );
}