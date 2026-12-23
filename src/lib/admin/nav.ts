export type AdminNavIcon =
  | "layout-dashboard"
  | "image"
  | "link"
  | "file-text"
  | "users"
  | "user-plus"
  | "wallet"
  | "target"
  | "life-buoy"
  | "activity"
  | "video"
  | "hard-drive"
  | "bar-chart"
  | "shield-check"
  | "mail"
  | "key-round"
  | "receipt"
  | "shopping-bag"
  | "calendar"
  | "library"
  | "list-checks"
  | "book-open"
  | "globe"
  | "map"
  | "megaphone"
  | "badge-check"
  | "pen-line"
  | "graduation-cap"
  | "history";

export interface ShellNavItem {
  id: string;
  label: string;
  href: string;
  icon: AdminNavIcon;
  description: string;
}

export interface ShellNavGroup {
  id: string;
  label: string;
  items: readonly ShellNavItem[];
}

/** O que muda no AdminShell entre o /admin e o /dashboard. */
export interface ShellArea {
  href: string;
  crumb: string;
  pill: string;
  navLabel: string;
  groups: readonly ShellNavGroup[];
}

export interface AdminNavItem extends ShellNavItem {
  stage: number;
  ready: boolean;
}

export interface AdminNavGroup extends ShellNavGroup {
  items: readonly AdminNavItem[];
}

