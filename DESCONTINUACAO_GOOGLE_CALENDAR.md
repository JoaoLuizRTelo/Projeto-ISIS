# Descontinuação da integração com o Google Calendar

**Decisão tomada em:** 26/08/2026
**Escopo afetado:** objetivo secundário da seção 1.2.3 do TCC
**Status do código:** andaime removido (ver seção 3 deste documento)

> ⚠️ **Confirme com seu orientador antes de aplicar as mudanças no texto.** Este
> documento organiza a decisão e oferece redações prontas — mas quem define o que
> a banca aceita é ele.

---

## 1. Onde o Google Calendar aparece no TCC

A integração não está em uma linha só: ela atravessa **6 trechos de texto e 2
diagramas**. Retirar apenas a menção da 1.2.3 deixaria o trabalho inconsistente.

| # | Local | Página | O que diz hoje | Ação |
|---|---|---|---|---|
| 1 | **Seção 1.2.3** — Objetivos secundários | 13 | "Integração bidirecional e personalizada com o Google Calendar." | **Remover** o item (ver §2.1) |
| 2 | **Seção 2.4** — Referencial teórico | 18 | "...conectividade com serviços externos, como o Google Calendar para a sincronização de agendamentos. Conforme aponta (SERVERA, 2024)..." | **Manter** (ver §2.5) |
| 3 | **Seção 3.3.2** — descrição da Fig. 2 | 22 | "Destaca-se a funcionalidade de sincronização com o Google Calendar (sistema externo), que garante a integração automática..." | **Reescrever** (§2.2) |
| 4 | **Seção 3.3.2** — parágrafo final | 22 | "A integração com o Google Calendar é representada por uma relação de comunicação (comunica)..." | **Excluir o parágrafo inteiro** |
| 5 | **Seção 3.3.4** — descrição da Fig. 4 | 25 | "Agendamento (gestão de consultas com sincronização Google Calendar)" | **Reescrever** (§2.3) |
| 6 | **Seção 3.3.6** — descrição da Fig. 6 | 28 | "Serviços Externos: Integração com Google Calendar API através de HTTPS e autenticação OAuth 2.0..." | **Excluir o parágrafo inteiro** (§2.4) |
| 7 | **Figura 2** (diagrama) | 22 | Ator/sistema externo "Google Calendar" + caso de uso "Sincronizar com Google Calendar" + relação «comunica» | **Redesenhar** sem eles |
| 8 | **Figura 4** (diagrama) | ~26 | Método `sincronizarComGoogleCalendar()` na classe `Agendamento` | **Redesenhar** sem o método |
| — | **Figura 6** (diagrama) | ~28 | Nó "Serviços Externos / Google Calendar API" | **Redesenhar** sem o nó |

---

## 2. Redações prontas

### 2.1 Seção 1.2.3 — Objetivos secundários

Basta **apagar a linha** do Google Calendar. A seção fica:

> **1.2.3 Objetivos secundários**
>
> - Painel de indicadores de desempenho operacional e metas financeiras.
> - Validar a efetividade do sistema proposto por meio de testes com usuários e
>   comparação prática com sistemas existentes.

Não é preciso justificar aqui — a justificativa completa vai na seção de
limitações (§2.6), que é onde a banca espera encontrá-la.

### 2.2 Seção 3.3.2 — descrição da Figura 2

**Trecho atual:**

> • Gestão de agendamentos: Permite criar, visualizar, atualizar e cancelar
> agendamentos. Destaca-se a funcionalidade de sincronização com o *Google
> Calendar* (sistema externo), que garante a integração automática dos
> agendamentos da clínica com calendários externos, facilitando o acompanhamento
> de consultas e reduzindo conflitos de horários.

**Substituir por:**

> • Gestão de agendamentos: Permite criar, visualizar, atualizar e cancelar
> agendamentos, com registro obrigatório do motivo do cancelamento. Destaca-se a
> detecção automática de conflitos de horário do profissional, que impede o
> agendamento de duas consultas simultâneas para o mesmo dentista, e a
> associação de procedimentos à consulta, que antecipa a estimativa de valor do
> atendimento.

*Por que essa troca funciona:* o texto original vendia a redução de conflitos de
horário como benefício da sincronização externa. O sistema **realmente** resolve
conflitos de horário — mas por uma constraint de unicidade no banco, tratada em
`agendamentos_service.create_agendamento`. Você troca uma promessa não cumprida
por um recurso que existe e pode ser demonstrado ao vivo.

Depois, **apague o parágrafo inteiro** que começa com "A integração com o Google
Calendar é representada por uma relação de comunicação (comunica)...".

### 2.3 Seção 3.3.4 — descrição da Figura 4

**Trecho atual:**

> ...`Agendamento` (gestão de consultas com sincronização Google Calendar),
> `Procedimento` (serviços oferecidos)...

**Substituir por:**

> ...`Agendamento` (gestão de consultas, com controle de estados e detecção de
> conflitos de horário), `Procedimento` (catálogo de serviços e valores de
> referência)...

### 2.4 Seção 3.3.6 — descrição da Figura 6

**Apague o parágrafo inteiro:**

> ~~Serviços Externos: Integração com Google Calendar API através de HTTPS e
> autenticação OAuth 2.0, permitindo sincronização automática de agendamentos
> entre o sistema e calendários externos.~~

