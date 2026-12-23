"use client";

import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { CookieConsent } from "@/components/privacy/CookieConsent";
import { isAdminAreaPath } from "@/lib/admin/admin-paths";
import { captureCampaignParams } from "@/lib/campaign-params";
import type { FooterColumn, SocialLink } from "@/types/content";

interface PublicChromeProps {
  footerColumns: FooterColumn[];
  year: number;
  socialLinks: readonly SocialLink[];
  children: ReactNode;
}

/* No painel administrativo (/admin) e na biblioteca do projeto (/dashboard) o site público (barra NAV, rodapé e aviso de cookies) não é renderizado,
   entregando um workspace de aplicativo focado em tela cheia. */
export function PublicChrome({ footerColumns, year, socialLinks, children }: PublicChromeProps) {
  const pathname = usePathname() ?? "/";
  const isAdmin = isAdminAreaPath(pathname);

  /* Guarda a campanha da URL de chegada (utm_*, fbclid...) para o link de pagamento. Sem useSearchParams, para
     não forçar renderização no cliente no layout raiz. */
  useEffect(() => {
    if (!isAdmin) captureCampaignParams(window.location.search);
  }, [pathname, isAdmin]);

  if (isAdmin) {
    return (
      <main id="conteudo" tabIndex={-1}>
        {children}
      </main>
    );
  }

  return (
    <>
      <Header />
      <main id="conteudo" tabIndex={-1}>
        {children}
      </main>
      <Footer columns={footerColumns} year={year} socialLinks={socialLinks} />
      <CookieConsent />
    </>
  );
}
