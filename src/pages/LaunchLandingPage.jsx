// Landing de LANÇAMENTO — segunda landing premium do O CORTE.
//
// Reutiliza o mesmo padrão visual da landing principal (PremiumBackground,
// PremiumNav, PremiumFooter, GlowButton, SectionBadge) e apresenta a oferta
// de lançamento do Plano Master (R$ 79,90/mês nos primeiros 3 meses, depois R$ 119,00/mês).
//
// Para alternar entre /landing default e launch, ver `landing_mode` na FeatureFlag.

import { useEffect } from 'react';

import PremiumBackground from '@/components/landing/PremiumBackground';
import PremiumNav from '@/components/landing/PremiumNav';
import PremiumFooter from '@/components/landing/PremiumFooter';

import LaunchHero from '@/components/launch/LaunchHero';
import LaunchProblems from '@/components/launch/LaunchProblems';
import LaunchSolution from '@/components/launch/LaunchSolution';
import LaunchBenefits from '@/components/launch/LaunchBenefits';
import LaunchOffer from '@/components/launch/LaunchOffer';
import LaunchSocialProof from '@/components/launch/LaunchSocialProof';
import LaunchFAQ from '@/components/launch/LaunchFAQ';
import LaunchFinalCTA from '@/components/launch/LaunchFinalCTA';

import { captureReferralFromUrl } from '@/lib/referralTracking';

export default function LaunchLandingPage() {
  useEffect(() => {
    try {
      captureReferralFromUrl();
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const refParam = params.get('ref');
        if (refParam) {
          localStorage.setItem('partner_ref', refParam.trim());
        }
      }
    } catch (_) {}
  }, []);

  // SEO + título
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'O CORTE — Oferta de Lançamento · Plano Master R$ 79,90/mês';
    const prevDesc = document.querySelector('meta[name="description"]')?.getAttribute('content');
    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement('meta');
      metaDesc.setAttribute('name', 'description');
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute(
      'content',
      'OFERTA DE LANÇAMENTO ATIVA: Plano Master com condição especial: R$ 79,90/mês nos primeiros 3 meses. Depois, R$ 119,00/mês. Experimente com 7 dias grátis.'
    );
    return () => {
      document.title = prevTitle;
      if (prevDesc) metaDesc.setAttribute('content', prevDesc);
    };
  }, []);

  return (
    <div className="relative min-h-screen bg-[#F4F7FB] dark:bg-[#070B14] text-slate-900 dark:text-white font-inter antialiased selection:bg-[#2563EB]/25 dark:selection:bg-[#2563EB]/40 selection:text-slate-900 dark:selection:text-white">
      <PremiumBackground />
      <PremiumNav />
      <main className="relative">
        <LaunchHero />
        <LaunchProblems />
        <LaunchSolution />
        <LaunchBenefits />
        <LaunchOffer />
        <LaunchSocialProof />
        <LaunchFAQ />
        <LaunchFinalCTA />
      </main>
      <PremiumFooter />
    </div>
  );
}