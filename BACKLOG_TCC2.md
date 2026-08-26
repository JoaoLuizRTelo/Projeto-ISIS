# Backlog TCC 2 — OdontoLedger

**Base:** `TCC_joaoluizrtelo_v2 (4).pdf` e o diagnóstico em [`ANALISE_CONFORMIDADE_TCC.md`](ANALISE_CONFORMIDADE_TCC.md) (12/08/2026).
**Estado verificado em:** 26/08/2026 · branch `dev` · **fase 2 concluída** (itens 1 e 2)
**Escopo:** apenas o que **falta**. O que já foi entregue está resumido na seção final.

> Cada item traz a referência no TCC (o "por que ele conta na defesa"), a evidência do estado atual no código e as tarefas concretas com os arquivos a tocar.

---

## 0. Pendências imediatas — fase 1.1

- [x] **Commitar a correção de autenticação.** Feito na fase 2.
- [x] **Rodar `python backend/scripts/reset_user_passwords.py`.** Já executado — os 4 usuários têm hash `scrypt:32768:8:1$...` real no banco (verificado em 26/08/2026).
- [ ] ⚠️ **Rotacionar a senha do Neon.** *Continua em aberto e só você pode fazer:* exige o console do Neon. O `.env` saiu do índice em *fase 1* (`76921d3`) mas **continua no histórico do Git** — a credencial `npg_2jTk...` deve ser considerada exposta. Passos: Neon → Project → Roles → `neondb_owner` → *Reset password* → atualizar `DATABASE_URL` no `backend/.env`.
- [x] **Definir `JWT_SECRET_KEY` real** e conferir o `.env.example`. `JWT_SECRET_KEY` já era real; o `SECRET_KEY` ainda era o placeholder `sua_chave_secreta_super_longa_aqui_123456` e foi rotacionado (48 bytes aleatórios). `.env.example` reescrito com `LOG_LEVEL` e instruções de geração.

---

## Ordem sugerida de execução

| Fase | Itens | Por que nessa ordem |
|---|---|---|
| ~~**2**~~ | ~~1 · 2~~ | ✅ **Concluída em 26/08/2026** |
| **3** | 3 · 4 | Tabelas já populadas; fecham o passo 4 da Fig. 3 e o prontuário da seção 2.3 |
| **4** | 5 · 6 | Objetivo secundário nominal (Calendar) e o passo 6 da Fig. 3 |
| **5** | 7 · 8 · 9 | Painel, contrato em PDF e lembretes — completam os objetivos de 1.2.2 |
| **6** | 10 · 11 · 12 | LGPD/auditoria, testes e requisitos não funcionais |

---

## 1. Notificações internas ✅ **CONCLUÍDO** (26/08/2026)

**TCC:** objetivo específico 1.2.2 · módulo inteiro da Fig. 1 · passo 8 do diagrama de atividades (Fig. 3) · classe `Notificacao` (Fig. 4).

- [x] `criar_notificacao(cur, usuario_id, tipo, titulo, mensagem, prioridade)` em `notificacoes_service.py`, mais `criar_notificacao_para_perfis` e `notificar_perfis_sem_duplicar`. **Recebem um cursor, não um DSN**, para que a notificação entre na mesma transação da operação que a originou (rollback do débito → nenhuma notificação órfã).
- [x] Notificação ao **criar débito** (`debitos_service.create_debito`) — fecha o passo 8 da Fig. 3. Vai para admin + secretaria, exceto o próprio autor.
- [x] Notificação de **parcela a vencer (3 dias) e vencida**, geradas dentro de `atualizar_parcelas_vencidas`. Idempotentes: a 2ª execução no mesmo dia cria 0.
- [x] Notificação de **consultas do dia** (`POST /api/notificacoes/rotina-diaria`, uma por dentista) e de **cancelamento de agendamento** (dentista + recepção).
- [x] Notificação de **novo agendamento** para o dentista (além do previsto).
- [x] `PATCH /api/notificacoes/<id>/lida` (`marcarComoLida` da Fig. 4), `PATCH /api/notificacoes/lidas` e `GET /api/notificacoes/contagem`. Marcar notificação de outro usuário devolve 404.
- [x] Frontend: `NotificacoesPanel.tsx` — sino com contador na `Navbar` (polling de 60 s só da contagem) e central lateral com ícone/cor por tipo, tempo relativo e "marcar todas". Grupo `notificacoes` adicionado ao `lib/api.ts`.
- [x] `PATCH` liberado no CORS (`app/__init__.py`) — sem isso o preflight do navegador barraria a marcação de lida.

