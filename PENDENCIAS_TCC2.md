# Pendências do OdontoLedger para o TCC 2

*Situação conferida em 28/09/2026, no repositório e no banco principal (consultas só de leitura).*

## Resumo

**O código que o TCC 1 promete está implementado, testado e com as migrações aplicadas no banco principal.** A suíte tem 166 testes de integração, todos passando. O teste de carga, com 20 usuários simultâneos, terminou sem erros e com p95 de 264 ms.

O que falta está em três frentes:

| Frente | Itens | Quem faz |
|---|---|---|
| Fechar a entrega do código | 3 | Autor |
| Validação exigida pelo objetivo 1.2.3 | 2 | Autor, com participantes |
| Texto do TCC 2 | 9 ajustes | Autor |

Nenhum item depende de novo desenvolvimento.

---

## 1. Fechar a entrega do código

### 1.1 Commitar o trabalho de 26/09 — **urgente**

Há 49 arquivos alterados ou novos sem commit desde `9526aba`: painel e metas, cobrança, relatórios, LGPD/auditoria, pool de conexões, menu mobile, testes e os dois roteiros de validação. **As migrações já estão no banco principal, mas o código que as usa ainda não está no Git.** Se o working tree se perder, o banco fica à frente do repositório.

Título sugerido:

```
feat: painel e metas, lembrete de cobrança, relatórios, LGPD/auditoria e pool de conexões
```

- O `package-lock.json` mudou por causa do Recharts; ele entra no commit.
- O `FALTA_TCC2.md` é ignorado pelo Git (`.gitignore`) e fica só na máquina. Este relatório **não** é ignorado: decida se ele entra no commit ou se vai para o `.gitignore`.

### 1.2 Conferir as telas novas no navegador

O build de produção passou e todas as rotas novas responderam 200 com dados reais do banco de teste. Mesmo assim, **ninguém olhou as telas renderizadas**: a extensão do Chrome não estava conectada na sessão de 26/09. Antes de apresentar, abra:

- [ ] `/dashboard`: os três gráficos, a troca 6/12 meses, o botão "Ver tabela" e o formulário de meta (logado como admin)
- [ ] `/cobrancas`: a lista de inadimplentes e o modal do lembrete (copiar texto, abrir no WhatsApp, registrar envio)
- [ ] `/relatorios`: as duas abas, os filtros e a exportação CSV abrindo no Excel com acentos corretos
- [ ] `/auditoria`: os filtros, a paginação e o detalhe "antes/depois" de uma alteração
- [ ] Ficha de um paciente: a seção "Privacidade e LGPD" e o botão "Lembrete de cobrança"
- [ ] `/parcelamentos`: o novo modal de quitação, que pede a forma de pagamento
- [ ] Celular (ou DevTools em 390 px): a barra superior e a gaveta do menu

### 1.3 Agendar a rotina diária no Windows

**Confirmado em 28/09: a tarefa não existe** (`schtasks` não a encontra), e a tabela `indicadores_desempenho` do principal está **vazia**. A rotina faz três coisas:

1. Marca parcelas vencidas e gera os avisos de cobrança
2. Gera as notificações de consultas do dia
3. **Grava a fotografia diária que alimenta o gráfico "Inadimplência dia a dia"**

Hoje ela só roda quando o `start-sistema.bat` sobe o sistema. **A inadimplência de um dia que passou não pode ser recalculada depois**, então cada dia sem rotina é um ponto a menos no gráfico. Para ter uma curva útil na defesa, agende o quanto antes.

Num terminal do Windows (troque `<caminho>` pela pasta do projeto):

```
schtasks /Create /SC DAILY /ST 07:00 /TN "OdontoLedger - rotina diaria" ^
  /TR "\"<caminho>\backend\venv\Scripts\python.exe\" \"<caminho>\backend\scripts\rotina_diaria.py\""
```

A tarefa só roda com o computador ligado.

---

## 2. Validação (objetivo secundário 1.2.3)

O TCC 1 promete *"validar a efetividade do sistema proposto por meio de testes com usuários e comparação prática com sistemas existentes"*. Os roteiros estão prontos; falta executá-los. **É o item que mais consome tempo de calendário**, porque depende de agendar com pessoas.

### 2.1 Teste de usabilidade — `VALIDACAO_USABILIDADE.md`

- [ ] **Perguntar ao orientador se a pesquisa precisa passar pelo Comitê de Ética** (Plataforma Brasil). Faça isso primeiro: se precisar, o prazo do CEP define o cronograma.
- [ ] Recrutar de 3 a 5 secretárias/recepcionistas e de 2 a 3 dentistas
- [ ] Preparar o ambiente **no banco de teste**, nunca no principal (seção 2 do roteiro)
- [ ] Aplicar as 9 tarefas, a SEQ, o SUS e a entrevista final
- [ ] Tabular: taxa de sucesso, tempo mediano, SEQ por tarefa, nota SUS e lista de problemas com gravidade

