# Análise de Conformidade — Sistema × TCC

**Documento de referência:** `TCC_joaoluizrtelo_v2 (4).pdf` (34 páginas, versão de agosto/2025)
**Sistema analisado:** `backend/` (Flask + psycopg2) · `frontend-odontoledger/` (Next.js 16 / React 19) · banco PostgreSQL em nuvem (Neon)
**Data da análise:** 12/08/2026
**Branch:** `dev` (commit `1fb02ad`)

---

## 1. Como a análise foi feita

Foram confrontadas três fontes:

1. **O texto do TCC** — objetivos (seção 1.2), casos de uso (Figuras 1 e 2), diagrama de atividades (Figura 3), diagrama de classes (Figura 4), diagrama de componentes (Figura 5), diagrama de implantação (Figura 6) e a *stack* definida na seção 3.2.
2. **O código-fonte** — 9 blueprints Flask (~2.300 linhas), 11 páginas Next.js (~6.800 linhas) e as 3 migrações SQL.
3. **O banco de dados real** — introspecção do schema em produção (16 tabelas, 4 views, 14 triggers) e contagem de registros, para distinguir "existe no banco" de "existe na aplicação".

Legenda: ✅ atendido · ⚠️ parcial · ❌ não atendido

---

## 2. Resumo executivo

| Bloco | Atendido | Parcial | Não atendido |
|---|---|---|---|
| Objetivos específicos e secundários (1.2.2 / 1.2.3) | 1 | 2 | 3 |
| Casos de uso — Gestão financeira (Fig. 1) | 4 | 1 | 0 |
| Casos de uso — Notificações internas (Fig. 1) | 0 | 2 | 1 |
| Casos de uso — Gestão de cobrança (Fig. 1) | 2 | 0 | 1 |
| Casos de uso — Agendamentos (Fig. 2) | 4 | 0 | 1 |
| Casos de uso — Pacientes (Fig. 2) | 3 | 1 | 0 |
| Diagrama de atividades (Fig. 3) | 6 | 0 | 3 |
| Diagrama de classes (Fig. 4) — 11 classes | 4 | 5 | 2 |
| Arquitetura (Fig. 5 e 6) e *stack* | 5 | 2 | 1 |
| Requisitos não funcionais de segurança | 1 | 2 | 3 |
| **Total** | **30** | **15** | **15** |

**Conformidade geral: ≈ 63%** (contando parciais como meio ponto).

O núcleo financeiro — que o próprio TCC define como "módulo central do sistema" (seção 3.2 do README / Fig. 1) — está **substancialmente implementado e é o ponto forte do trabalho**: débitos, parcelamentos com juros, parcelas, pagamentos, permutas e formas de pagamento funcionam de ponta a ponta.

As três lacunas de maior peso, porque são citadas nominalmente como objetivos no TCC, são:

1. **Sincronização com Google Calendar** — objetivo secundário explícito (1.2.3) e ator externo nas Figuras 2 e 6. **Não existe uma única linha de código.**
2. **Notificações internas automatizadas** — objetivo específico (1.2.2), módulo inteiro da Figura 1 e passo 8 do diagrama de atividades. Só existe o endpoint de *listagem*; nada gera notificação. Tabela `notificacoes` com **0 registros**.
3. **Autenticação segura** — a senha é comparada com a string literal `"admin123"` no código; a coluna `senha_hash` do banco é ignorada.

---

## 3. Objetivos declarados no TCC (seções 1.2.2 e 1.2.3)