**Entregue em:** `backend/app/services/notificacoes_service.py`, `backend/app/routes/notificacoes.py`, `debitos_service.py`, `parcelamentos_service.py`, `agendamentos_service.py`, `app/__init__.py`, `frontend-odontoledger/src/components/NotificacoesPanel.tsx`, `src/components/Navbar.tsx`, `src/lib/api.ts`.

> **Operação:** `POST /api/parcelamentos/atualizar-vencidas` e `POST /api/notificacoes/rotina-diaria` precisam ser chamados uma vez por dia. Hoje são manuais — agendar (cron/Task Scheduler) é item da fase 6.

---

## 2. Controle de acesso por perfil ✅ **CONCLUÍDO** (26/08/2026)

**TCC:** requisito não funcional de segurança — perfis secretária, dentista e administrador.

- [x] Decorator `require_role(...)` em `app/utils/auth.py`, com a autenticação extraída para `_autenticar()` (reaproveitada por `require_token`). Valida os perfis na importação, então um typo quebra no boot e não em produção.
- [x] Toda negativa é registrada no logger `app.security` com usuário, perfil, método, rota e IP — **atende o caso de teste CT-004** e adianta parte do item 10.
- [x] Nova exceção `ForbiddenError` (403) em `errors.py`.
- [x] Matriz aplicada: **escrita financeira** (débitos, pagamentos, parcelamentos, `atualizar-vencidas`) → `admin` + `secretaria`; **escrita clínica** (pacientes, agendamentos) → `admin` + `dentista` + `secretaria`; **usuários** → só `admin`. Leitura segue aberta a qualquer autenticado. Nenhuma rota aceita mais o perfil `paciente`.
- [x] `POST /api/auth/alterar-senha` — exige a senha atual (token vazado não basta), mínimo de 8 caracteres, recusa senha igual à anterior.
- [x] CRUD de usuários restrito a `admin`: `usuarios_service.py` + `routes/usuarios.py`. `senha_hash` nunca sai do serviço; e-mail duplicado devolve 409; **exclusão é inativação** (`usuarios` é referenciado por agendamentos, débitos, pagamentos e auditoria); um admin não pode se rebaixar nem se desativar.
- [x] `GET /api/usuarios/dentistas` (qualquer autenticado) para alimentar o seletor de dentista.
- [x] Frontend: `usePermissoes()` em `store/auth.ts`; item "Usuários" só para admin; ações financeiras escondidas em `/debitos`, `/parcelamentos` e `/pacientes/[id]/debitos` com aviso de somente-leitura; perfil exibido na Navbar; diálogo "Alterar senha"; tela `/usuarios` com legenda do que cada perfil pode fazer.
- [x] O perfil é lido do payload do JWT quando o `localStorage` foi gravado por uma sessão antiga (sem `tipo_usuario`), evitando menu errado até o próximo login.

> **Nota:** esconder botão não é controle de acesso — quem barra de fato é o `require_role`. A UI só evita cliques que resultariam em 403.

> **Pendência conhecida (fora do escopo da fase 2):** `/agendamentos` usa o **id do usuário logado como `dentista_id`** (`page.tsx:711`). Uma secretária criando agendamento se registra como dentista. O endpoint `GET /api/usuarios/dentistas` já existe para corrigir isso — cabe na fase 3, junto do módulo de procedimentos.

---

## 3. Módulo de procedimentos

