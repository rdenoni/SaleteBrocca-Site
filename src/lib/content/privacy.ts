/* Política de privacidade: descreve só o que o código do site faz de fato (auditoria em docs/06, docs/08 e docs/09).
   O que ainda depende de decisão da cliente (endereço comercial e mecanismo de transferência internacional)
   aparece como "A confirmar" na página. A redação jurídica final é pendência 10 (docs/07). */

export interface DataFlow {
  id: string;
  /** Nome do fluxo, como a pessoa o reconhece no site. */
  title: string;
  /** Onde o dado é pedido (rota do site); ausente quando o dado nasce fora do site. */
  href?: string;
  /** Dados tratados neste fluxo. */
  fields: readonly string[];
  /** Estado real hoje, em linguagem simples. */
  status: string;
  purpose: string;
  legalBasis: string;
}

export const DATA_FLOWS: readonly DataFlow[] = [
  {
    id: "avaliacao",
    title: "Pedido de avaliação",
    href: "/atendimento#lista-de-espera",
    fields: ["Nome", "Telefone"],
    status:
      "Hoje o formulário só confere os campos no seu navegador: nada é enviado nem guardado. Quando o envio for ativado, os dados passam a ser recebidos pela Salete.",
    purpose: "Retornar o contato para combinar a avaliação.",
    legalBasis: "Consentimento (art. 7º, I, da LGPD), dado ao marcar a caixa do formulário.",
  },
  {
    id: "contato",
    title: "Formulário de contato",
    href: "/contato#formulario",
    fields: ["Nome", "Telefone", "E-mail (opcional)", "Assunto", "Mensagem"],
    status:
      "Hoje o formulário só confere os campos no seu navegador: nada é enviado nem guardado. Quando o envio for ativado, a mensagem passa a ser recebida pela Salete.",
    purpose: "Responder à sua mensagem, inclusive a pedidos sobre dados pessoais.",
    legalBasis:
      "Consentimento (art. 7º, I). Pedidos feitos para exercer direitos da LGPD também são tratados para cumprir obrigação legal (art. 7º, II).",
  },
  {
    id: "compra",
    title: "Compra de curso ou produto",
    href: "/cursos",
    fields: [
      "No site: nenhum dado digitado",
      "Recebidos da Kiwify depois da compra: e-mail do comprador, número e situação do pedido, produto comprado",
      "Para produtos enviados pelos Correios: nome e endereço de entrega informados no pagamento",
    ],
    status:
      "O pagamento acontece no ambiente da Kiwify, que pede e trata os dados de pagamento e de cadastro do comprador. O site não coleta nome, telefone, endereço nem dados de cartão. Os produtos físicos (Brinqueletrando Box e kits personalizados) são enviados pelos Correios: o nome e o endereço de entrega informados no pagamento são usados para a postagem e repassados aos Correios.",
    purpose:
      "Liberar e manter o acesso ao curso na Área do Aluno e enviar o e-mail para criar a senha; entregar os produtos comprados na Loja; reverter o acesso em caso de reembolso ou estorno.",
    legalBasis:
      "Execução de contrato (art. 7º, V). A Kiwify também guarda registros da venda para cumprir obrigações legais e fiscais (art. 7º, II), conforme a política dela.",
  },
  {
    id: "area-do-aluno",
    title: "Área do Aluno",
    href: "/area-do-aluno/login",
    fields: [
      "E-mail",
      "Senha (guardada apenas de forma criptografada)",
      "Cursos em que você está matriculado e a situação da matrícula",
      "Aulas que você marcou como concluídas e a data",
    ],
    status:
      "O login, a recuperação de senha e o registro do progresso usam o Supabase. Enquanto o login não estiver ativo, a página de entrada funciona só como demonstração e não guarda dados.",
    purpose: "Autenticar você, mostrar seus cursos e lembrar onde você parou.",
    legalBasis: "Execução de contrato (art. 7º, V).",
  },
  {
    id: "suporte-aluno",
    title: "Suporte da Área do Aluno",
    href: "/area-do-aluno/suporte",
    fields: ["Assunto", "Categoria do chamado", "Mensagens e respostas trocadas com a equipe"],
    status:
      "Os chamados abertos na Área do Aluno são armazenados no Supabase com isolamento por usuário (Row Level Security): cada aluno visualiza apenas os próprios chamados.",
    purpose: "Prestar atendimento sobre cursos, acesso, pedidos e solicitações de reembolso ou dados pessoais.",
    legalBasis: "Execução de contrato (art. 7º, V) e cumprimento de obrigação legal (art. 7º, II).",
  },
  {
    id: "acesso",
    title: "Acesso ao site e segurança de sessão",
    fields: [
      "Dados técnicos de conexão, como endereço IP, data, hora e página acessada",
      "Na Área do Aluno, em sessões logadas: endereço IP, dispositivo/navegador, localização aproximada e data e hora do primeiro e do último acesso",
    ],
    status:
      "O provedor de hospedagem registra dados técnicos para segurança e estabilidade. Na Área do Aluno, o sistema registra o endereço IP, o dispositivo, a localização aproximada e a data e hora do primeiro e do último acesso de cada dispositivo, para segurança, para permitir a revogação de sessões e para cumprir a obrigação legal de guarda de registros de acesso (art. 15 do Marco Civil da Internet, Lei 12.965/2014). O site não usa ferramenta de análise de visitas sem o seu consentimento.",
    purpose:
      "Manter o site no ar, proteger sua conta, evitar abusos, investigar falhas e guardar os registros de acesso exigidos por lei.",
    legalBasis:
      "Legítimo interesse (art. 7º, IX), limitado ao que é necessário para a segurança e o funcionamento, e cumprimento de obrigação legal (art. 7º, II) quanto aos registros de acesso do Marco Civil da Internet.",
  },
];