| # | Objetivo (texto do TCC) | Status | Evidência |
|---|---|---|---|
| 1 | "Automatização de notificações de agendamentos, cobranças e tarefas administrativas" | ❌ | Nenhum `INSERT` em `notificacoes` em todo o backend; tabela vazia. Só há `GET /api/notificacoes` (`app/routes/notificacoes.py:11`), sem consumidor no frontend. |
| 2 | "Controle financeiro, permitindo a gestão de permutas" | ✅ | `is_permuta` + `descricao_permuta` em `pagamentos`; UI em `debitos/page.tsx` e `pacientes/[id]/debitos/page.tsx`. 2 pagamentos por permuta já registrados. |
| 3 | "...diferentes métodos de pagamento" | ✅ | Tabela `FormasPagamentos` com 7 formas (Dinheiro, Crédito, Débito, PIX, Boleto, Transferência, Permuta); `GET /api/pagamentos/formas`; validação obrigatória em `debitos_service.py:131`. |
| 4 | "...e formalização de acordos verbais (**gerador de contratos**)" | ❌ | Não há geração de documento/PDF em nenhum ponto do projeto. Os parcelamentos "boca a boca" são registrados, mas nada é emitido. |
| 5 | "Painel de indicadores de desempenho operacional e metas financeiras" | ⚠️ | Dashboard tem 3 cartões (agendamentos de hoje, receita do dia, total em débitos). Sem gráficos, sem taxa de ocupação, sem metas. A tabela `indicadores_desempenho` existe no banco com **0 registros** e nunca é lida nem escrita. |
| 6 | "Integração bidirecional e personalizada com o Google Calendar" | ❌ | As bibliotecas estão em `requirements.txt` (linhas 6–9) e as colunas `enviado_google_calendar` / `event_id_google` existem em `agendamentos`, mas **nenhum código as usa** e os 27 agendamentos têm `event_id_google` nulo. |
| 7 | "Validar a efetividade do sistema por meio de testes com usuários e comparação prática com sistemas existentes" | ❌ | Os 3 arquivos `test_*.py` do backend testam apenas serialização de `Decimal`/`date`. Não há testes funcionais nem registro de testes com usuários. (Previsto para o TCC 2 no cronograma.) |

---

## 4. Diagrama de casos de uso — Figura 1 (financeiro, notificações, cobrança)

### 4.1 Gestão financeira

| Caso de uso | Status | Onde está |
|---|---|---|
| Registrar débito | ✅ | `POST /api/debitos` · `debitos_service.create_debito` · UI `/debitos` e `/pacientes/[id]/debitos` |
| Criar acordo de parcelamento | ✅ | `POST /api/parcelamentos` com cálculo de juros em `Decimal` e geração automática das parcelas · UI `/parcelamentos` |
| Registrar pagamento | ✅ | `POST /api/debitos/<id>/pagamento` e `POST /api/pagamentos` |
| Registrar pagamento por permuta (extensão) | ✅ | Flag `is_permuta` + descrição obrigatória (`debitos_service.py:127`) |
| Quitar débito do paciente | ✅ | Status vira `pago` quando o saldo zera; `POST /api/parcelamentos/<id>/quitar` quita todas as parcelas |
| Visualizar status financeiro da clínica | ⚠️ | Existe apenas o total devido no dashboard. Não há visão consolidada de receita/fluxo de caixa. O cartão **"Receita do dia" está permanentemente em R$ 0,00** (ver item 9.1). |

### 4.2 Notificações internas

| Caso de uso | Status | Observação |
|---|---|---|
| Visualizar notificações internas | ⚠️ | Endpoint existe; **não há tela nem chamada no `api.ts`**. Nenhuma notificação é criada por nenhum fluxo. |
| Visualizar consultas do dia | ⚠️ | O dashboard mostra a *contagem* de agendamentos de hoje; a lista das consultas do dia está em `/agendamentos`, não como notificação. |
| Visualizar pendências de cobrança | ❌ | Não existe como notificação. A informação equivalente aparece na tela `/parcelamentos` (contadores de parcelas vencidas e de parcelamentos inadimplentes). |

### 4.3 Gestão de cobrança

| Caso de uso | Status | Onde está |
|---|---|---|
| Visualizar parcelas pendentes | ✅ | `GET /api/parcelamentos/proximas?dias=N` + listagem por parcelamento |
| Registrar pagamento de parcela | ✅ | `POST /api/parcelamentos/parcela/<id>/pagar` |
| Gerar lembretes de cobrança para inadimplentes | ❌ | Não implementado. Há `POST /api/parcelamentos/atualizar-vencidas`, que apenas muda o status para `vencido` — não gera nem envia lembrete. Não há envio de e-mail, SMS ou WhatsApp em nenhum ponto do sistema. |

---

## 5. Diagrama de casos de uso — Figura 2 (agendamentos e pacientes)

### 5.1 Gestão de agendamentos