**TCC:** classe `Procedimento` (Fig. 4) · passo 4 da Fig. 3 ("preenchimento de procedimentos") · relação `Debito ↔ Procedimento`.
**Hoje:** tabela `procedimentos` com 6 registros e tabela de ligação `procedimento_agendamento` (0 registros). **Nenhuma rota, serviço ou tela** — nenhum arquivo `.py` do backend sequer menciona "procedimento". O procedimento do débito é texto livre.

- [ ] `procedimentos_service.py` + blueprint `procedimentos` (CRUD e listagem) registrado em `backend/app/routes/__init__.py`
- [ ] Associar procedimentos ao **agendamento** (usar `procedimento_agendamento`)
- [ ] Associar procedimentos ao **débito** (`associarProcedimento` da Fig. 4), substituindo o texto livre — migração + valor sugerido
- [ ] Frontend: seleção de procedimentos nos formulários de agendamento e de débito; tela de gestão do catálogo

---

## 4. Histórico clínico com escrita

**TCC:** classe `HistoricoClinico` (Fig. 4, métodos `adicionar` e `atualizar`) · caso de uso "visualizar histórico clínico completo" (Fig. 2) · prontuário eletrônico da seção 2.3.
**Hoje:** só leitura — o único `SELECT` está em `backend/app/services/pacientes_service.py:78`. Sem `POST`/`PUT` e sem tela; o link `/historicos` foi removido da Navbar em *fase 1.1*, então o gap está apenas escondido.

- [ ] `POST /api/pacientes/<id>/historico` e `PUT /api/historico/<id>`
- [ ] Contemplar os campos já existentes na tabela: queixa, diagnóstico, **odontograma**, tratamento, medicações
- [ ] Tela de registro/edição em `/pacientes/[id]` (o histórico já é exibido lá)
- [ ] Reativar o item de menu quando a tela existir

---

## 5. Integração com Google Calendar

**TCC:** objetivo secundário 1.2.3 ("integração bidirecional e personalizada") · ator externo nas Figs. 2 e 6 · método `sincronizarComGoogleCalendar` (Fig. 4).
**Hoje:** **zero linha de código.** As libs `google-auth*` / `google-api-python-client` estão no `requirements.txt` (linhas 6–9) e as colunas `event_id_google` e `enviado_google_calendar` existem em `agendamentos`, mas nunca são preenchidas.

- [ ] Fluxo OAuth 2.0 (consentimento e `refresh_token` por usuário — precisa de tabela ou colunas em `usuarios`)
- [ ] `google_calendar_service.py`: criar, atualizar e remover evento
- [ ] Ganchos em `create_agendamento`, `update_agendamento` e `cancelar_agendamento`, gravando `event_id_google` e `enviado_google_calendar`
- [ ] Tratar falha da API sem quebrar o agendamento local (flag de pendência ou retentativa)
- [ ] Frontend: botão "Conectar Google Calendar" e indicador de sincronização no agendamento
- [ ] *(Bidirecional — se o tempo permitir, importar eventos externos; senão, registrar no texto como sincronização unidirecional.)*

---

## 6. Regra de débito duplicado (passo 6 da Fig. 3)

**TCC:** o diagrama de atividades manda **verificar se o paciente já tem débito pendente e aumentar o existente** (passo 6) e **atualizar `valorTotalDebito` do paciente** (passo 7).
**Hoje:** `create_debito` (`backend/app/services/debitos_service.py:57`) sempre insere um registro novo; `valorTotalDebito` não existe na tabela `pacientes`.

- [ ] Consultar débito pendente do paciente antes do `INSERT` e oferecer incremento (métodos `aumentar`/`reduzir` da Fig. 4)
- [ ] Decidir e registrar: coluna `valor_total_debito` em `pacientes` **ou** justificar no texto que o valor é derivado de `SUM(saldo_devedor)`
- [ ] Frontend: confirmação "este paciente já possui débito pendente — somar ao existente?"

---

## 7. Painel de indicadores e metas

