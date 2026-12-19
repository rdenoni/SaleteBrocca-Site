import type { NavItem, SocialLink } from "@/types/content";
import { EMAIL, WHATSAPP } from "./contact";

export const SITE_NAME = "Salete Brocca";
export const SITE_DESCRIPTION =
  "Maria Salete Brocca Denoni, professora e fonoaudióloga clínica. Cursos, conteúdos e avaliação em dificuldades de aprendizagem.";

/* Menu principal público: a Loja fica oculta e restrita somente a administradores até a liberação das vendas. */
export const MAIN_NAV: readonly NavItem[] = [
  { label: "Cursos", href: "/cursos" },
  { label: "Atendimento", href: "/atendimento" },
  { label: "Conteúdo", href: "/conteudo" },
  { label: "Sobre", href: "/sobre" },
  { label: "Contato", href: "/contato" },
];

export const STUDENT_AREA: NavItem = { label: "Área do Aluno", href: "/area-do-aluno" };

/** Item do menu destacado com a gota ciano na Home (como na referência). */
export const HOME_FEATURED_NAV_HREF = "/cursos";

/* Instagram, Facebook e e-mail confirmados pela cliente. Com href o ícone vira link externo; sem href (null) vira botão que
   avisa "Endereço em confirmação". Nunca inventar endereço: preencher só com o que a cliente confirmar. */
export const SOCIAL_LINKS: readonly SocialLink[] = [
  { network: "instagram", label: "Instagram", href: "https://www.instagram.com/saletebrocca.fono/" },
  { network: "facebook", label: "Facebook", href: "https://www.facebook.com/profile.php?id=61597086385123" },
  { network: "whatsapp", label: "WhatsApp", href: WHATSAPP.href },
  { network: "email", label: "E-mail", href: EMAIL.href },
];

export const LEGAL_LINKS: readonly NavItem[] = [
  { label: "Política de privacidade", href: "/privacidade" },
  { label: "Termos de uso", href: "/termos-de-uso" },
];

/* O ano vem do servidor (layout) como prop: um `new Date()` no módulo do cliente congelaria o ano do build
   e poderia divergir entre servidor e navegador na hidratação. */
export function copyrightLine(year: number): string {
  return `© ${year} SaleteBrocca – Fonoaudiologia e curso online`;
}
