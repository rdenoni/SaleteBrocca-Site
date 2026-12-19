import { redirect } from "next/navigation";

/* Os materiais pertencem ao curso comprado e ficam só dentro dele (/area-do-aluno/cursos/[slug]/materiais).
   O endereço geral antigo leva a Meus cursos, para links salvos não darem erro. */
export default function MaterialsPage(): never {
  redirect("/area-do-aluno/cursos");
}
