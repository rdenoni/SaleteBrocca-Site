"use client";

import type { ReactNode } from "react";
import { useStudentSummary } from "@/components/layout/useStudentSummary";
import { Button, type ButtonVariant } from "@/components/ui/Button";
import { COURSES_PATH } from "@/lib/auth-paths";

/* Quem já tem o curso ativo não compra de novo: as páginas continuam estáticas e a troca acontece no navegador,
   com o mesmo resumo que o cabeçalho usa. Matrícula reembolsada não conta, então quem foi reembolsado pode comprar.
   shortcut: só vale com login no site; o link direto da Kiwify continua aceitando pagamento. */

function useOwnsCourse(slug: string): boolean | undefined {
  const student = useStudentSummary();
  if (student === undefined) return undefined;
  return Boolean(student?.courseSlugs?.includes(slug));
}

function studentCourseHref(slug: string): string {
  return `${COURSES_PATH}/${slug}`;
}

interface CoursePurchaseButtonProps {
  slug: string;
  variant: ButtonVariant;
  className?: string;
}

/** "Quero me inscrever" para quem ainda não tem o curso; "Acessar meu curso" para quem já tem. */
export function CoursePurchaseButton({ slug, variant, className }: CoursePurchaseButtonProps) {
  const owns = useOwnsCourse(slug);
  if (owns) {
    return (
      <Button href={studentCourseHref(slug)} variant={variant} className={className}>
        Acessar meu curso
      </Button>
    );
  }
  return (
    <Button href={`/cursos/${slug}/compra`} variant={variant} className={className}>
      Quero me inscrever
    </Button>
  );
}

interface OwnedCourseGateProps {
  slug: string;
  /** Mostrado no lugar do pagamento para quem já tem o curso. */
  owned: ReactNode;
  /** Mostrado junto do pagamento para quem não entrou na conta. */
  guest: ReactNode;
  children: ReactNode;
}

/* Enquanto a consulta não volta, o pagamento aparece mas não aceita clique (inert): quem já tem o curso não paga
   por engano nesses instantes. */
export function OwnedCourseGate({ slug, owned, guest, children }: OwnedCourseGateProps) {
  const student = useStudentSummary();
  if (student?.courseSlugs?.includes(slug)) return <>{owned}</>;
  return (
    <div inert={student === undefined} aria-busy={student === undefined}>
      {children}
      {student === null ? guest : null}
    </div>
  );
}