### 2.2 Comparação prática — `COMPARATIVO_SISTEMAS.md`

- [ ] Criar contas de teste no Simples Dental, no Dental Office e no Clinicorp
- [ ] Preencher o quadro de funcionalidades **com a fonte e a data de cada célula**. As colunas dos concorrentes estão em branco de propósito: não há dado verificado sobre eles.
- [ ] Cronometrar as tarefas T1 a T4 nos quatro sistemas e guardar os prints em `images/comparativo/`

---

## 3. Segurança operacional

### 3.1 Rotacionar a senha do banco Neon

O `.env` com a senha do banco saiu do índice do Git em `76921d3`, mas **continua no histórico**. Quem tiver acesso ao repositório consegue recuperá-la.

Neon → Project → Roles → `neondb_owner` → Reset password. Depois, atualize `DATABASE_URL` (e `DATABASE_URL_TEST`, se for o mesmo papel) no `backend/.env`.

Se o repositório for público, ou for ficar público para a banca, faça isto **antes** de compartilhar o link.

---

## 4. Ajustes no texto do TCC 2

Cada item evita uma divergência entre o que o texto diz e o que o sistema faz, que a banca pode encontrar sozinha.

| # | Onde | Ajuste |
|---|---|---|
| 1 | Figs. 2, 4 e 6; seções 3.3.2 e 3.3.6 | Remover o Google Calendar. O roteiro está em `DESCONTINUACAO_GOOGLE_CALENDAR.md` |
| 2 | Stack | Trocar "SQLAlchemy" por "psycopg2 com SQL parametrizado". Manter Recharts (agora está no projeto). Remover Chart.js, React Calendar, Docker e Redis |
| 3 | Fig. 4 — Paciente | `valorTotalDebito` é **derivado** (`SUM(saldo_devedor)`), não armazenado. Justificar como decisão de normalização |
| 4 | Fig. 4 — Pagamento/Permuta | Permuta virou atributo de Pagamento (`is_permuta`), não herança. Pagamento agora também registra o recebimento de parcela (`parcela_id`), o que a Fig. 4 já sugere |
| 5 | Fig. 4 — classes novas | Acrescentar `MetaFinanceira` e `Consentimento`, os estados de agendamento `confirmado`/`realizado` e a taxa de juros configurável |
| 6 | Fig. 6 — implantação | Banco gerenciado em nuvem (Neon, sa-east-1) e pool de conexões na aplicação |
| 7 | Resultados | Incluir o teste de carga (tabela no `FALTA_TCC2.md`), com a ressalva de que servidor e cliente estavam na mesma máquina |
| 8 | Resultados | Citar o que foi além do especificado: contrato em PDF, parcelamento a partir de débito, quitação antecipada, auditoria com autoria, controles de LGPD e relatórios filtráveis |
| 9 | Trabalhos futuros | Envio automático de lembretes (e-mail/WhatsApp), desconto de quitação antecipada, registro de leitura do prontuário na auditoria e app mobile |

**Conferir também:** o `ANALISE_CONFORMIDADE_TCC.md` cita "CT-004" e requisitos não funcionais ("20 usuários concorrentes", "99,5%", "< 2 s") que **não aparecem no PDF do TCC 1**. Se estiverem na versão do Overleaf:

- "20 usuários concorrentes" e "< 2 s" já têm evidência no teste de carga.
- "99,5%" de disponibilidade não foi medido e depende da hospedagem. Não afirme esse número sem medição.

---

## 5. Preparação para a demonstração (opcional)

Não é obrigatório, mas deixa o painel apresentável:

- **Definir metas** para os últimos meses no `/dashboard`, logado como admin. Hoje não há nenhuma no principal, e o gráfico mostra a linha de meta vazia.
- **Registrar consentimentos** de alguns pacientes de demonstração, para a seção de LGPD não aparecer toda "Nunca registrado".
- **Deixar a rotina diária rodando** alguns dias antes da defesa (item 1.3), para o gráfico de inadimplência diária ter mais de um ponto.

---

## Ordem sugerida

1. **Commit** (1.1): leva minutos e protege o trabalho.
2. **Perguntar ao orientador sobre o CEP** (2.1): destrava o cronograma da validação.
3. **Agendar a rotina** (1.3): cada dia de atraso é um ponto a menos no gráfico.
4. **Rotacionar a senha** (3.1).
5. **Conferir as telas** (1.2) e **preparar a demonstração** (5).
6. **Comparativo** (2.2): dá para fazer sozinho, enquanto espera os participantes.
7. **Teste de usabilidade** (2.1).
8. **Texto** (4): por último, para já incorporar os resultados da validação.

## Fora do escopo, por decisão registrada

- Integração com o Google Calendar: descontinuada (`DESCONTINUACAO_GOOGLE_CALENDAR.md`)
- Desconto de quitação antecipada: o desenho está no `FALTA_TCC2.md`, achado 2
- Envio automático de mensagens ao paciente: trabalho futuro
