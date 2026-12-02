"use client";

import { motion } from "motion/react";
import { Bell, ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { signOut } from "@/app/area-do-aluno/auth-actions";
import { ACCOUNT_PATH, COURSES_PATH, STUDENT_HOME } from "@/lib/auth-paths";
import type { StudentNotification, StudentSummary } from "@/lib/student-summary";
import { TransitionLink } from "@/motion/transitions/TransitionLink";
import { useMotionTokens } from "@/motion/useMotionTokens";
import styles from "./StudentHeaderMenu.module.css";

/* shortcut: leitura guardada por aparelho (localStorage), trocar por tabela quando aprovada */
const SEEN_KEY = "salete:notificacoes-vistas";
const MAX_BADGE = 9;
const SOURCE_LABEL: Record<StudentNotification["kind"], string> = { support: "Suporte", purchase: "Compras" };
const MENU_ITEMS = [
  { label: "Início", href: STUDENT_HOME, exact: true },
  { label: "Meus cursos", href: COURSES_PATH, exact: false },
  { label: "Minha conta", href: ACCOUNT_PATH, exact: false },
] as const;

type Popover = "bell" | "menu";

function readSeenAt(): number {
  try {
    return Date.parse(window.localStorage.getItem(SEEN_KEY) ?? "") || 0;
  } catch {
    return 0;
  }
}

function writeSeenAt(iso: string): void {
  try {
    window.localStorage.setItem(SEEN_KEY, iso);
  } catch {
    /* navegação privada ou armazenamento cheio: o aviso só volta a aparecer, nada se perde */
  }
}

const relativeFormat = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const RELATIVE_LIMIT_DAYS = 30;

function relativeDate(iso: string): string {
  const diff = Date.parse(iso) - Date.now();
  const abs = Math.abs(diff);
  if (abs < MINUTE_MS) return "agora";
  if (abs < HOUR_MS) return relativeFormat.format(Math.round(diff / MINUTE_MS), "minute");
  if (abs < DAY_MS) return relativeFormat.format(Math.round(diff / HOUR_MS), "hour");
  if (abs < RELATIVE_LIMIT_DAYS * DAY_MS) return relativeFormat.format(Math.round(diff / DAY_MS), "day");
  return new Date(iso).toLocaleDateString("pt-BR");
}

function courseCountLabel(count: number): string {
  if (count === 0) return "Nenhum curso";
  return count === 1 ? "1 curso" : `${count} cursos`;
}

interface StudentHeaderMenuProps {
  student: StudentSummary;
}

/* Sino de notificações + menu da conta, no lugar da pílula "Área do Aluno" quando há aluno logado.
   Um popover aberto por vez; Esc e clique fora fecham; Esc devolve o foco ao botão que abriu. */
export function StudentHeaderMenu({ student }: StudentHeaderMenuProps) {
  const t = useMotionTokens();
  const pathname = usePathname() ?? "";
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Popover | null>(null);
  const [seenAt, setSeenAt] = useState(readSeenAt);
  /* Os avisos que eram novos quando o painel abriu seguem destacados até "Marcar como lidas". */
  const [highlighted, setHighlighted] = useState<ReadonlySet<string>>(new Set());

  const unread = student.notifications.filter((item) => Date.parse(item.at) > seenAt);
  const unreadCount = unread.length;
  const badge = unreadCount > MAX_BADGE ? `${MAX_BADGE}+` : String(unreadCount);

  function markSeen() {
    const newest = student.notifications[0]?.at;
    if (!newest) return;
    writeSeenAt(newest);
    setSeenAt(Date.parse(newest));
  }

  function toggle(popover: Popover) {
    if (open === popover) {
      setOpen(null);
      return;
    }
    setOpen(popover);
    if (popover === "bell") {
      setHighlighted(new Set(unread.map((item) => item.id)));
      markSeen();
    }
  }

  /* Trocou de página: fecha. */
  useEffect(() => setOpen(null), [pathname]);

  useEffect(() => {
    if (!open) return;
    const trigger = open === "bell" ? bellRef.current : chipRef.current;
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(null);
      trigger?.focus();
    }
    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(null);
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [open]);

  /* Menu: o foco vai para o primeiro item ao abrir. */
  useEffect(() => {
    if (open === "menu") menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  /* Tab para fora fecha (relatedTarget nulo = clique em área não focável, tratado pelo pointerdown). */
  function handleBlur(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (next && !rootRef.current?.contains(next)) setOpen(null);
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const current = items.indexOf(document.activeElement as HTMLElement);
    const last = items.length - 1;
    const next =
      event.key === "Home" ? 0 : event.key === "End" ? last : event.key === "ArrowDown" ? (current + 1) % items.length : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  const popoverMotion = {
    initial: { opacity: 0, y: t.reduced ? 0 : -t.distance.small },
    animate: { opacity: 1, y: 0 },
    transition: { duration: t.duration.quick, ease: t.ease.out },
  };

  return (
    <div ref={rootRef} className={styles.root} onBlur={handleBlur}>
      <div className={styles.slot}>
        <button
          ref={bellRef}
          type="button"
          className={styles.bell}
          aria-label={unreadCount > 0 ? `Notificações, ${unreadCount} ${unreadCount === 1 ? "nova" : "novas"}` : "Notificações"}
          aria-expanded={open === "bell"}
          aria-controls={open === "bell" ? `${panelId}-bell` : undefined}
          onClick={() => toggle("bell")}
        >
          <span className={styles.bellCircle}>
            <Bell aria-hidden="true" />
            {unreadCount > 0 ? (
              <span className={styles.badge} aria-hidden="true">
                {badge}
              </span>
            ) : null}
          </span>
        </button>

        {open === "bell" ? (
          <motion.section id={`${panelId}-bell`} className={styles.popover} aria-label="Notificações" {...popoverMotion}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>Notificações</h2>
              <button type="button" className={styles.markRead} onClick={() => setHighlighted(new Set())}>
                Marcar como lidas
              </button>
            </div>
            {student.notifications.length === 0 ? (
              <p className={styles.empty}>Nenhuma notificação por enquanto.</p>
            ) : (
              <ul className={styles.notifications}>
                {student.notifications.map((item) => (
                  <li key={item.id}>
                    <TransitionLink
                      href={item.href}
                      className={styles.notification}
                      data-new={highlighted.has(item.id) ? "" : undefined}
                      onClick={() => setOpen(null)}
                    >
                      <span className={styles.notificationTitle}>{item.title}</span>
                      <span className={styles.notificationMeta}>
                        {SOURCE_LABEL[item.kind]} · {relativeDate(item.at)}
                      </span>
                    </TransitionLink>
                  </li>
                ))}
              </ul>
            )}
          </motion.section>
        ) : null}
      </div>

      <div className={styles.slot}>
        <button
          ref={chipRef}
          type="button"
          className={styles.chip}
          aria-label={`Conta de ${student.name}`}
          aria-haspopup="menu"
          aria-expanded={open === "menu"}
          aria-controls={open === "menu" ? `${panelId}-menu` : undefined}
          onClick={() => toggle("menu")}
        >
          <span className={styles.avatar} aria-hidden="true">
            {student.initials}
          </span>
          <span className={styles.chipText}>
            <span className={styles.chipName}>{student.name}</span>
            <span className={styles.chipSub}>{courseCountLabel(student.courseCount)}</span>
          </span>
          <ChevronDown className={styles.chevron} aria-hidden="true" />
        </button>

        {open === "menu" ? (
          <motion.div id={`${panelId}-menu`} className={`${styles.popover} ${styles.menuPopover}`} {...popoverMotion}>
            <div className={styles.menuHead}>
              <span className={`${styles.avatar} ${styles.avatarLarge}`} aria-hidden="true">
                {student.initials}
              </span>
              <span className={styles.menuIdentity}>
                <span className={styles.menuName}>{student.name}</span>
                {student.email ? <span className={styles.menuEmail}>{student.email}</span> : null}
              </span>
            </div>
            <div ref={menuRef} role="menu" aria-label="Conta" className={styles.menuList} onKeyDown={handleMenuKeyDown}>
              {MENU_ITEMS.map((item) => (
                <TransitionLink
                  key={item.href}
                  href={item.href}
                  role="menuitem"
                  className={styles.menuItem}
                  aria-current={(item.exact ? pathname === item.href : pathname.startsWith(item.href)) ? "page" : undefined}
                  onClick={() => setOpen(null)}
                >
                  {item.label}
                </TransitionLink>
              ))}
              <form action={signOut} role="none">
                <button type="submit" role="menuitem" className={`${styles.menuItem} ${styles.signOut}`}>
                  Sair
                </button>
              </form>
            </div>
          </motion.div>
        ) : null}
      </div>
    </div>
  );
}
