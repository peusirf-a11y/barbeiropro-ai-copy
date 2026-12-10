// FAQ accordion premium
import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, HelpCircle } from 'lucide-react';
import SectionBadge from '@/components/landing/SectionBadge';

const FAQ = [
  {
    q: 'Preciso instalar algo?',
    a: 'Não. O CORTE é 100% web — funciona direto no navegador, sem instalação. Você acessa pelo computador, tablet ou celular com o mesmo login.',
  },
  {
    q: 'Funciona no celular?',
    a: 'Sim, a plataforma foi desenhada mobile-first. Toda a operação cabe na palma da mão: agenda, caixa, clientes, relatórios.',
  },
  {
    q: 'Posso cancelar quando quiser?',
    a: 'Sim, sem multa e sem fidelidade. O cancelamento é feito diretamente pelo painel da sua conta.',
  },
  {
    q: 'Quanto tempo leva para configurar?',
    a: 'A configuração inicial é guiada em poucos passos: você cadastra a barbearia, adiciona serviços, equipe e horários de atendimento para começar a usar.',
  },
  {
    q: 'Preciso ter CNPJ?',
    a: 'Não é obrigatório. Você pode cadastrar e conectar sua conta Asaas pessoal (CPF / autônomo) ou empresarial (CNPJ — MEI, ME ou outras) para receber via Pix e cartão.',
  },
  {
    q: 'Existe suporte?',
    a: 'Sim. Suporte humano por WhatsApp e e-mail durante o horário comercial, com base de conhecimento e tutoriais disponíveis a qualquer hora.',
  },
];

function FAQItem({ q, a, open, onToggle }) {
  return (
    <div className="rounded-2xl border border-slate-200/90 dark:border-white/8 bg-white dark:bg-white/[0.025] backdrop-blur-md overflow-hidden shadow-xs dark:shadow-none">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors"
      >
        <span className="text-[15px] font-semibold text-slate-900 dark:text-white">{q}</span>
        <span
          className={`flex-shrink-0 w-7 h-7 rounded-full border border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-white/[0.04] flex items-center justify-center transition-transform duration-300 ${
            open ? 'rotate-45 border-[#2563EB]/50 bg-blue-50 dark:border-[#60A5FA]/40 dark:bg-[#60A5FA]/10' : ''
          }`}
        >
          <Plus className="w-4 h-4 text-slate-700 dark:text-white/80" />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 text-sm text-slate-600 dark:text-white/65 leading-relaxed">{a}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function LaunchFAQ() {
  const [open, setOpen] = useState(0);

  return (
    <section id="faq" className="relative py-24 px-5 md:px-8">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-12">
          <div className="flex justify-center mb-5">
            <SectionBadge icon={HelpCircle}>Perguntas frequentes</SectionBadge>
          </div>
          <h2 className="text-4xl md:text-5xl font-black tracking-[-0.02em] mb-4">
            <span className="bg-gradient-to-b from-slate-900 to-slate-700 dark:from-white dark:to-white/70 bg-clip-text text-transparent">
              Tira-dúvidas rápido
            </span>
          </h2>
        </div>

        <div className="space-y-3">
          {FAQ.map((item, i) => (
            <FAQItem
              key={item.q}
              q={item.q}
              a={item.a}
              open={open === i}
              onToggle={() => setOpen(open === i ? -1 : i)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}