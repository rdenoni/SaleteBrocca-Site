import { Download, FileText } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Reveal } from "@/motion/Reveal";
import { Stagger, StaggerItem } from "@/motion/Stagger";
import type { StudentMaterial } from "@/types/content";
import styles from "./MaterialsList.module.css";

interface MaterialsListProps {
  materials: readonly StudentMaterial[];
  /** Nome do curso de cada material, para a lista geral; sem ele (lista dentro do curso) só o formato aparece. */
  courseTitle?: (slug: string) => string;
  /** Atraso (s) do aviso de lista vazia: o primeiro bloco da página. */
  emptyDelay: number;
}

/* Lista de materiais (PDF) da Área do Aluno, igual na página geral e dentro do curso. O link é sempre
   /api/materiais/<id>, que confere a matrícula antes de entregar o arquivo. Movimento: aviso de vazio ao montar, ou a
   lista linha a linha (por viewport: pode ser longa). */
export function MaterialsList({ materials, courseTitle, emptyDelay }: MaterialsListProps) {
  if (materials.length === 0) {
    return (
      <Reveal trigger="mount" delay={emptyDelay}>
        <EmptyState
          icon={<FileText aria-hidden="true" />}
          title="Nenhum material disponível por enquanto"
          text="Apostilas e arquivos de apoio das aulas aparecerão aqui assim que forem publicados."
        />
      </Reveal>
    );
  }
  return (
    <Stagger as="ul" className={styles.list}>
      {materials.map((material) => (
        <StaggerItem as="li" key={material.href} className={styles.item}>
          <span className={styles.icon} aria-hidden="true">
            <FileText />
          </span>
          <span className={styles.info}>
            <span className={styles.title}>{material.title}</span>
            <span className={styles.meta}>
              {courseTitle ? `${courseTitle(material.courseSlug)} · ${material.format}` : material.format}
            </span>
          </span>
          <a href={material.href} className={styles.download} download>
            <Download aria-hidden="true" size={18} />
            Baixar<span className="visually-hidden"> {material.title}</span>
          </a>
        </StaggerItem>
      ))}
    </Stagger>
  );
}