export const ADMIN_NAV_GROUPS: readonly AdminNavGroup[] = [
  {
    id: "geral",
    label: "Visão Geral",
    items: [
      {
        id: "dashboard",
        label: "Painel",
        href: "/admin",
        icon: "layout-dashboard",
        stage: 0,
        ready: true,
        description: "Resumo executivo, saúde das integrações e trilha de auditoria.",
      },
      {
        id: "biblioteca-do-projeto",
        label: "Biblioteca do projeto",
        href: "/dashboard",
        icon: "library",
        stage: 11,
        ready: true,
        description: "Manuais, design system, planejamento, campanhas, peças aprovadas e decisões num só lugar.",
      },
    ],
  },
  {
    id: "cms",
    label: "Site e Conteúdo",
    items: [
      {
        id: "hero",
        label: "Hero & Depoimentos",
        href: "/admin/hero",
        icon: "image",
        stage: 1,
        ready: true,
        description: "Editar e adicionar fotos, vídeos e textos da Hero e depoimentos.",
      },
      {
        id: "links",
        label: "Links & Contato",
        href: "/admin/links",
        icon: "link",
        stage: 1,
        ready: true,
        description: "Alterar links das redes sociais e telefone/WhatsApp oficial.",
      },
      {
        id: "conteudo",
        label: "Artigos & Podcasts",
        href: "/admin/conteudo",
        icon: "file-text",
        stage: 2,
        ready: true,
        description: "Adicionar e editar artigos e episódios de podcast.",
      },
      {
        id: "atendimento",
        label: "Atendimento",
        href: "/admin/atendimento",
        icon: "users",
        stage: 10,
        ready: true,
        description: "Agenda embutida e profissionais habilitados da página Atendimento.",
      },
      {
        id: "avaliacoes",
        label: "Avaliações",
        href: "/admin/avaliacoes",
        icon: "file-text",
        stage: 10,
        ready: true,
        description: "Quizzes por módulo e avaliação final do curso: perguntas, gabarito e publicação.",
      },
      {
        id: "certificados",
        label: "Certificados",
        href: "/admin/certificados",
        icon: "shield-check",
        stage: 10,
        ready: true,
        description: "Certificados emitidos, revogação, reemissão e carga horária oficial por curso.",
      },
      {
        id: "loja-preview",
        label: "Loja (Prévia Admin)",
        href: "/loja",
        icon: "shopping-bag",
        stage: 2,
        ready: true,
        description: "Acesso exclusivo de administradores à vitrine e checkout da Loja.",
      },
    ],
  },
  {
    id: "operacao",
    label: "Usuários e Operação",
    items: [
      {
        id: "usuarios",
        label: "Usuários",
        href: "/admin/usuarios",
        icon: "users",
        stage: 3,
        ready: true,
        description: "Contas, status, expiração, bloqueio, IPs, roles, backup e exclusão.",
      },
      {
        id: "cadastro",
        label: "Cadastro & Vagas",
        href: "/admin/cadastro",
        icon: "user-plus",
        stage: 3,
        ready: true,
        description: "Controle de cadastro, teto máximo de contas e vagas disponíveis.",
      },
      {
        id: "financeiro",
        label: "Financeiro",
        href: "/admin/financeiro",
        icon: "wallet",
        stage: 4,
        ready: true,
        description: "Kiwify, Hotmart, receita bruta/líquida, licenças, estornos, logs e extrato.",
      },
      {
        id: "custos",
        label: "Centro de Custos",
        href: "/admin/custos",
        icon: "receipt",
        stage: 4,
        ready: true,
        description: "Assinaturas ativas (Netlify, Supabase, GoDaddy, Mux, Resend) e custos mensais/anuais.",
      },
      {
        id: "crm",
        label: "CRM",
        href: "/admin/crm",
        icon: "target",
        stage: 5,
        ready: true,
        description: "Leads, taxa de conversão, busca por nome, e-mail, WhatsApp e tags.",
      },
      {
        id: "agendamentos",
        label: "Agenda (Cal.com)",
        href: "/admin/agendamentos",
        icon: "calendar",
        stage: 5,
        ready: true,
        description: "Visualizar, sincronizar, remarcar, cancelar e triar demandas do Cal.com.",
      },
      {
        id: "suporte",
        label: "Suporte",
        href: "/admin/suporte",
        icon: "life-buoy",
        stage: 6,
        ready: true,
        description: "Tickets abertos, respondidos e encerrados com busca e filtros.",
      },
      {
        id: "emails",
        label: "ADM E-mails",
        href: "/admin/emails",
        icon: "mail",
        stage: 10,
        ready: true,
        description: "Verificar e responder e-mails diretamente pelo painel.",
      },
    ],
  },
  {
    id: "infra",
    label: "Infraestrutura & Compliance",
    items: [
      {
        id: "sessoes",
        label: "Sessões Ativas",
        href: "/admin/sessoes",
        icon: "activity",
        stage: 7,
        ready: true,
        description: "Usuários ativos, IP, dispositivo, localização, coordenadas e atividade.",
      },
      {
        id: "stream",
        label: "Stream (Mux)",
        href: "/admin/stream",
        icon: "video",
        stage: 8,
        ready: true,
        description: "Monitoramento de uso, minutos entregues e banda pela Mux.",
      },
      {
        id: "backup",
        label: "Backup & GitHub",
        href: "/admin/backup",
        icon: "hard-drive",
        stage: 9,
        ready: true,
        description: "Exportar/importar banco criptografado AES-256-GCM e backup no GitHub.",
      },
      {
        id: "marketing",
        label: "Marketing / Analytics",
        href: "/admin/marketing",
        icon: "bar-chart",
        stage: 10,
        ready: true,
        description: "Diagnóstico Meta Pixel, CAPI e checklist automático/manual.",
      },
      {
        id: "lgpd",
        label: "LGPD",
        href: "/admin/lgpd",
        icon: "shield-check",
        stage: 10,
        ready: true,
        description: "Relatório de conformidade LGPD nos 8 pilares de segurança.",
      },
      {
        id: "integracoes",
        label: "Variáveis & Chaves",
        href: "/admin/integracoes",
        icon: "key-round",
        stage: 10,
        ready: true,
        description: "Configurar e editar variáveis pendentes (Hotmart, Mux, Backup, Meta, Resend).",
      },
    ],
  },
];

export const ALL_ADMIN_NAV_ITEMS: readonly AdminNavItem[] = ADMIN_NAV_GROUPS.flatMap((group) => group.items);

export const ADMIN_AREA: ShellArea = {
  href: "/admin",
  crumb: "Admin",
  pill: "ADM",
  navLabel: "Navegação do painel administrativo",
  groups: ADMIN_NAV_GROUPS,
};
