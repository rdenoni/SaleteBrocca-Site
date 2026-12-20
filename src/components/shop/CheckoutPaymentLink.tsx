"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { captureCampaignParams, decorateCheckoutUrl, readCampaignParams } from "@/lib/campaign-params";
import { hasConsent, onConsentChange } from "@/lib/consent";

interface CheckoutPaymentLinkProps {
  paymentUrl: string;
  className?: string;
}

/* Botão de pagamento que leva a campanha de origem (utm_*) ao checkout. Começa com a URL pura (igual no servidor)
   e troca depois da hidratação; os IDs de clique só entram com o consentimento de marketing. */
export function CheckoutPaymentLink({ paymentUrl, className }: CheckoutPaymentLinkProps) {
  const [href, setHref] = useState(paymentUrl);

  useEffect(() => {
    /* entrada direta nesta página (?utm_...): o efeito do PublicChrome só roda depois deste */
    captureCampaignParams(window.location.search);
    const update = () => setHref(decorateCheckoutUrl(paymentUrl, readCampaignParams(), hasConsent("marketing")));
    update();
    return onConsentChange(update);
  }, [paymentUrl]);

  return (
    <Button href={href} external variant="primary" className={className}>
      Ir para o pagamento
    </Button>
  );
}
