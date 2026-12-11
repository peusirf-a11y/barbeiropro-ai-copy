import { useEffect, useState } from 'react';
import PostCheckoutAccessCard, { PostCheckoutPageShell } from '@/components/onboarding/PostCheckoutAccessCard';
import { flushPendingRegistration, trackMetaPageView } from '@/lib/metaPixel';

const PLAN_LABELS = {
  classico: 'Clássico',
  master: 'Master',
  exclusivo: 'Exclusivo',
  starter: 'Starter',
  pro: 'Master',
  enterprise: 'Enterprise',
};

export default function CheckoutSuccess() {
  // Captura os parâmetros uma única vez: a query contém dados pessoais
  // e é removida da URL antes de qualquer evento do Meta Pixel.
  const [{ email, planName }] = useState(() => {
    const params = new URLSearchParams(
      typeof window !== 'undefined' ? window.location.search : ''
    );
    const planKey = (params.get('plano') || params.get('plan') || 'master').toLowerCase();
    return {
      email: params.get('email') || '',
      planName: PLAN_LABELS[planKey] || 'Master',
    };
  });

  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    trackMetaPageView('/checkout/sucesso', { afterUrlSanitized: true });
    // CompleteRegistration somente se houver cadastro confirmado pendente
    // (registrado após o sucesso de POST /api/subscribe no checkout).
    flushPendingRegistration();
  }, []);

  return (
    <PostCheckoutPageShell>
      <PostCheckoutAccessCard email={email} planName={planName} />
    </PostCheckoutPageShell>
  );
}