| Caso de uso | Status | Observação |
|---|---|---|
| Criar agendamento | ✅ | `POST /api/agendamentos`, com tratamento de conflito de horário do dentista |
| Visualizar agendamentos | ✅ | Tela `/agendamentos` (2.126 linhas) com visões de **semana e mês**, navegação por período e filtros |
| Atualizar agendamento | ✅ | `PUT /api/agendamentos/<id>` |
| Cancelar agendamento | ✅ | `POST /api/agendamentos/<id>/cancelar` — **porém sem registrar motivo** (o README exige "cancelar agendamentos com motivo registrado") |
| Sincronizar com Google Calendar | ❌ | Ausente (ver item 3.6) |

**Além do previsto:** confirmar agendamento e marcar como realizado (`/confirmar`, `/realizar`) — não constam no TCC.

### 5.2 Gestão de pacientes

| Caso de uso | Status | Observação |
|---|---|---|
| Cadastrar paciente | ✅ | `POST /api/pacientes` com 11 campos; UI dedicada e cadastro rápido dentro da tela de agendamentos |
| Consultar dados cadastrais | ✅ | Busca por **nome e CPF** (`ILIKE`/`LIKE`), com paginação — conforme o diagrama de atividades |
| Atualizar informações | ✅ | `PUT /api/pacientes/<id>` |
| Visualizar histórico clínico completo | ⚠️ | O histórico é **exibido** em `/pacientes/[id]`, mas **não pode ser criado nem editado** pelo sistema: não existe rota `POST/PUT` para `historico_clinico` (3 registros no banco, inseridos manualmente). O item "Históricos 🚧" do menu lateral aponta para `/historicos`, **rota que não existe** → resulta em 404. |

---

## 6. Diagrama de atividades — Figura 3 (cadastro de débito)

O TCC descreve 9 passos. Comparação passo a passo:

| Passo (TCC, p. 22–23) | Status | Evidência |
|---|---|---|
| 1. Login do usuário | ✅ | `POST /api/auth/login` + JWT + `AuthGuard` no frontend |
| 2. Acesso ao menu e opção "Registrar Débito" | ✅ | `/debitos` e `/pacientes/[id]/debitos` |
| 3. Busca do paciente por CPF ou nome | ✅ | `list_pacientes` aceita ambos os filtros |
| 4. Preenchimento de valor total, procedimentos e observações | ⚠️ | Valor e **descrição** existem; **não há vínculo com a entidade `Procedimento`** (campo é texto livre) |
| 5. Validação de campos obrigatórios e consistência | ✅ | `create_debito` exige `paciente_id`, `descricao`, `valor_total`, `data_vencimento` |
| 6. **Verificar se o paciente já possui débito pendente → aumentar o débito existente** | ❌ | `create_debito` **sempre insere um novo registro**; não há consulta prévia nem incremento. A prevenção de duplicidade descrita no TCC não existe. |
| 7. **Atualizar o atributo `valorTotalDebito` do paciente** | ❌ | Esse atributo **não existe na tabela `pacientes`** (confirmado por introspecção do schema) |
| 8. **Gerar notificação interna sobre o novo débito** | ❌ | Não implementado — `notificacoes` permanece vazia |
| 9. Persistir e exibir mensagem de sucesso | ✅ | Retorna `{"mensagem": "Débito criado com sucesso"}` |

> A fórmula `valorPendente = valorTotal - valorPago` do TCC foi implementada de forma equivalente através da coluna `saldo_devedor`, decrementada a cada pagamento (`debitos_service.py:150`) — corretamente com piso em zero.

---

## 7. Diagrama de classes — Figura 4

