import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  PhoneOff,
  Star,
  TrendingUp,
  Zap,
} from 'lucide-react';

const ICON_BY_KIND = {
  vip: {
    Icon: Star,
    iconClass: 'text-amber-600 dark:text-amber-300',
    boxClass: 'bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-400/25',
  },
  inactive: {
    Icon: AlertCircle,
    iconClass: 'text-orange-600 dark:text-orange-300',
    boxClass: 'bg-orange-50 dark:bg-orange-500/15 border border-orange-200/80 dark:border-orange-400/25',
  },
  weak_hours: {
    Icon: TrendingUp,
    iconClass: 'text-[#2563EB] dark:text-[#93C5FD]',
    boxClass: 'bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/25',
  },
  unsold: {
    Icon: Zap,
    iconClass: 'text-violet-600 dark:text-violet-300',
    boxClass: 'bg-violet-50 dark:bg-violet-500/15 border border-violet-200/80 dark:border-violet-400/25',
  },
};

function readContactedMap(storageKey) {
  if (typeof window === 'undefined' || !storageKey) return {};
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export default function AIGrowthFeed({
  insights = [],
  isLoading = false,
  hasRealCustomers = false,
  sessionScopeKey = 'default',
}) {
  const storageKey = `ocorte_aigrowth_contacted_${sessionScopeKey}`;
  const [contacted, setContacted] = useState(() => readContactedMap(storageKey));
  const [expandedPreviewId, setExpandedPreviewId] = useState(null);

  useEffect(() => {
    setContacted(readContactedMap(storageKey));
  }, [storageKey]);

  const markContacted = (insightId, customerId) => {
    const key = `${insightId}:${customerId}`;
    setContacted((prev) => {
      const next = { ...prev, [key]: Date.now() };
      try {
        window.sessionStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignora erro de quota/privacidade do sessionStorage
      }
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="grid gap-5" aria-busy="true" aria-label="Carregando insights">
        {[0, 1].map((skeleton) => (
          <div
            key={skeleton}
            className="rounded-2xl border border-[#E5E7EF] dark:border-white/10 bg-white dark:bg-[#171827] p-5 sm:p-6 animate-pulse"
          >
            <div className="flex items-start gap-4 mb-5">
              <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-white/10 flex-shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-56 rounded bg-slate-200 dark:bg-white/10" />
                <div className="h-3 w-80 max-w-full rounded bg-slate-100 dark:bg-white/[0.06]" />
              </div>
              <div className="h-7 w-8 rounded bg-slate-200 dark:bg-white/10" />
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border-t border-slate-100 dark:border-white/[0.06]">
              {[0, 1, 2].map((row) => (
                <div key={row} className="py-3 flex items-center justify-between gap-3">
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-36 rounded bg-slate-200 dark:bg-white/10" />
                    <div className="h-3 w-48 rounded bg-slate-100 dark:bg-white/[0.06]" />
                  </div>
                  <div className="h-10 w-28 rounded-xl bg-slate-200 dark:bg-white/10" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (!insights || insights.length === 0) {
    return (
      <div className="rounded-2xl border border-[#E5E7EF] dark:border-white/10 bg-white dark:bg-[#171827] p-10 sm:p-14 text-center shadow-[var(--shadow-sm)]">
        <div className="w-12 h-12 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-400/25 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <CheckCircle className="w-6 h-6 text-emerald-600 dark:text-emerald-300" strokeWidth={1.75} />
        </div>
        <h3 className="font-bold text-[#171827] dark:text-white text-base mb-1.5">
          Tudo certo por enquanto!
        </h3>
        <p className="text-[#55596A] dark:text-slate-300 text-sm max-w-md mx-auto leading-relaxed">
          {!hasRealCustomers
            ? 'Cadastre clientes e registre atendimentos reais para que o AI Growth sugira ações diretas de retenção.'
            : 'Nenhum alerta pendente na operação real agora. Continue registrando atendimentos para novas oportunidades.'}
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      {insights.map((insight) => {
        const visual = ICON_BY_KIND[insight.kind] || ICON_BY_KIND.weak_hours;
        const Icon = visual.Icon;
        const clients = Array.isArray(insight.clients) ? insight.clients : [];
        const contactedCount = clients.filter((c) => Boolean(contacted[`${insight.id}:${c.id}`])).length;
        const isPreviewOpen = expandedPreviewId === insight.id;

        return (
          <section
            key={insight.id}
            data-testid={`ai-growth-card-${insight.id}`}
            className="rounded-2xl border border-[#E5E7EF] dark:border-white/10 bg-white dark:bg-[#171827] shadow-[var(--shadow-sm)] transition-colors"
          >
            {/* Cabeçalho do Insight */}
            <div className="p-5 sm:p-6">
              <div className="flex items-start gap-3.5 sm:gap-4">
                <div
                  className={`w-10 h-10 sm:w-11 sm:h-11 ${visual.boxClass} rounded-xl flex items-center justify-center flex-shrink-0`}
                >
                  <Icon className={`w-5 h-5 ${visual.iconClass}`} strokeWidth={1.75} aria-hidden="true" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs font-medium mb-1">
                    <span
                      className={
                        insight.priority === 'alta'
                          ? 'text-rose-600 dark:text-rose-300 font-semibold'
                          : 'text-amber-700 dark:text-amber-300 font-semibold'
                      }
                    >
                      {insight.priority === 'alta' ? 'Prioridade alta' : 'Prioridade média'}
                    </span>
                    {clients.length > 0 && (
                      <>
                        <span className="text-slate-300 dark:text-white/25" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#55596A] dark:text-slate-400 tabular-nums">
                          {clients.length === 1
                            ? '1 cliente sugerido'
                            : `${clients.length} clientes sugeridos`}
                          {insight.totalMatches > clients.length ? ` de ${insight.totalMatches}` : ''}
                        </span>
                      </>
                    )}
                    {contactedCount > 0 && (
                      <>
                        <span className="text-slate-300 dark:text-white/25" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-300 font-semibold tabular-nums">
                          {contactedCount} de {clients.length} contatados
                        </span>
                      </>
                    )}
                  </div>

                  <h3 className="font-bold text-base sm:text-[17px] text-[#171827] dark:text-white leading-snug">
                    {insight.title}
                  </h3>
                  <p className="text-sm text-[#55596A] dark:text-slate-300 mt-1 leading-relaxed">
                    {insight.description}
                  </p>
                </div>

                <div className="text-2xl font-black text-[#2563EB] dark:text-[#93C5FD] flex-shrink-0 tracking-tight tabular-nums">
                  {insight.count}
                </div>
              </div>
            </div>

            {/* Lista de Clientes Reais Acionáveis (até 5 por card) */}
            <div className="border-t border-slate-100 dark:border-white/[0.07]">
              {clients.length > 0 ? (
                <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {clients.map((client) => {
                    const isContacted = Boolean(contacted[`${insight.id}:${client.id}`]);

                    return (
                      <li
                        key={`${insight.id}-${client.id}`}
                        data-testid={`ai-growth-client-${insight.id}-${client.id}`}
                        className={`px-5 sm:px-6 py-3.5 flex items-center justify-between gap-3 transition-colors duration-150 ${
                          isContacted
                            ? 'bg-emerald-50/50 dark:bg-emerald-500/[0.05]'
                            : 'hover:bg-slate-50/80 dark:hover:bg-white/[0.025]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-sm text-[#171827] dark:text-white truncate">
                              {client.name}
                            </span>
                            {isContacted && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
                                <Check className="w-3.5 h-3.5" strokeWidth={2.25} aria-hidden="true" />
                                Contatado
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#55596A] dark:text-slate-400 mt-0.5 truncate tabular-nums">
                            {client.metaText}
                          </div>
                        </div>

                        {client.whatsappUrl ? (
                          <a
                            href={client.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => markContacted(insight.id, client.id)}
                            aria-label={`Enviar WhatsApp para ${client.name}`}
                            className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-4 rounded-xl text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#171827] ${
                              isContacted
                                ? 'border border-emerald-300 dark:border-emerald-500/35 bg-white dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/20'
                                : 'bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white shadow-xs'
                            }`}
                          >
                            <MessageCircle className="w-4 h-4 flex-shrink-0" strokeWidth={2} aria-hidden="true" />
                            <span>{isContacted ? 'Reenviar' : 'WhatsApp'}</span>
                          </a>
                        ) : (
                          <span
                            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl text-xs font-medium text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] whitespace-nowrap shrink-0 cursor-not-allowed"
                            title="Cadastre o telefone deste cliente para enviar via WhatsApp"
                          >
                            <PhoneOff className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>Sem telefone</span>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="px-5 sm:px-6 py-4 text-xs text-[#55596A] dark:text-slate-400">
                  Nenhum cliente real com histórico suficiente para sugerir nesta ação ainda.
                </div>
              )}

              {/* Rodapé discreto para visualizar o texto da mensagem personalizada */}
              {insight.sampleMessage && (
                <div className="border-t border-slate-100 dark:border-white/[0.06] px-5 sm:px-6 py-2.5">
                  <button
                    type="button"
                    onClick={() => setExpandedPreviewId(isPreviewOpen ? null : insight.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#55596A] dark:text-slate-400 hover:text-[#171827] dark:hover:text-white transition-colors py-1 cursor-pointer"
                    aria-expanded={isPreviewOpen}
                  >
                    {isPreviewOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{isPreviewOpen ? 'Ocultar prévia da mensagem' : 'Ver prévia da mensagem enviada'}</span>
                  </button>
                  {isPreviewOpen && (
                    <p className="mt-2 pb-1 text-xs text-[#55596A] dark:text-slate-300 whitespace-pre-line leading-relaxed">
                      {insight.sampleMessage}
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