**TCC:** objetivo 1.2.2 ("painel de indicadores de desempenho operacional e metas financeiras").
**Hoje:** 4 cartões no dashboard, **nenhum gráfico** (não há Recharts/Chart.js em `frontend-odontoledger/package.json`), sem taxa de ocupação e sem metas. A tabela `indicadores_desempenho` está vazia e as views analíticas nunca são consumidas.

- [ ] Consumir `vw_resumo_financeiro_diario` e `vw_pendencias_por_paciente` (já prontas no banco)
- [ ] Taxa de ocupação da agenda e evolução de receita (série temporal)
- [ ] Cadastro de **metas financeiras** e comparativo meta × realizado (usar `indicadores_desempenho`)
- [ ] Instalar uma lib de gráficos e adicionar 2–3 gráficos ao dashboard
- [ ] Inadimplência consolidada (hoje só aparece em `/parcelamentos`)

---

## 8. Gerador de contrato de parcelamento (PDF)

**TCC:** objetivo 1.2.2 — "formalização de acordos verbais (gerador de contratos)".
**Hoje:** nada é emitido; não há nenhuma biblioteca de PDF no `requirements.txt`.

- [ ] Escolher a lib (ex.: ReportLab ou WeasyPrint) e adicionar ao `requirements.txt`
- [ ] Template do contrato: dados do paciente, valor, entrada, número de parcelas, juros, vencimentos, forma de pagamento
- [ ] `GET /api/parcelamentos/<id>/contrato` devolvendo o PDF
- [ ] Botão "Gerar contrato" em `/parcelamentos`

---

## 9. Lembretes de cobrança para inadimplentes

**TCC:** caso de uso "gerar lembretes de cobrança" (Fig. 1) · método `gerarLembrete` da classe `Parcelamento` (Fig. 4).
**Hoje:** só `POST /api/parcelamentos/atualizar-vencidas`, que muda o status para `vencido`. Nada gera ou envia lembrete.

- [ ] `gerar_lembrete(parcelamento_id)` produzindo o texto do lembrete
- [ ] Integrar com o item 1 (notificação interna) — caminho mais barato e suficiente para a defesa
- [ ] *(Opcional)* envio externo por e-mail/WhatsApp — se ficar fora do escopo, registrar isso no texto

---

## 10. LGPD e auditoria

**TCC:** a LGPD é citada 3× · requisito não funcional "registro de auditoria para operações críticas" · caso de teste CT-004.
**Hoje:** os triggers gravam `log_atividades`, mas **todos os registros têm `usuario_id` e `endereco_ip` nulos** — registra-se *o que* mudou, nunca *quem*. Nada é exposto na aplicação. Pacientes não têm rota de exclusão nem inativação (só GET/POST/PUT).

- [ ] Propagar o usuário autenticado até os triggers (ex.: `SET LOCAL app.usuario_id` na conexão) e gravar o IP
- [ ] Registrar tentativas de acesso negado em log de segurança (**CT-004**)
- [ ] Tela de auditoria para o perfil `admin`
- [ ] Inativação/exclusão de paciente (`ativo` já está na allow-list de `pacientes_service.py`)
- [ ] Exportação dos dados do paciente e registro de consentimento

---

## 11. Testes funcionais e com usuários

**TCC:** objetivo "validar a efetividade do sistema por meio de testes com usuários e comparação prática com sistemas existentes" · previsto no cronograma do TCC 2.
**Hoje:** os `test_*.py` do backend cobrem apenas serialização de `Decimal`/`date`.

- [ ] Testes de integração dos endpoints críticos (login, débito, pagamento, parcelamento, agendamento)
- [ ] Executar os casos de teste do TCC (incluindo CT-004) e registrar os resultados
- [ ] Roteiro de teste de usabilidade com usuários reais + coleta de resultados
- [ ] Quadro comparativo com os sistemas existentes citados no referencial

---

## 12. Requisitos não funcionais

