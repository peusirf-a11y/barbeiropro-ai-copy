// Lista de alertas do sistema (Master). Mostra alertas ativos em tempo real (vencidas, trials, etc.) + alertas persistidos.
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Link } from 'react-router-dom';
import { AlertTriangle, AlertCircle, Info, CheckCheck, X, ChevronRight } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { mergeMasterAlerts } from '@/lib/masterAlerts';

const severityMeta = {
  critical: { icon: AlertCircle, color: 'text-red-600 bg-red-50 border-red-200' },
  warning: { icon: AlertTriangle, color: 'text-amber-600 bg-amber-50 border-amber-200' },
  info: { icon: Info, color: 'text-blue-600 bg-blue-50 border-blue-200' },
};

// Labels amigáveis por tipo — evita expor o enum cru na UI.
const typeLabels = {
  past_due_subscriptions: 'Assinaturas vencidas',
  trial_ending_soon: 'Trials expirando',
  pending_subaccounts: 'Subcontas pendentes',
  rejected_subaccounts: 'Subcontas rejeitadas',
  pending_partners: 'Parceiros pendentes',
  payment_failed: 'Pagamento falhou',
  company_blocked: 'Empresa bloqueada',
  subscription_canceled: 'Assinatura cancelada',
  critical_error: 'Erro crítico',
  abnormal_usage: 'Uso anormal',
  asaas_env_mismatch: '⚠️ Asaas ambiente errado',
  info: 'Informação',
};

function formatAlertDate(rawDate) {
  if (!rawDate) return null;
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return format(parsed, "d/MM 'às' HH:mm", { locale: ptBR });
}

export default function SystemAlertsList() {
  const qc = useQueryClient();
  const { data: persistedAlerts = [], isLoading: isLoadingAlerts } = useQuery({
    queryKey: ['system-alerts'],
    queryFn: () => base44.entities.SystemAlert.list('-created_date', 50),
    refetchInterval: 60_000,
  });

  const { data: metrics, isLoading: isLoadingMetrics } = useQuery({
    queryKey: ['master-metrics'],
    queryFn: async () => (await base44.functions.invoke('getMasterMetrics', {})).data,
    refetchInterval: 60_000,
  });

  const { allAlerts, unreadCount, hasAnyAlert } = mergeMasterAlerts({
    metrics,
    systemAlerts: persistedAlerts,
  });

  const unreadPersisted = persistedAlerts.filter((a) => !a.read);

  const markRead = useMutation({
    mutationFn: (id) => base44.entities.SystemAlert.update(id, { read: true, read_at: new Date().toISOString() }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['system-alerts'] }),
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      await Promise.all(
        unreadPersisted.map((a) =>
          base44.entities.SystemAlert.update(a.id, { read: true, read_at: new Date().toISOString() })
        )
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['system-alerts'] }),
  });

  const isLoading = (isLoadingAlerts || isLoadingMetrics) && !hasAnyAlert;

  return (
    <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-[var(--shadow-sm)]">
      <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-bold text-foreground text-lg tracking-tight">Alertas do sistema</h2>
          {unreadCount > 0 && (
            <span className="text-[11px] font-bold px-2 py-0.5 bg-red-500 text-white rounded-full shadow-[0_2px_6px_rgba(239,68,68,0.4)]">{unreadCount}</span>
          )}
        </div>
        {unreadPersisted.length > 0 && (
          <button
            onClick={() => markAllRead.mutate()}
            disabled={markAllRead.isPending}
            className="text-xs font-semibold text-[#2563EB] hover:underline flex items-center gap-1 disabled:opacity-50"
          >
            <CheckCheck className="w-3.5 h-3.5" /> Marcar todos como lidos
          </button>
        )}
      </div>
      <div className="divide-y divide-border max-h-[480px] overflow-y-auto">
        {isLoading && <div className="p-6 text-center text-sm text-muted-foreground">Carregando…</div>}
        {!isLoading && !hasAnyAlert && (
          <div className="p-12 text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 ring-1 ring-emerald-100 flex items-center justify-center mx-auto mb-3">
              <CheckCheck className="w-7 h-7 text-emerald-600" />
            </div>
            <div className="text-sm font-semibold text-foreground">Nenhum alerta. Tudo certo!</div>
          </div>
        )}
        {allAlerts.map((a) => {
          const meta = severityMeta[a.severity] || severityMeta.warning;
          const Icon = meta.icon;
          const formattedDate = formatAlertDate(a.created_date || a.created_at);
          const subLabel = a.isLiveMetricAlert
            ? `${typeLabels[a.type] || a.type} · Ativo agora`
            : `${typeLabels[a.type] || a.type}${formattedDate ? ` · ${formattedDate}` : ''}`;

          return (
            <div
              key={a.id}
              className={`p-4 flex items-start gap-3 transition-colors ${
                a.severity === 'critical' && !a.read
                  ? 'bg-red-500/10'
                  : !a.read
                    ? 'bg-amber-500/10'
                    : 'hover:bg-muted/40'
              }`}
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border ${meta.color}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-foreground">{a.message}</div>
                <div className="text-[11px] text-muted-foreground mt-0.5 font-medium">{subLabel}</div>
              </div>
              {a.isLiveMetricAlert && a.to ? (
                <Link
                  to={a.to}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline flex-shrink-0 self-center"
                >
                  Ver <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              ) : (
                !a.read && (
                  <button
                    onClick={() => markRead.mutate(a.id)}
                    className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg flex-shrink-0 transition-colors"
                    title="Marcar como lido"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}