| Classe do TCC | Situação no sistema |
|---|---|
| **Usuario** | ⚠️ Tabela existe (`senha_hash`, `tipo_usuario`, `ativo`). Falta o atributo `telefone`. Métodos: `autenticar` ✅ (inseguro), `criarAgendamento` ✅, `visualizarNotificacoes` ⚠️ (API sem UI), **`gerarRelatorio` ❌ (inexistente)**. Não há CRUD de usuários. |
| **Paciente** | ⚠️ Implementado e mais rico que o diagrama (gênero, RG, cidade, estado, CEP, profissão). **Falta `valorTotalDebito`.** Não há exclusão/inativação de paciente pela aplicação (o README prevê botão "Deletar"). |
| **HistoricoClinico** | ⚠️ Tabela completa (queixa, diagnóstico, **odontograma**, tratamento, medicações). Método `consultar` ✅; **`adicionar` e `atualizar` ❌** — nenhuma rota de escrita. |
| **Agendamento** | ⚠️ `criar`/`atualizar`/`cancelar` ✅; **`sincronizarComGoogleCalendar` ❌**; **`gerarNotificacaoInterna` ❌**. Colunas `event_id_google` e `enviado_google_calendar` existem mas nunca são preenchidas. |
| **Procedimento** | ❌ Tabela existe com **6 procedimentos cadastrados** e há tabela de ligação `procedimento_agendamento` (0 registros), mas **não há rota, serviço nem tela**. O sistema é cego para procedimentos: o "procedimento" do débito é texto livre. |
| **Debito** | ⚠️ `registrar` ✅, `quitar` ✅, `calcularSaldo` ✅. **Faltam:** atributo `valorPago` (existe apenas `saldo_devedor`), métodos `aumentar`, `reduzir` e `associarProcedimento`. |
| **Parcelamento** | ✅ Melhor implementado que o diagrama: `criar`, `calcularParcelas` (com juros em `Decimal`), `verificarStatus`, além de quitar e cancelar. **`gerarLembrete` ❌.** |
| **Parcela** | ✅ Completa: `numero_parcela`, `valor`, `data_vencimento`, `status`; `verificarVencimento` atendido por `POST /parcelamentos/atualizar-vencidas`. 67 parcelas registradas. |
| **Pagamento** | ✅ Registrado com valor, método, data, observações e comprovante; `atualizarDebito` ocorre via trigger `trigger_atualizar_saldo_debito` e no serviço. |
| **Permuta (herança de Pagamento)** | ⚠️ Funcionalmente presente, **mas modelada de forma diferente do TCC**: virou uma *flag* booleana em `pagamentos`, não uma especialização. As tabelas `permutas` e `detalhe_permuta` existem no banco e estão **vazias e sem uso**. |
| **Notificacao** | ❌ Tabela existe com todos os campos do diagrama (`tipo`, `titulo`, `mensagem`, `lida`, `prioridade`). `obterPendentes` ⚠️ (só listagem); **`criar` ❌ e `marcarComoLida` ❌** — sequer há endpoint de marcação. |

---

## 8. Arquitetura e *stack* (Figuras 5 e 6, seção 3.2)

| Item especificado | Status | Realidade |
|---|---|---|
| Frontend Next.js responsivo | ✅ | Next.js 16.1.1 + React 19 + TypeScript + TailwindCSS 4 |
| Backend Flask (Python) | ✅ | Flask com *application factory*, blueprints, camada de serviços, tratamento centralizado de erros e logging de requisições |
| PostgreSQL | ✅ | PostgreSQL em nuvem (Neon, região sa-east-1) — 16 tabelas, 4 views, 14 triggers |
| Arquitetura em 3 camadas, comunicação unidirecional | ✅ | Frontend → Backend (REST) → Banco; frontend nunca acessa o banco |
| Axios para HTTP | ✅ | `lib/api.ts` com interceptors de token e de 401 |
| Autenticação JWT | ✅ | `PyJWT` HS256, expiração de 24h |
| SQLAlchemy (ORM) | ❌ | Usa `psycopg2` com SQL puro. **Divergência em relação ao TCC** — não compromete o resultado, mas o texto precisa ser corrigido. |
| Chart.js / Recharts (gráficos) | ❌ | Nenhuma biblioteca de gráficos instalada; não há gráfico algum no sistema |
| React Calendar | ⚠️ | O calendário foi construído à mão (semana/mês), sem a biblioteca citada — funciona, mas diverge do texto |
| Docker / docker-compose | ❌ | Não existe. A inicialização é feita por `start-sistema.bat` (Windows) |
| Google Calendar API (nó externo da Fig. 6) | ❌ | Ausente |
| HTTPS (Fig. 6) | ⚠️ | Ambiente local em HTTP (`localhost:5000` / `localhost:3000`); a conexão com o banco usa `sslmode=require` |
| Redis (cache, opcional) | ❌ | Não usado (era opcional) |

---

## 9. Requisitos não funcionais

### 9.1 Segurança — pontos críticos

