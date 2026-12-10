// src/lib/masterAlerts.js
// Fonte única de verdade para os alertas exibidos no painel Master
// (Alertas críticos no topo e lista de Alertas do sistema).

export function buildMasterLiveAlerts(metrics) {
  if (!metrics) return [];

  const alerts = [];

  if (Number(metrics.past_due || 0) > 0) {
    const count = Number(metrics.past_due);
    const amountFormatted = Number(metrics.past_due_revenue || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 0,
    });
    const title = `${count} ${count === 1 ? 'assinatura vencida' : 'assinaturas vencidas'}`;
    const desc = `R$ ${amountFormatted} em risco`;

    alerts.push({
      id: 'live:past_due',
      isLiveMetricAlert: true,
      severity: 'critical',
      tone: 'red',
      type: 'past_due_subscriptions',
      title,
      desc,
      message: `${title} — ${desc}`,
      to: '/master/assinaturas',
      read: false,
    });
  }

  if (Number(metrics.trial_ending_soon || 0) > 0) {
    const count = Number(metrics.trial_ending_soon);
    const title = `${count} ${count === 1 ? 'trial expira' : 'trials expiram'} em 3 dias`;
    const desc = 'Acompanhe conversão';

    alerts.push({
      id: 'live:trial_ending_soon',
      isLiveMetricAlert: true,
      severity: 'warning',
      tone: 'amber',
      type: 'trial_ending_soon',
      title,
      desc,
      message: `${title} — ${desc}`,
      to: '/master/barbearias?status=trialing',
      read: false,
    });
  }

  if (Number(metrics.pending_subaccounts || 0) > 0) {
    const count = Number(metrics.pending_subaccounts);
    const title = `${count} ${count === 1 ? 'subconta Asaas pendente' : 'subcontas Asaas pendentes'}`;
    const desc = 'Aguardando KYC';

    alerts.push({
      id: 'live:pending_subaccounts',
      isLiveMetricAlert: true,
      severity: 'warning',
      tone: 'amber',
      type: 'pending_subaccounts',
      title,
      desc,
      message: `${title} — ${desc}`,
      to: '/master/barbearias?subaccount=pending',
      read: false,
    });
  }

  if (Number(metrics.rejected_subaccounts || 0) > 0) {
    const count = Number(metrics.rejected_subaccounts);
    const title = `${count} ${count === 1 ? 'subconta rejeitada' : 'subcontas rejeitadas'}`;
    const desc = 'Revisão manual necessária';

    alerts.push({
      id: 'live:rejected_subaccounts',
      isLiveMetricAlert: true,
      severity: 'critical',
      tone: 'red',
      type: 'rejected_subaccounts',
      title,
      desc,
      message: `${title} — ${desc}`,
      to: '/master/barbearias?subaccount=rejected',
      read: false,
    });
  }

  if (Number(metrics.pending_partners || 0) > 0) {
    const count = Number(metrics.pending_partners);
    const title = `${count} ${count === 1 ? 'parceiro aguardando' : 'parceiros aguardando'} aprovação`;
    const desc = 'Programa de indicações';

    alerts.push({
      id: 'live:pending_partners',
      isLiveMetricAlert: true,
      severity: 'info',
      tone: 'blue',
      type: 'pending_partners',
      title,
      desc,
      message: `${title} — ${desc}`,
      to: '/master/partners',
      read: false,
    });
  }

  return alerts;
}

export function mergeMasterAlerts({ metrics, systemAlerts = [] } = {}) {
  const liveAlerts = buildMasterLiveAlerts(metrics);
  const persistedAlerts = Array.isArray(systemAlerts) ? systemAlerts : [];
  const allAlerts = [...liveAlerts, ...persistedAlerts];
  const criticalPersistedAlerts = persistedAlerts
    .filter((a) => !a.read && a.severity === 'critical')
    .map((a) => ({
      id: a.id,
      isLiveMetricAlert: false,
      severity: 'critical',
      tone: 'red',
      type: a.type || 'critical_error',
      title: a.message || 'Alerta crítico do sistema',
      desc: 'Alerta registrado pelo sistema',
      to: null,
      read: false,
    }));

  const criticalBannerAlerts = [...liveAlerts, ...criticalPersistedAlerts];
  const unreadPersistedCount = persistedAlerts.filter((a) => !a.read).length;
  const unreadCount = liveAlerts.length + unreadPersistedCount;

  return {
    liveAlerts,
    persistedAlerts,
    allAlerts,
    criticalBannerAlerts,
    unreadCount,
    hasAnyAlert: allAlerts.length > 0,
  };
}