**Hoje:** `backend/app/db.py` abre **uma conexão nova por requisição** (sem pool) — primeiro gargalo esperado nos "20 usuários concorrentes"; o tempo de resposta nunca foi medido, apesar de o log já registrar a duração de cada requisição (`app/__init__.py:47`); a barra lateral fixa com expansão por *hover* não funciona bem em toque.

- [ ] Pool de conexões (`psycopg2.pool` ou PgBouncer)
- [ ] Medir tempo de resposta (< 2 s) a partir dos logs já existentes e registrar no TCC
- [ ] Teste de carga com 20 usuários concorrentes
- [ ] Menu mobile dedicado e verificação de responsividade em dispositivo real
- [ ] Auditoria mínima de acessibilidade (contraste, navegação por teclado)
- [ ] Documentar a estratégia de backup diário (hoje delegada ao Neon, sem documentação)

---

## Ajustes no texto do TCC (mais baratos que código)

- [ ] Trocar "SQLAlchemy para ORM" por "psycopg2 com SQL parametrizado"
- [ ] Remover da stack declarada: Chart.js/Recharts, React Calendar, Docker/Docker Compose e Redis — nenhum está no projeto (o calendário foi construído à mão)
- [ ] Registrar que a **Permuta** virou atributo de `Pagamento` (flag `is_permuta`), e não uma especialização por herança; as tabelas `permutas` e `detalhe_permuta` estão vazias e sem uso
- [ ] Atualizar o diagrama de implantação: banco gerenciado em nuvem (Neon, sa-east-1)
- [ ] Acrescentar ao diagrama de classes os estados extras de agendamento (`confirmado`, `realizado`) e a taxa de juros configurável do parcelamento
- [ ] Citar como evolução além do especificado: quitação antecipada e cancelamento de parcelamento, cadastro rápido de paciente no fluxo de agendamento, auditoria por triggers e o serializador próprio de `Decimal`/`date`/`time`

---

## Já concluído nas fases 1 e 1.1 (não refazer)

| Item | Onde |
|---|---|
| Hash de senha real (`check_password_hash`) | `backend/app/services/auth_service.py:30` — *falta commitar* |
| `.env` e `logs/` fora do versionamento | `.gitignore` + remoção em `76921d3` |
| Cartão "Receita do dia" (estava sempre R$ 0,00) | `backend/app/services/dashboard_service.py:23` |
| Paginação em `GET /api/debitos` | `backend/app/services/debitos_service.py:12` |
| Motivo de cancelamento obrigatório | `backend/app/services/agendamentos_service.py:171` |
| Allow-list de campos em `update_paciente` | `backend/app/services/pacientes_service.py:164` |
| `except` genérico que mascarava erros do banco | `backend/app/services/agendamentos_service.py:97` |
| Consulta a `information_schema` a cada pagamento | removida |
| Link `/historicos` quebrado no menu | `frontend-odontoledger/src/components/Navbar.tsx` |
| Card "Total de pacientes" no dashboard | `frontend-odontoledger/src/app/dashboard/page.tsx:205` |

## Concluído na fase 2 (26/08/2026)

| Item | Onde |
|---|---|
| Módulo de notificações internas de ponta a ponta (item 1) | `notificacoes_service.py`, `routes/notificacoes.py`, `NotificacoesPanel.tsx` |
| Geradores automáticos: débito, parcela a vencer/vencida, consultas do dia, agendamento criado/cancelado | ganchos em `debitos_service.py`, `parcelamentos_service.py`, `agendamentos_service.py` |
| `require_role` + log de acesso negado (CT-004) | `app/utils/auth.py`, `app/errors.py` |
| CRUD de usuários restrito ao admin + tela `/usuarios` | `usuarios_service.py`, `routes/usuarios.py`, `src/app/usuarios/page.tsx` |
| Troca de senha do próprio usuário | `POST /api/auth/alterar-senha`, `AlterarSenhaDialog.tsx` |
| `SECRET_KEY` rotacionada e `.env.example` completo | `backend/.env`, `backend/.env.example` |
| `PATCH` liberado no CORS | `app/__init__.py` |