| Requisito | Status | Achado |
|---|---|---|
| Autenticação com credenciais seguras | ❌ | **`auth_service.py:29-30`: `if password != "admin123": raise AuthError`.** A coluna `senha_hash` do banco é lida? Não — nem é selecionada. Qualquer um dos 4 usuários entra com a mesma senha fixa. Os hashes armazenados são o texto de exemplo `hashed_passw...`. |
| Controle de acesso por permissões (secretária, dentista, administrador) | ❌ | `tipo_usuario` é gravado no JWT (`utils/auth.py:40`) mas **nunca verificado**. Todo usuário autenticado acessa todos os endpoints. Os 3 perfis existem no banco (`admin`, `dentista`, `secretaria`). |
| Registro de auditoria para operações críticas | ⚠️ | Existe auditoria **por triggers no banco** (`log_atividades`, 51 registros de INSERT/UPDATE/DELETE em pacientes, débitos e pagamentos) — bom achado. Porém **todos os 51 registros têm `usuario_id` e `endereco_ip` NULOS**, ou seja, registra-se *o que* mudou, nunca *quem* fez. Nada é exposto na aplicação. |
| Criptografia de dados sensíveis / LGPD | ❌ | Dados de pacientes (CPF, RG, endereço, dados clínicos) em texto puro. Sem consentimento, anonimização, exportação ou exclusão de dados — a LGPD é citada 3× no TCC e não tem contrapartida técnica. |
| Proteção de credenciais | ❌ | **O arquivo `backend/.env` está versionado no Git**, expondo a string de conexão completa do banco Neon com usuário e senha. `JWT_SECRET_KEY` está com o valor literal `JWT_SECRET_KEY=`. `backend/logs/app.log` também está versionado. |
| CT-004 (acesso não autenticado deve ser negado e registrado) | ⚠️ | O bloqueio funciona (`@require_token` em todas as rotas de negócio, exceto `/api/health`); a **tentativa não é registrada em log de segurança**. |

### 9.2 Demais requisitos não funcionais

| Requisito | Status | Observação |
|---|---|---|
| Responsividade (desktop, tablet, smartphone) | ⚠️ | Tailwind com *breakpoints* em uso; a barra lateral é fixa de 64px com expansão por *hover*, padrão que não funciona bem em toque. Sem menu mobile dedicado. Não houve teste em dispositivo real. |
| Acessibilidade WCAG 2.1 | ⚠️ | Há uso pontual de `aria-haspopup`, `role="dialog"` e `title`; sem auditoria de contraste, navegação por teclado ou leitor de tela. |
| Tempo de resposta < 2s / carregamento < 3s | ⚠️ | Não medido. O logging já registra a duração de cada requisição (`app/__init__.py:47`), o que dá o instrumento pronto para medir. |
| 20 usuários concorrentes | ❌ | Não testado. O backend abre **uma conexão nova por requisição** (`db.py`), sem *pool* — é o primeiro gargalo esperado sob concorrência. |
| Backup automático diário | ⚠️ | Delegado ao Neon (não configurado nem documentado no projeto). |
| Escalabilidade até 10.000 pacientes | ⚠️ | Índices existem nas tabelas de parcelamento; a listagem de pacientes é paginada, mas `GET /api/debitos` retorna **todos** os débitos sem paginação. |
| Suporte a navegadores modernos | ✅ | Stack web padrão. |
| Múltiplas clínicas na mesma plataforma | ❌ | Não há conceito de clínica/tenant no modelo. |

---

## 10. O que existe no sistema além do TCC

Itens implementados que **não** constavam na especificação — vale citá-los na defesa como evolução do projeto:

1. **Taxa de juros configurável** nos parcelamentos, com cálculo em `Decimal` e arredondamento por `quantize` (evita erro de ponto flutuante em dinheiro).
2. **Ciclo de vida do parcelamento**: quitação antecipada do acordo inteiro e cancelamento, com estados `ativo`/`quitado`/`cancelado`/`inadimplente`.
3. **Estados adicionais de agendamento**: confirmado e realizado.
4. **Cadastro rápido de paciente** dentro do fluxo de agendamento.
5. **Views SQL analíticas** já prontas no banco: `vw_resumo_financeiro_diario`, `vw_pendencias_por_paciente`, `vw_debitos_detalhado`, `vw_agendamentos_detalhado` — nenhuma consumida pela aplicação.
6. **Auditoria por triggers** no banco (ver 9.1).
7. **Infraestrutura de qualidade do backend**: erros centralizados, logging estruturado com duração por requisição, serializador próprio para `Decimal`/`date`/`time`.

---

## 11. Defeitos técnicos encontrados durante a análise

