# Pendências Jurídicas e Comerciais antes do Lançamento

Checklist de itens que dependem de definição ou confirmação da titular (**Maria Salete Brocca Denoni · CRFa/RJ 8589**) para eliminar qualquer pendência marcada como `"A confirmar"` antes de campanhas pagas ou escala de vendas.

> **Nota de 16/12/2026:** a titular decidiu o CPF (publicado), o Encarregado e o e-mail oficial, e os prazos de guarda. Restam apenas o endereço comercial e o mecanismo de transferência internacional.

## 1. Identificação do Fornecedor (Decreto 7.962/2013 e LGPD)
- [x] **CPF** da titular responsável pelo site e pelas vendas: Maria Salete Brocca Denoni, CPF 612.693.957-34, publicado em `/privacidade` e `/termos-de-uso` (16/12/2026).
- [ ] **Endereço comercial ou físico** para constar em `/privacidade` e `/termos-de-uso` (continua "A confirmar").
  - Onde atualizar no código: `src/app/privacidade/page.tsx` e `src/app/termos-de-uso/page.tsx`.

## 2. Encarregado LGPD (DPO — Art. 41) e Canais Oficiais
- [x] **Encarregado pelo Tratamento de Dados (DPO)**: Maria Salete Brocca Denoni, contato@saletebrocca.com (16/12/2026). `EMAIL.href` definido em `src/lib/content/contact.ts`.
- [x] **Prazos de guarda (retenção)** publicados em `/privacidade` (16/12/2026): registros de acesso 6 meses (art. 15 do Marco Civil da Internet), apagados automaticamente; pedidos, matrículas e dados de compra 5 anos após o fim do acesso ao curso; mensagens de contato e pedidos de avaliação 2 anos após o último contato.
- [x] **Direitos do titular**: o aluno baixa os próprios dados (JSON) e pede a exclusão da conta em Minha conta; pedidos respondidos em até 15 dias (LGPD art. 19, II). `PRIVACY_UPDATED_AT` definido como 2026-12-16 e o aviso "Versão provisória" foi trocado por um aviso curto sobre os itens restantes.
- [ ] **Mecanismo de transferência internacional** (países e mecanismo por fornecedor, LGPD art. 33) em `src/app/privacidade/page.tsx` (continua "A confirmar").
- [x] **WhatsApp e e-mail oficiais** configurados em `src/lib/content/contact.ts` (editáveis em `/admin/links`).

## 3. Oferta do Curso (CDC Art. 30 e Art. 31)
- [ ] Definir e preencher em `src/lib/content/courses.ts` (`commercial`) para o curso **Dificuldades na Aprendizagem** (`R$ 598,00`):
  - **Tempo de acesso** (ex.: `12 meses`, `24 meses` ou vitalício — importante definir para evitar obrigação implícita de acesso perpétuo).
  - **Carga horária** total das 21 aulas.
  - **Emissão de certificado** (se há certificado e quais as regras).

## 4. Depoimentos e Direito de Imagem (CFFa Res. 640/2021 e ECA)
- [ ] **Despublicar os 3 depoimentos simulados** em `/admin/hero` antes de iniciar anúncios/vendas, mantendo apenas depoimentos reais autorizados (Daniele Schlichting Fusinato e novos alunos/pais).
- [ ] Manter arquivadas as **licenças comerciais das fotos de banco de imagens** (Hero/Artigos) e, caso alguma foto seja de aluno/paciente real, o **Termo de Autorização de Uso de Imagem** assinado pelos responsáveis legais.

## 5. Tracking / Anúncios (quando ativar)
- [ ] Ao preencher o **Meta Pixel / CAPI** em `/admin/integracoes`, garantir que o script de marketing no navegador só dispare quando o visitante tiver aceitado a categoria **Marketing** no aviso de cookies (`readConsent()?.marketing === true`).

---
*Última revisão: 2026-12-16 (decisões da titular sobre CPF, Encarregado, e-mail e retenção). Anterior: 2026-11-25 (R-0010).*
