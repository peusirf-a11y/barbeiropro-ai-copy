// MasterCriticalAlerts — banner de alertas críticos no topo do dashboard.
// Usa a mesma fonte unificada de alertas de SystemAlertsList (métricas ao vivo + alertas críticos persistidos).
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, Wallet, AlertCircle, ChevronRight } from 'lucide-react';
import { mergeMasterAlerts } from '@/lib/masterAlerts';

const TONES = {
  red: 'border-red-200 bg-red-50 text-red-900',
  amber: 'border-amber-200 bg-amber-50 text-amber-900',
  blue: 'border-blue-200 bg-blue-50 text-blue-900',
};

const ICON_TONE = {
  red: 'bg-red-100 text-red-700',
  amber: 'bg-amber-100 text-amber-700',
  blue: 'bg-blue-100 text-blue-700',
};

const ALERT_ICONS = {
  past_due_subscriptions: AlertCircle,
  trial_ending_soon: Clock,
  pending_subaccounts: Wallet,
  rejected_subaccounts: AlertTriangle,
  pending_partners: AlertCircle,
};

export default function MasterCriticalAlerts() {
  const { data: metrics } = useQuery({
    queryKey: ['master-metrics'],
    queryFn: async () => (await base44.functions.invoke('getMasterMetrics', {})).data,
    refetchInterval: 60_000,
  });

  const { data: systemAlerts = [] } = useQuery({
    queryKey: ['system-alerts'],
    queryFn: () => base44.entities.SystemAlert.list('-created_date', 50),
    refetchInterval: 60_000,
  });

  if (!metrics && systemAlerts.length === 0) return null;

  const { criticalBannerAlerts: alerts } = mergeMasterAlerts({ metrics, systemAlerts });

  if (alerts.length === 0) return null;

  return (
    <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-[var(--shadow-sm)]">
      <div className="p-4 sm:p-5 border-b border-border flex items-center gap-2">
        <div className="w-8 h-8 rounded-lg bg-red-50 ring-1 ring-red-100 flex items-center justify-center">
          <AlertTriangle className="w-4 h-4 text-red-600" />
        </div>
        <div>
          <h2 className="font-bold text-foreground text-lg tracking-tight">Alertas críticos</h2>
          <p className="text-[11px] text-muted-foreground">Itens que exigem ação imediata</p>
        </div>
        <span className="ml-auto text-[11px] font-bold px-2 py-0.5 bg-red-500 text-white rounded-full shadow-[0_2px_6px_rgba(239,68,68,0.4)]">
          {alerts.length}
        </span>
      </div>
      <div className="divide-y divide-border">
        {alerts.map((a) => {
          const Icon = ALERT_ICONS[a.type] || AlertTriangle;
          const content = (
            <>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${ICON_TONE[a.tone] || ICON_TONE.red}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold truncate">{a.title}</div>
                <div className="text-[11px] opacity-80 mt-0.5">{a.desc}</div>
              </div>
              {a.to && <ChevronRight className="w-4 h-4 opacity-60 flex-shrink-0" />}
            </>
          );

          if (a.to) {
            return (
              <Link
                key={a.id}
                to={a.to}
                className={`flex items-center gap-3 p-4 border-l-4 ${TONES[a.tone] || TONES.red} hover:brightness-95 transition-all`}
              >
                {content}
              </Link>
            );
          }

          return (
            <div
              key={a.id}
              className={`flex items-center gap-3 p-4 border-l-4 ${TONES[a.tone] || TONES.red}`}
            >
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
}