E **ajuste o parágrafo do Servidor de Aplicação**, que hoje termina com
"...e integra-se com serviços externos via HTTPS/REST API". Remova essa oração
final.

> ⚠️ **Aproveite para corrigir outro erro na mesma seção:** o texto descreve o
> Servidor de Banco de Dados como se fosse infraestrutura própria. O banco é
> **gerenciado em nuvem (Neon, região sa-east-1)**. Isso já constava da lista de
> ajustes do backlog.

### 2.5 Seção 2.4 — Referencial teórico: **manter**

Este é o único trecho que **não** precisa mudar. Ele não promete um recurso: cita
(SERVERA, 2024) para discutir o benefício da integração via APIs no estado da
arte, usando o Google Calendar como exemplo do setor. Referencial teórico
descreve o campo, não o seu sistema.

Se quiser blindar de vez contra a pergunta "você citou isso e não fez?", basta
acrescentar uma oração ao final do parágrafo:

> Embora reconhecidamente benéfica, esse tipo de integração não foi incorporada
> ao escopo implementado neste trabalho, pelas razões discutidas na seção de
> limitações.

### 2.6 Justificativa da descontinuação (texto principal)

Coloque em **Limitações do trabalho** ou **Trabalhos futuros**, no capítulo de
resultados do TCC 2:

> **Integração com o Google Calendar**
>
> Entre os objetivos secundários inicialmente propostos, a integração
> bidirecional com o Google Calendar não foi implementada. A decisão foi tomada
> de forma deliberada, com base em três fatores.
>
> Primeiro, o custo de implementação mostrou-se desproporcional ao caráter
> secundário do objetivo. A integração exigiria a implementação completa do fluxo
> de autorização OAuth 2.0, o armazenamento seguro e a renovação periódica de
> *refresh tokens* por usuário, o tratamento de indisponibilidade da API externa
> sem comprometer o agendamento local e, para atender ao requisito de
> bidirecionalidade, um mecanismo de notificação por *webhooks* ou de consulta
> periódica ao serviço remoto.
>
> Segundo, a integração comprometeria a própria etapa de validação prevista neste
> trabalho. Aplicações que solicitam acesso a dados de calendário de terceiros
> permanecem restritas a um conjunto fechado de contas de teste até passarem pelo
> processo de verificação do provedor, o que inviabilizaria a demonstração da
> funcionalidade nos testes com usuários reais.
>
> Terceiro, e principal, a priorização favoreceu o aprofundamento do módulo
> central do sistema. O esforço foi direcionado ao controle financeiro —
> parcelamentos com juros configuráveis, quitação antecipada, gestão de permutas
> e múltiplas formas de pagamento — e ao módulo de notificações internas
> automatizadas, este último um objetivo específico, e portanto de precedência
> sobre os secundários.
>
> Registra-se a integração com serviços de calendário como possibilidade de
> evolução futura. Uma alternativa de menor complexidade, também não implementada,
> seria a exportação da agenda no formato iCalendar (RFC 5545), compatível com
> Google Calendar, Outlook e Apple Calendar sem necessidade de autorização
> delegada.

---

## 3. Limpeza já feita no código

Sem isso, o andaime denunciaria a funcionalidade ausente — um membro da banca que
abrisse o `requirements.txt` veria as bibliotecas do Google e perguntaria.

| O que | Onde | Situação |
|---|---|---|
| `google-auth==2.25.2` | `backend/requirements.txt` | removida |
| `google-auth-oauthlib==1.1.0` | `backend/requirements.txt` | removida |
| `google-auth-httplib2==0.2.0` | `backend/requirements.txt` | removida |
| `google-api-python-client==1.12.8` | `backend/requirements.txt` | removida |
| Coluna `event_id_google` | `agendamentos` | removida |
| Coluna `enviado_google_calendar` | `agendamentos` | removida |

**Migração:** `backend/migrations/remove_google_calendar.sql` (já aplicada).

**Verificação antes de remover:** os 27 agendamentos tinham `event_id_google`
nulo e `enviado_google_calendar` falso em 100% dos casos — nenhum dado foi
perdido. Após a remoção, os 27 agendamentos continuam íntegros e as duas
baterias de testes (fases 2 e 3) seguem passando integralmente.

Nenhuma linha de código Python ou TypeScript importava essas bibliotecas, o que
confirma o diagnóstico original: a integração nunca saiu do papel.

---

## 4. O que dizer se a banca perguntar

> **"Você declarou a integração com o Google Calendar como objetivo. Por que não
> fez?"**

O ponto forte da sua resposta é que a decisão foi **documentada e fundamentada**,
não esquecida:

1. Era objetivo **secundário** — a hierarquia declarada na própria seção 1.2 do
   trabalho coloca os objetivos específicos à frente.
2. Os objetivos **específicos** foram entregues: notificações internas
   automatizadas e controle financeiro com permutas, múltiplos métodos de
   pagamento e parcelamentos.
3. O custo era desproporcional, e a integração **atrapalharia a validação com
   usuários** — que é outro objetivo secundário, este sim entregue.
4. Está registrada como trabalho futuro, com um caminho alternativo concreto
   (iCalendar/RFC 5545) já identificado.

Trocar um objetivo secundário por profundidade no módulo central é uma decisão de
engenharia defensável. O que seria indefensável é o silêncio: a promessa no texto
sem menção alguma ao que aconteceu com ela.