export interface DataOperator {
  name: string;
  role: string;
  /** Dados que chegam a este fornecedor. */
  data: string;
  /** Endereço da política do fornecedor, quando confirmado. */
  policyUrl?: string;
}

/* Fornecedores ativos ou integrados no código. */
export const DATA_OPERATORS: readonly DataOperator[] = [
  {
    name: "Kiwify",
    role: "Plataforma de pagamento e venda dos cursos e produtos; avisa o site de cada compra.",
    data: "Dados de pagamento e de cadastro do comprador (ficam na Kiwify). O site recebe o e-mail, o número e a situação do pedido e o produto. O link de pagamento leva os parâmetros de campanha do endereço que trouxe você ao site (como utm_source); os identificadores de clique em anúncio (fbclid, gclid) só vão se você aceitar os cookies de marketing.",
  },
  {
    name: "Hotmart",
    role: "Plataforma alternativa de pagamento e venda, quando utilizada em produtos específicos.",
    data: "Dados de pagamento e cadastro permanecem na Hotmart; o site recebe apenas os eventos de pedido para liberação ou estorno de acesso.",
  },
  {
    name: "Supabase",
    role: "Contas de acesso, banco de dados da Área do Aluno, chamados de suporte e envio dos e-mails de convite e de recuperação de senha.",
    data: "E-mail, senha criptografada, matrículas, aulas concluídas, chamados de suporte e sessões de segurança.",
  },
  {
    name: "Mux",
    role: "Hospedagem e transmissão protegida das videoaulas da Área do Aluno e do vídeo de apresentação da página de venda do curso, com tokens temporários assinados.",
    data: "Dados técnicos de reprodução e conexão necessários para entregar o vídeo de forma segura.",
  },
  {
    name: "Meta (Pixel da Meta)",
    role: "Medição dos anúncios na página de venda do curso. Neste site, só é carregado depois que você aceita os cookies de marketing. A página de pagamento da Kiwify usa o mesmo Pixel por conta própria.",
    data: "Dados técnicos do navegador e da visita (página aberta, interesse no curso, clique no WhatsApp), ligados aos cookies da Meta. Pela página de pagamento da Kiwify, o início da compra e a compra aprovada.",
  },
  {
    name: "Netlify",
    role: "Hospedagem do site e das funções de servidor.",
    data: "Dados técnicos de conexão e o conteúdo das requisições que passam pelo servidor do site (por exemplo, o login).",
  },
  {
    name: "Resend",
    role: "Serviço de envio e recebimento de e-mails transacionais e administrativos, quando ativado.",
    data: "Endereço de e-mail e conteúdo das mensagens enviadas ao canal de atendimento.",
  },
];

/* Resumo em linguagem simples dos direitos do art. 18 da LGPD (Lei 13.709/2018). */
export const DATA_SUBJECT_RIGHTS: readonly string[] = [
  "Confirmar se seus dados são tratados e ter acesso a eles",
  "Corrigir dados incompletos, inexatos ou desatualizados",
  "Pedir a anonimização, o bloqueio ou a eliminação de dados desnecessários, excessivos ou tratados em desacordo com a lei",
  "Pedir a portabilidade dos dados: se você é aluno, baixe seus dados em arquivo JSON em Minha conta, na Área do Aluno, no botão “Baixar meus dados”",
  "Pedir a eliminação dos dados tratados com o seu consentimento: se você é aluno, use “Pedir exclusão da conta” em Minha conta; também é possível pedir por e-mail ao Encarregado",
  "Saber com quem seus dados são compartilhados",
  "Saber que pode não dar o consentimento e o que acontece se não der",
  "Revogar o consentimento a qualquer momento",
];

export interface CookieCategory {
  id: "necessary" | "analytics" | "marketing";
  label: string;
  /** O que a categoria faz. */
  description: string;
  /** O que o site usa hoje nesta categoria. */
  today: string;
  /** Sempre ativa e sem opção de desligar. */
  required: boolean;
}

/* Usado pela política e pelo aviso de cookies: o texto fica em um lugar só.
   Hoje a única ferramenta opcional é o Pixel da Meta na landing do curso; se isso mudar, atualize `today` e suba
   CONSENT_VERSION (e o da landing, em public/lp/dificuldades-na-aprendizagem/index.html). */
export const COOKIE_CATEGORIES: readonly CookieCategory[] = [
  {
    id: "necessary",
    label: "Necessários",
    description: "Fazem o site funcionar e manter você conectado. Não dependem de consentimento e não podem ser desligados.",
    today:
      "Sessão de login da Área do Aluno (cookies do Supabase, com nomes que começam por “sb-”), definida quando você entra, a lembrança da sua escolha sobre cookies, guardada no próprio navegador, e os parâmetros de campanha do endereço de chegada (como utm_source e, se houver, o identificador do clique no anúncio), guardados só nesta aba para seguirem até o pagamento; o identificador do clique só segue se você aceitar os cookies de marketing.",
    required: true,
  },
  {
    id: "analytics",
    label: "Medição de audiência",
    description: "Contam visitas e mostram quais páginas são mais úteis, para melhorar o site.",
    today: "Não usamos nenhuma ferramenta de medição de audiência.",
    required: false,
  },
  {
    id: "marketing",
    label: "Marketing",
    description: "Medem anúncios e personalizam ofertas em outros sites.",
    today: "Pixel da Meta, só na página de venda do curso, para medir os anúncios. Só é carregado se você aceitar.",
    required: false,
  },
];

/** Data da última atualização do texto (AAAA-MM-DD); a página mostra "16 de dezembro de 2026". */
export const PRIVACY_UPDATED_AT: string | null = "2026-12-20";
