import { Link } from 'react-router-dom';
import { AlertTriangle, CreditCard, LogOut, ArrowRight, XCircle } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useCompany } from '@/hooks/useCompany';
import Logo from '@/components/Logo';

export default function AssinaturaBloqueada() {
  const { company, role } = useCompany();
  const subStatus = String(company?.subscription_status || '').toLowerCase();
  const billStatus = String(company?.billing_status || '').toUpperCase();
  const compStatus = String(company?.status || '').toLowerCase();

  const isCanceled =
    subStatus === 'canceled' ||
    subStatus === 'cancelled' ||
    billStatus === 'CANCELED' ||
    billStatus === 'CANCELLED' ||
    compStatus === 'inactive';

  const isManuallyBlocked = compStatus === 'blocked' || billStatus === 'BLOCKED';
  const canManageSubscription = !role || role === 'owner' || role === 'admin';

  const title = isCanceled
    ? 'Assinatura cancelada'
    : isManuallyBlocked
    ? 'Acesso suspenso'
    : 'Acesso pausado';

  const description = isCanceled
    ? 'Sua assinatura foi cancelada e o acesso desta barbearia ao O CORTE está inativo. Escolha um plano para reativar seu acesso imediatamente.'
    : isManuallyBlocked
    ? 'O acesso desta barbearia foi temporariamente suspenso. Entre em contato com o suporte ou verifique sua assinatura.'
    : 'Sua assinatura está com pendência de pagamento. Para continuar usando o O CORTE, regularize sua assinatura.';

  return (
    <div className="min-h-screen bg-[#F8F7F3] dark:bg-[#050816] font-inter flex flex-col transition-colors">
      <header className="bg-white dark:bg-[#0B1121] border-b border-black/5 dark:border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-8 h-8 bg-black rounded-lg flex items-center justify-center overflow-hidden">
              <Logo size={32} className="rounded-none" />
            </div>
            <span className="font-bold text-[15px] text-[#0F172A] dark:text-white">O CORTE</span>
          </Link>
          <button
            onClick={() => base44.auth.logout()}
            className="text-xs text-gray-500 dark:text-slate-400 hover:text-red-500 dark:hover:text-red-400 flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Sair
          </button>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="max-w-lg w-full bg-white dark:bg-[#0B1121] rounded-3xl border border-black/8 dark:border-white/10 p-8 sm:p-10 text-center shadow-card-lg">
          <div
            className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-5 ${
              isCanceled
                ? 'bg-red-100 dark:bg-red-500/20'
                : 'bg-amber-100 dark:bg-amber-500/20'
            }`}
          >
            {isCanceled ? (
              <XCircle className="w-9 h-9 text-red-600 dark:text-red-400" />
            ) : (
              <AlertTriangle className="w-9 h-9 text-amber-600 dark:text-amber-400" />
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#0F172A] dark:text-white mb-3">
            {title}
          </h1>
          <p className="text-gray-500 dark:text-slate-400 mb-6 leading-relaxed">
            {description}
          </p>

          <div
            className={`rounded-xl p-4 mb-6 text-left border ${
              isCanceled
                ? 'bg-red-50 dark:bg-red-500/15 border-red-200 dark:border-red-500/30'
                : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30'
            }`}
          >
            <div
              className={`text-xs font-bold uppercase tracking-wide mb-1.5 ${
                isCanceled
                  ? 'text-red-800 dark:text-red-300'
                  : 'text-amber-800 dark:text-amber-300'
              }`}
            >
              {isCanceled ? 'Status da conta' : 'O que aconteceu?'}
            </div>
            <p
              className={`text-sm leading-relaxed ${
                isCanceled
                  ? 'text-red-900 dark:text-red-100'
                  : 'text-amber-900 dark:text-amber-100'
              }`}
            >
              {isCanceled
                ? 'O cancelamento desativou imediatamente o acesso ao painel da barbearia e interrompeu as próximas cobranças.'
                : 'Não conseguimos confirmar o pagamento do seu plano. Pode ser cartão expirado, sem saldo ou assinatura bloqueada.'}
            </p>
          </div>

          {canManageSubscription ? (
            <Link
              to="/app/configuracoes/assinatura"
              className="w-full bg-[#2563EB] hover:bg-[#1d4ed8] text-white font-bold py-3.5 rounded-xl text-sm transition-all shadow-brand flex items-center justify-center gap-2"
            >
              <CreditCard className="w-4 h-4" />
              {isCanceled ? 'Reativar assinatura' : 'Gerenciar assinatura'}
              <ArrowRight className="w-4 h-4" />
            </Link>
          ) : (
            <p className="text-xs text-gray-500 dark:text-slate-400">
              Solicite ao proprietário da barbearia a reativação da assinatura.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}