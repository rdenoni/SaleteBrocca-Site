import type { Metadata } from "next";
import type { ReactNode } from "react";
import {
  Activity,
  Award,
  BookOpenCheck,
  CalendarClock,
  Circle,
  CircleAlert,
  CircleCheck,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Layers,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { ContinueCard } from "@/components/student/ContinueCard";
import { ProgressBar } from "@/components/student/ProgressBar";
import { StudentShell, studentContentStart } from "@/components/student/StudentShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkArrow } from "@/components/ui/LinkArrow";
import { listCourseAssessments, type StudentAssessment } from "@/lib/assessments/student";
import { STUDENT_HOME } from "@/lib/auth-paths";
import { ensureCertificate, type EnsureCertificateResult } from "@/lib/certificates/issue";
import {
  getCourseProgress,
  getEnrolledCourses,
  getEnrollments,
  getMaterials,
  getStudentProgress,
  isDemoMode,
  requireStudentSession,
} from "@/lib/content/student";
import {
  certificateJourneyPercent,
  formatGreetingName,
  moduleProgress,
  summarizeActivity,
} from "@/lib/student-summary";
import { MotionPace, STUDENT_PACE } from "@/motion/MotionPace";
import { Reveal } from "@/motion/Reveal";
import { Stagger, StaggerItem } from "@/motion/Stagger";
import { motionTokens } from "@/motion/tokens";
import type { Course, CourseProgress } from "@/types/content";
import styles from "./painel.module.css";

export const metadata: Metadata = {
  title: "Área do Aluno",
};

const LATEST_MATERIALS_LIMIT = 3;
const TITLE = "Olá!";
const DATE_FORMAT = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
const { duration } = motionTokens;
/* Painéis lado a lado: um começa quando o anterior já está subindo (esquerda para a direita). */
const PANEL_GAP = duration.base;
/* Pendências que já aparecem como etapa (aulas e avaliações); as outras (ex.: nome no cadastro) viram aviso. */
const STEP_CODES = new Set(["lessons", "assessment"]);

const formatDate = (iso: string) => DATE_FORMAT.format(new Date(iso));
const courseHref = (course: Course) => `/area-do-aluno/cursos/${course.slug}`;

interface PanelProps {
  id: string;
  title: string;
  icon?: LucideIcon;
  /** Posição na fileira: define o atraso (esquerda para a direita). */
  index: number;
  className?: string;
  /** Cada filho deve ser um StaggerItem. */
  children: ReactNode;
}

/* Painel do início. A base (o bloco de cor, quando há) surge primeiro; depois o título e o conteúdo, em cascata. */
function Panel({ id, title, icon: Icon, index, className, children }: PanelProps) {
  const start = index * PANEL_GAP;
  return (
    <Reveal as="section" variant="fade" delay={start} className={className} aria-labelledby={id}>
      <Stagger className={styles.panel} delay={start + duration.quick}>
        <StaggerItem>
          <h2 id={id} className={styles.panelTitle}>
            {Icon && <Icon className={styles.panelIcon} aria-hidden="true" />}
            {title}
          </h2>
        </StaggerItem>
        {children}
      </Stagger>
    </Reveal>
  );
}

interface StatProps {
  icon: LucideIcon;
  label: string;
  className?: string;
  children: ReactNode;
}

function Stat({ icon: Icon, label, className, children }: StatProps) {
  return (
    <StaggerItem className={`${styles.stat} ${className ?? ""}`}>
      <span className={styles.statHead}>
        <span className={styles.statIcon}>
          <Icon aria-hidden="true" />
        </span>
        <span className={styles.statLabel}>{label}</span>
      </span>
      {children}
    </StaggerItem>
  );
}

interface StatsProps {
  course: Course;
  progress: CourseProgress;
  assessments: readonly StudentAssessment[];
  expiresAt: string | null;
}

/* Números do topo. Só aparece o que existe: sem avaliação publicada ou sem prazo de acesso, o quadro some. */
function Stats({ course, progress, assessments, expiresAt }: StatsProps) {
  const passed = assessments.filter((assessment) => assessment.summary.passed).length;
  return (
    <Reveal as="section" variant="fade" className={styles.statsSection} aria-labelledby="resumo-titulo">
      <h2 id="resumo-titulo" className="visually-hidden">
        Resumo do curso {course.title}
      </h2>
      <Stagger className={styles.stats} delay={duration.quick}>
        <Stat icon={TrendingUp} label="Progresso" className={styles.statMain}>
          <span className={styles.statValue}>{progress.percent}%</span>
          <ProgressBar percent={progress.percent} label="Progresso geral" onTint />
        </Stat>
        <Stat icon={BookOpenCheck} label="Aulas concluídas">
          <span className={styles.statValue}>
            {progress.completed} <span className={styles.statOf}>de {progress.total}</span>
          </span>
        </Stat>
        {assessments.length > 0 && (
          <Stat icon={ClipboardCheck} label="Avaliações aprovadas">
            <span className={styles.statValue}>
              {passed} <span className={styles.statOf}>de {assessments.length}</span>
            </span>
          </Stat>
        )}
        {expiresAt && (
          <Stat icon={CalendarClock} label="Acesso até">
            <span className={`${styles.statValue} ${styles.statDate}`}>{formatDate(expiresAt)}</span>
          </Stat>
        )}
      </Stagger>
    </Reveal>
  );
}

interface Step {
  icon: LucideIcon;
  label: string;
  detail: string;
  done: boolean;
}

interface CertificateCardProps {
  /** Resultado de ensureCertificate; null na demonstração (sem sessão). */
  certificate: EnsureCertificateResult | null;
  progress: CourseProgress;
  /** null = a leitura das avaliações falhou. */
  assessments: readonly StudentAssessment[] | null;
  course: Course;
}

/* Caminho até o certificado: barra (aulas + avaliações aprovadas) e as três etapas com ícone de feito/pendente. */
function CertificateCard({ certificate, progress, assessments, course }: CertificateCardProps) {
  const issued = certificate?.status === "issued" ? certificate.certificate : null;
  const list = assessments ?? [];
  const passed = list.filter((assessment) => assessment.summary.passed).length;
  const percent = certificateJourneyPercent({
    completedLessons: progress.completed,
    totalLessons: progress.total,
    passedAssessments: passed,
    totalAssessments: list.length,
    issued: issued !== null,
  });

  let assessmentDetail = `${passed} de ${list.length} aprovadas`;
  if (assessments === null) assessmentDetail = "Não carregaram agora";
  else if (certificate === null) assessmentDetail = "Aparecem quando você entra com a sua conta";
  else if (list.length === 0) assessmentDetail = "Nenhuma publicada ainda";

  const steps: Step[] = [
    {
      icon: BookOpenCheck,
      label: "Aulas",
      detail: `${progress.completed} de ${progress.total} concluídas`,
      done: progress.total > 0 && progress.completed === progress.total,
    },
    {
      icon: ClipboardCheck,
      label: "Avaliações",
      detail: assessmentDetail,
      done: list.length > 0 && passed === list.length,
    },
    {
      icon: Award,
      label: "Certificado",
      detail: issued ? `Emitido em ${formatDate(issued.issued_at)}` : "Liberado ao concluir as etapas",
      done: issued !== null,
    },
  ];

  const notices =
    certificate?.status === "pending"
      ? certificate.pending.filter((item) => !STEP_CODES.has(item.code)).map((item) => item.message)
      : [];
  if (certificate?.status === "error") notices.push("Não foi possível verificar o certificado agora.");
  if (certificate?.status === "unavailable") notices.push("O certificado deste curso ainda não está disponível.");

  return (
    <>
      <StaggerItem className={styles.stretch}>
        <p className={styles.journeyValue}>
          {percent}% <span className={styles.journeyOf}>do caminho</span>
        </p>
        <ProgressBar percent={percent} label="Progresso até o certificado" tone="dark" />
      </StaggerItem>
      <StaggerItem className={styles.stretch}>
        <ol className={styles.steps}>
          {steps.map(({ icon: Icon, label, detail, done }) => {
            const Status = done ? CircleCheck : Circle;
            return (
              <li key={label} className={styles.step} data-done={done || undefined}>
                <span className={styles.stepIcon}>
                  <Icon aria-hidden="true" />
                </span>
                <span className={styles.stepText}>
                  <span className={styles.stepLabel}>{label}</span>
                  <span className={styles.stepDetail}>{detail}</span>
                </span>
                <Status className={styles.stepStatus} aria-label={done ? "Concluída" : "Pendente"} role="img" />
              </li>
            );
          })}
        </ol>
      </StaggerItem>
      {notices.length > 0 && (
        <StaggerItem className={styles.stretch}>
          <ul className={styles.notices}>
            {notices.map((message) => (
              <li key={message} className={styles.notice}>
                <CircleAlert aria-hidden="true" />
                {message}
              </li>
            ))}
          </ul>
        </StaggerItem>
      )}
      <StaggerItem>
        <LinkArrow href={`${courseHref(course)}/avaliacoes`} tone="inverse">
          {issued ? "Baixar o certificado" : "Ver o que falta"}
        </LinkArrow>
      </StaggerItem>
    </>
  );
}

function assessmentMeta(assessment: StudentAssessment): string {
  const { bestScore, attemptsLeft } = assessment.summary;
  const parts = [`Nota mínima ${assessment.passingScorePercent}%`];
  if (bestScore !== null) parts.push(`sua melhor nota ${Math.round(bestScore)}%`);
  if (attemptsLeft !== null) parts.push(`${attemptsLeft} ${attemptsLeft === 1 ? "tentativa restante" : "tentativas restantes"}`);
  return parts.join(" · ");
}

/* Movimento (ordem de leitura): banner → barra de seções → "Continuar assistindo" → números do topo → painéis,
   da esquerda para a direita, fileira por fileira. Dentro de cada painel: título → texto → barra/lista → link. */
export default async function StudentDashboardPage() {
  const session = await requireStudentSession(STUDENT_HOME);
  const demo = isDemoMode();
  const [courses, progressByCourse, enrollments] = await Promise.all([
    getEnrolledCourses(),
    getStudentProgress(),
    getEnrollments(),
  ]);
  const [mainCourse] = courses;
  /* Mesmas leituras da página do curso; ensureCertificate também emite o certificado se o aluno já cumpriu tudo. */
  const assessmentsRead: Promise<readonly StudentAssessment[] | null> = mainCourse
    ? listCourseAssessments(mainCourse.slug)
    : Promise.resolve([]);
  const certificateRead: Promise<EnsureCertificateResult | null> =
    mainCourse && session ? ensureCertificate(session.userId, mainCourse.slug) : Promise.resolve(null);
  const [assessmentsOrNull, certificate] = await Promise.all([assessmentsRead, certificateRead]);
  /* null = falha na leitura: o painel avisa em vez de dizer que não há avaliação. */
  const assessmentsFailed = assessmentsOrNull === null;
  const assessments = assessmentsOrNull ?? [];
  const progress = mainCourse ? getCourseProgress(mainCourse, progressByCourse) : undefined;
  const courseProgress = mainCourse ? progressByCourse[mainCourse.slug] : undefined;
  const modules = mainCourse ? moduleProgress(mainCourse.modules, courseProgress?.completed ?? []) : [];
  const activity = summarizeActivity(courseProgress?.completedAt ?? [], Date.now());
  const nextAssessment = assessments.find((assessment) => !assessment.summary.passed);
  const expiresAt =
    enrollments.find((enrollment) => enrollment.courseSlug === mainCourse?.slug && enrollment.status === "active")
      ?.expiresAt ?? null;
  const latestMaterials = getMaterials().slice(0, LATEST_MATERIALS_LIMIT);
  const courseTitle = (slug: string) => courses.find((course) => course.slug === slug)?.title ?? "";
  const greetingName = formatGreetingName(session?.name, session?.email);
  const title = greetingName ? `Olá, ${greetingName}!` : TITLE;

  let assessmentEmpty = "Nenhuma avaliação publicada neste curso ainda.";
  if (assessmentsFailed) assessmentEmpty = "Não foi possível carregar as avaliações agora. Tente de novo mais tarde.";
  else if (assessments.length > 0) assessmentEmpty = "Aprovação em todas as avaliações publicadas.";
  else if (demo) assessmentEmpty = "As avaliações aparecem aqui quando você entra com a sua conta.";

  return (
    <MotionPace pace={STUDENT_PACE}>
      <StudentShell title={title} subtitle="Retome suas aulas e acompanhe seu progresso." active="inicio">
        {mainCourse && progress ? (
          <>
            <ContinueCard course={mainCourse} progress={progressByCourse} entranceDelay={studentContentStart(title)} />
            <Stats course={mainCourse} progress={progress} assessments={assessments} expiresAt={expiresAt} />

            <div className={styles.gridWide}>
              <Panel id="modulos-titulo" title="Progresso por módulo" icon={Layers} index={0} className={styles.card}>
                <StaggerItem className={styles.stretch}>
                  <ul className={styles.moduleList}>
                    {modules.map((module) => {
                      const done = module.total > 0 && module.completed === module.total;
                      return (
                        <li key={module.number} className={styles.moduleItem}>
                          <span className={styles.moduleName}>
                            <span className={styles.moduleNumber}>Módulo {module.number}</span>
                            {module.title}
                          </span>
                          <span className={styles.moduleBar}>
                            <ProgressBar percent={module.percent} label={`Módulo ${module.number}`} />
                          </span>
                          <span className={styles.moduleCount} data-done={done || undefined}>
                            {done && <CircleCheck aria-hidden="true" />}
                            {module.completed}/{module.total}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </StaggerItem>
                <StaggerItem>
                  <LinkArrow href={courseHref(mainCourse)}>Ver módulos e aulas</LinkArrow>
                </StaggerItem>
              </Panel>

              <Panel
                id="certificado-titulo"
                title="Seu certificado"
                icon={Award}
                index={1}
                className={styles.certificate}
              >
                <CertificateCard
                  certificate={certificate}
                  progress={progress}
                  assessments={assessmentsOrNull}
                  course={mainCourse}
                />
              </Panel>
            </div>
          </>
        ) : (
          <div className={styles.grid}>
            <Panel id="progresso-titulo" title="Progresso" index={0} className={styles.tinted}>
              <StaggerItem className={styles.stretch}>
                <EmptyState
                  icon={<GraduationCap aria-hidden="true" />}
                  title={demo ? "Nenhum curso em andamento" : "Você ainda não tem cursos"}
                  text={
                    demo
                      ? "Você ainda não começou um curso."
                      : "Assim que a compra for confirmada, o curso aparece aqui. Se você acabou de comprar, aguarde alguns minutos."
                  }
                >
                  <LinkArrow href={demo ? "/area-do-aluno/cursos" : "/cursos"}>
                    {demo ? "Ver meus cursos" : "Conhecer os cursos"}
                  </LinkArrow>
                </EmptyState>
              </StaggerItem>
            </Panel>
          </div>
        )}

        <div className={styles.grid}>
          {mainCourse && (
            <Panel id="avaliacao-titulo" title="Próxima avaliação" icon={ClipboardCheck} index={0} className={styles.card}>
              {nextAssessment ? (
                <>
                  <StaggerItem>
                    <p className={styles.itemTitle}>{nextAssessment.title}</p>
                    <p className={styles.itemMeta}>{assessmentMeta(nextAssessment)}</p>
                  </StaggerItem>
                  <StaggerItem>
                    <LinkArrow href={`${courseHref(mainCourse)}/avaliacoes/${nextAssessment.id}`}>
                      Ir para a avaliação
                    </LinkArrow>
                  </StaggerItem>
                </>
              ) : (
                <StaggerItem>
                  <p className={styles.text}>{assessmentEmpty}</p>
                </StaggerItem>
              )}
            </Panel>
          )}

          {mainCourse && (
            <Panel id="atividade-titulo" title="Sua atividade" icon={Activity} index={1} className={styles.card}>
              <StaggerItem>
                {activity.lastCompletedAt ? (
                  <>
                    <p className={styles.itemTitle}>
                      {activity.lastWeek === 0
                        ? "Nenhuma aula nos últimos 7 dias"
                        : `${activity.lastWeek} ${activity.lastWeek === 1 ? "aula" : "aulas"} nos últimos 7 dias`}
                    </p>
                    <p className={styles.itemMeta}>Última aula concluída em {formatDate(activity.lastCompletedAt)}</p>
                  </>
                ) : (
                  <p className={styles.text}>Sua atividade aparece aqui assim que você concluir uma aula.</p>
                )}
              </StaggerItem>
            </Panel>
          )}

          <Panel id="materiais-titulo" title="Últimos materiais" icon={FileText} index={mainCourse ? 2 : 1} className={styles.card}>
            <StaggerItem className={styles.stretch}>
              {latestMaterials.length === 0 ? (
                <EmptyState
                  icon={<FileText aria-hidden="true" />}
                  title="Nenhum material ainda"
                  text="Os materiais complementares das aulas aparecerão aqui."
                />
              ) : (
                <ul className={styles.materialList}>
                  {latestMaterials.map((material) => (
                    <li key={material.href} className={styles.materialItem}>
                      <span className={styles.materialTitle}>{material.title}</span>
                      <span className={styles.materialMeta}>
                        {courseTitle(material.courseSlug)} · {material.format}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </StaggerItem>
            <StaggerItem>
              <LinkArrow href={mainCourse ? `/area-do-aluno/cursos/${mainCourse.slug}/materiais` : "/area-do-aluno/cursos"}>
                Ir para materiais
              </LinkArrow>
            </StaggerItem>
          </Panel>
        </div>
      </StudentShell>
    </MotionPace>
  );
}
