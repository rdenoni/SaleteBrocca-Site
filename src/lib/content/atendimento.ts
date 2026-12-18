/* Textos da página /atendimento (aprovados no artefato "Salete Brocca — Página Atendimento").
   Sem valores de sessão: o Código de Ética da Fonoaudiologia (Res. CFFa 640/2021, art. 37, I) veda anunciar preços. */

export const ATENDIMENTO_PAGE = {
  title: "Atendimento",
  eyebrow: "Atendimento online",
  subtitle:
    "Cada criança aprende de um jeito. Vamos descobrir o caminho dela. Atendo famílias que buscam entender a dificuldade de leitura e escrita da criança e profissionais que querem aplicar a minha metodologia.",
  description:
    "Atendimento online com a fonoaudióloga Maria Salete Brocca Denoni: avaliação diagnóstica e acompanhamento terapêutico para famílias e assessoria para profissionais.",
} as const;

export const ATENDIMENTO_PATHS = {
  families: { eyebrow: "Para famílias", title: "Sou pai, mãe ou responsável", text: "Avaliação diagnóstica e acompanhamento terapêutico online.", href: "#familias" },
  professionals: { eyebrow: "Para profissionais", title: "Sou profissional da área", text: "Assessoria de 6 meses para aplicar a metodologia na prática.", href: "#profissionais" },
} as const;

export const ATENDIMENTO_FAMILIES = {
  title: "Atendimento online",
  intro:
    "Para pais da criança ou para o próprio paciente. Já na primeira sessão identificamos o tipo de dislexia e definimos a terapia mais adequada para o caso.",
  steps: [
    {
      title: "Primeira sessão",
      items: [
        "Avaliação diagnóstica: identificar qual é o tipo de dislexia",
        "Indicação da terapia adequada a cada caso",
        "Início do processo terapêutico",
      ],
    },
    { title: "Acompanhamento semanal", text: "Sessões online de 1 hora, uma vez por semana." },
    { title: "Duração média de 6 meses", text: "O tempo varia conforme a evolução de cada criança." },
  ],
  agendaTitle: "Escolha um horário",
  agendaMeta: "Sessão online · 1 hora",
  agendaNote: "Valores e condições são informados na confirmação.",
  whatsappTitle: "Agende pelo WhatsApp",
  whatsappText: "Combine o melhor dia e horário diretamente com a clínica. Valores e condições são informados na confirmação.",
  whatsappCta: "Agendar pelo WhatsApp",
} as const;

export const ATENDIMENTO_WAITLIST = {
  title: "Não encontrou horário disponível?",
  textBase: "Você pode aguardar uma vaga na minha agenda",
  textWithNetwork: " ou ser atendido por um profissional habilitado no método.",
  open: "Entrar na lista de espera",
  networkLink: "Ver profissionais habilitados",
  consent: "Concordo com o uso dos meus dados para retornar este contato, conforme a ",
  healthNotice: "Informe só os seus dados, como responsável. Não inclua dados de saúde da criança.",
  submit: "Entrar na lista",
  success: "Pronto! Você entrou na lista de espera e a clínica entrará em contato quando houver uma vaga.",
} as const;

export const ATENDIMENTO_PROFESSIONALS = {
  eyebrow: "Para profissionais",
  title: "Assessoria para profissionais",
  /* Aguarda a confirmação do CRFa sobre quais categorias podem receber a assessoria (art. 7, XII): por isso não cita profissões. */
  intro:
    "Para profissionais da área que querem aplicar, com segurança, as técnicas que desenvolvi para cada tipo de dislexia.",
  tags: ["6 meses", "Sessões online individuais"],
  cta: { label: "Quero saber mais", href: "/contato" },
  steps: [
    { title: "Avaliação e diagnóstico", text: "Você acompanha comigo a avaliação do paciente e a identificação do tipo de dislexia." },
    { title: "Evolução do paciente", text: "Você acompanha a evolução do caso e fica apto a aplicar as técnicas desenvolvidas por mim." },
    { title: "Profissional habilitado", text: "Ao concluir, você entra no quadro de profissionais indicados e aptos a aplicar a metodologia." },
  ],
} as const;

export const ATENDIMENTO_NETWORK = {
  eyebrow: "Rede de profissionais",
  title: "Profissionais habilitados no método",
  intro:
    "Todos concluíram a assessoria comigo e estão aptos a aplicar a metodologia. Entre em contato diretamente com o profissional.",
  contact: "Entrar em contato",
} as const;
