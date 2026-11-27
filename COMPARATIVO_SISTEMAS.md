# Comparação prática com sistemas existentes

Objetivo secundário 1.2.3: *"… comparação prática com sistemas existentes"*. O objetivo específico 1.2.2 pede para identificar limitações em **integração, segurança, suporte, treinamento e aderência aos processos reais da clínica**. O quadro abaixo usa esses cinco eixos, mais as funcionalidades que o TCC propõe.

> **Regra do quadro:** só entra o que foi **verificado**: no teste gratuito, numa demonstração ou na documentação oficial, com a data e a fonte. Recurso não encontrado fica como "não encontrado em DD/MM/AAAA", não como "não tem". A coluna do OdontoLedger já está preenchida a partir do código (commit indicado). As dos concorrentes ficam em branco até a verificação.

## 1. Como coletar

1. Crie conta de teste (trial) em cada sistema: **Simples Dental**, **Dental Office** e **Clinicorp**, os três citados no referencial.
2. Execute nos quatro sistemas as tarefas **T1, T2, T3 e T4** do `VALIDACAO_USABILIDADE.md`. Cronometre cada uma e conte os cliques. Se a tarefa for impossível, anote isso.
3. Preencha o quadro 2 com prints (guarde em `images/comparativo/`) e a fonte de cada célula.
4. Anote o preço do plano de entrada e as condições de suporte/treinamento da página oficial, com a data de acesso.

## 2. Quadro de funcionalidades

Legenda: ✅ tem · ⚠️ parcial (explique na nota) · ❌ não encontrado · — não verificado

| Critério | OdontoLedger | Simples Dental | Dental Office | Clinicorp | Fonte/data |
|---|---|---|---|---|---|
| **Financeiro** | | | | | |
| Pagamento por permuta (troca de serviço) registrado como recebimento | ✅ forma "Permuta" com descrição | — | — | — | |
| Parcelamento com entrada e juros configuráveis | ✅ | — | — | — | |
| Contrato do acordo gerado automaticamente (PDF) | ✅ | — | — | — | |
| Aviso de débito já existente ao lançar um novo (somar ou separar) | ✅ passo 6 da Fig. 3 | — | — | — | |
| Recebimento de parcela entrando na receita do dia | ✅ | — | — | — | |
| **Cobrança e notificações** | | | | | |
| Notificações internas (parcela vencida, a vencer, consulta do dia) | ✅ | — | — | — | |
| Lembrete de cobrança com texto pronto e link de WhatsApp | ✅ envio manual, registrado | — | — | — | |
| Envio automático de mensagens ao paciente | ❌ trabalho futuro | — | — | — | |
| **Gestão** | | | | | |
| Painel com meta de receita × realizado e projeção | ✅ | — | — | — | |
| Inadimplência e taxa de ocupação da agenda | ✅ | — | — | — | |
| Relatórios por período, forma de pagamento, procedimento e situação | ✅ com exportação CSV | — | — | — | |
| **Segurança e LGPD** | | | | | |
| Perfis de acesso (admin, dentista, secretária) | ✅ | — | — | — | |
| Trilha de auditoria com usuário e IP | ✅ | — | — | — | |
| Registro de consentimento por finalidade | ✅ | — | — | — | |
| Exportação dos dados do paciente (art. 18) | ✅ JSON | — | — | — | |
| Anonimização a pedido do titular | ✅ respeitando a guarda do prontuário | — | — | — | |
| **Integração, suporte e treinamento** | | | | | |
| Integração com agenda externa (Google Calendar) | ❌ descontinuada, ver `DESCONTINUACAO_GOOGLE_CALENDAR.md` | — | — | — | |
| Uso no celular | ⚠️ web responsiva com menu móvel; sem app | — | — | — | |
| Suporte e treinamento | ⚠️ projeto acadêmico, sem suporte comercial | — | — | — | |
| Preço do plano de entrada | não se aplica | — | — | — | |

## 3. Quadro de tarefas (comparação prática)

| Tarefa | OdontoLedger (tempo · cliques) | Simples Dental | Dental Office | Clinicorp |
|---|---|---|---|---|
| T1 — registrar débito (paciente já devedor) | | | | |
| T2 — parcelar e emitir contrato | | | | |
| T3 — receber parcela por permuta | | | | |
| T4 — preparar cobrança do maior devedor | | | | |

Meça todos os sistemas **com o mesmo operador** (você) e depois de uma rodada de familiarização em cada um. Os tempos do OdontoLedger com usuários reais vêm do teste de usabilidade; não misture as duas medições no mesmo gráfico.

## 4. Como escrever a discussão

- Mostre onde o OdontoLedger resolve uma limitação apontada no referencial (permuta, formalização do acordo, indicadores) **e** onde ele fica atrás (suporte, app, integrações, maturidade).
- Não conclua que é "melhor": um sistema acadêmico testado com poucos usuários não sustenta essa afirmação. O que dá para defender é que as funcionalidades propostas atendem a necessidades que os sistemas avaliados não cobrem, ou cobrem só em parte.