| # | Defeito | Local | Impacto |
|---|---|---|---|
| 1 | Senha comparada com string literal `"admin123"` | `backend/app/services/auth_service.py:30` | **Crítico** — autenticação sem segurança real |
| 2 | `.env` com credenciais do banco versionado no Git | `backend/.env` | **Crítico** — exposição de credenciais |
| 3 | Cartão "Receita do dia" sempre R$ 0,00 | `dashboard_service.py` não retorna `receita_dia`; `dashboard/page.tsx:184` faz `?? 0` | Alto — indicador falso na tela principal |
| 4 | Link "Históricos 🚧" leva a rota inexistente | `components/Navbar.tsx` → `/historicos` | Médio — 404 no menu principal |
| 5 | `total_pacientes` é buscado da API mas não é exibido | `dashboard/page.tsx` (array `cards` tem só 3 itens) | Baixo — dado disponível e desperdiçado |
| 6 | `GET /api/debitos` sem paginação | `debitos_service.list_all_debitos` | Médio a longo prazo |
| 7 | Sem *pool* de conexões (1 conexão por requisição) | `backend/app/db.py` | Médio sob carga |
| 8 | Verificação de coluna via `information_schema` **em tempo de execução**, a cada pagamento | `debitos_service.py:169` | Baixo — resquício de migração; custa uma consulta extra por pagamento |
| 9 | `create_agendamento` captura `Exception` genérica e sempre reporta "Horário já agendado" | `agendamentos_service.py:110` | Médio — mascara qualquer outro erro do banco |
| 10 | `update_paciente` monta SQL interpolando **as chaves do JSON** recebido | `pacientes_service.py:171` | Médio — as chaves não são validadas contra uma lista permitida (diferente de `update_debito`, que usa *allow-list*) |
| 11 | `logs/app.log` versionado | `backend/logs/app.log` | Baixo — ruído no repositório |

---

## 12. Prioridades sugeridas para o TCC 2

**Para fechar o que o TCC promete (ordem de impacto na defesa):**

1. **Notificações internas** — implementar a criação (novo débito, parcela a vencer, consultas do dia) e a tela do centro de notificações, com marcar-como-lida. Toda a estrutura de banco já existe; falta escrever e ler.
2. **Integração com Google Calendar** — é objetivo secundário nominal e aparece em dois diagramas; as dependências e as colunas já estão prontas.
3. **Hash de senha** (`bcrypt`/`werkzeug.security`) + verificação de perfil (`tipo_usuario`) nos endpoints, e remover o `.env` do versionamento (rotacionando a senha do Neon).
4. **Histórico clínico com escrita** — rotas de criação/edição e a tela `/historicos` que hoje aponta para o vazio. É o "prontuário eletrônico" da seção 2.3 do referencial teórico.
5. **Módulo de procedimentos** — expor a tabela já populada e associá-la a débitos e agendamentos, fechando o passo 4 do diagrama de atividades e o relacionamento `Debito ↔ Procedimento` do diagrama de classes.
6. **Corrigir o cadastro de débito** para verificar débito pendente antes de inserir (passo 6 do diagrama de atividades).
7. **Painel de indicadores** — consumir `vw_resumo_financeiro_diario` e `vw_pendencias_por_paciente`, que já entregam receita do dia, taxa de ocupação e inadimplência prontas. É o caminho mais barato para transformar o dashboard atual no painel descrito no TCC.
8. **Gerador de contrato de parcelamento** (PDF) — o "gerador de contratos" citado em 1.2.2.
9. **Testes funcionais e de usabilidade** — previstos no cronograma e ainda inexistentes.

**Para alinhar o texto do TCC ao que foi construído** (mais barato que mudar o código, e igualmente válido):

- Trocar "SQLAlchemy para ORM" por "psycopg2 com SQL parametrizado".
- Remover ou marcar como não adotados: Chart.js/Recharts, React Calendar, Docker/Docker Compose, Redis.
- Registrar que a Permuta foi implementada como atributo de Pagamento, e não como especialização por herança.
- Registrar que o banco é gerenciado em nuvem (Neon), o que altera o diagrama de implantação.
- Acrescentar ao diagrama de classes os estados extras de agendamento (confirmado, realizado) e a taxa de juros do parcelamento.

---

*Relatório gerado a partir da leitura integral do PDF, do código-fonte e da introspecção do banco de dados de produção.*
