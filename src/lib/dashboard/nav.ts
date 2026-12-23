import type { ShellArea } from "@/lib/admin/nav";
import { DASHBOARD_HOME } from "@/lib/admin/admin-paths";
import { DASHBOARD_SECTIONS } from "./catalog";

const home = {
  id: "inicio",
  label: "Painel",
  href: DASHBOARD_HOME,
  icon: "layout-dashboard",
  description: "Resumo, busca geral e atualização de cada origem.",
} as const;

const backToAdmin = {
  id: "admin",
  label: "Painel administrativo",
  href: "/admin",
  icon: "shield-check",
  description: "Alunos, financeiro, conteúdo e configurações do site.",
} as const;

const groupLabels = [...new Set(DASHBOARD_SECTIONS.map((section) => section.group))];

export const DASHBOARD_AREA: ShellArea = {
  href: DASHBOARD_HOME,
  crumb: "Biblioteca do projeto",
  pill: "PROJETO",
  navLabel: "Navegação da biblioteca do projeto",
  groups: [
    ...groupLabels.map((label, index) => ({
      id: `grupo-${index}`,
      label,
      items: [
        ...(index === 0 ? [home] : []),
        ...DASHBOARD_SECTIONS.filter((section) => section.group === label).map((section) => ({
          id: section.id,
          label: section.label,
          href: `${DASHBOARD_HOME}/${section.id}`,
          icon: section.icon,
          description: section.description,
        })),
      ],
    })),
    { id: "atalhos", label: "Atalhos", items: [backToAdmin] },
  ],
};
