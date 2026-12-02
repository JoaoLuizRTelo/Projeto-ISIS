# Roteiro do teste de usabilidade — OdontoLedger

Objetivo secundário 1.2.3 do TCC: *"Validar a efetividade do sistema proposto por meio de testes com usuários"*. A seção 3.2 (Validação) prevê testes funcionais, já cobertos pela suíte `backend/tests/`, e **testes de usabilidade para avaliar a experiência do usuário**. Este documento é o roteiro para esses testes.

> **Antes de agendar:** confirme com o orientador se a pesquisa precisa passar pelo Comitê de Ética (Plataforma Brasil). Pesquisa com pessoas costuma exigir CEP. A Res. CNS 510/2016 dispensa alguns casos, mas quem decide o enquadramento é a instituição. Com ou sem CEP, use o termo de consentimento do Anexo A.

---

## 1. Participantes

| Perfil | Quantidade | Por quê |
|---|---|---|
| Secretária/recepcionista de clínica odontológica | 3 a 5 | Usa o financeiro e a agenda todo dia. É o ator principal da Fig. 1 |
| Dentista (dono ou associado) | 2 a 3 | Usa agenda, prontuário e painel de metas |

Cinco participantes por perfil acham a maior parte dos problemas de usabilidade (Nielsen, 2000). Com três, o teste ainda vale, mas registre isso como limitação no texto.

**Critério de inclusão:** trabalha ou trabalhou em clínica odontológica nos últimos 2 anos. **Exclusão:** já usou o OdontoLedger.

## 2. Preparação do ambiente

1. Backend ligado ao **banco de teste** (`DATABASE_URL` apontando para o branch de teste do Neon). Nunca use o banco principal.
2. Massa de dados: pelo menos 10 pacientes, 2 dentistas, débitos em aberto e vencidos, 1 parcelamento ativo com parcela vencida. O banco de teste já tem isso.
3. Um usuário por perfil (`secretaria`, `dentista`) com senha simples, criado pela tela de Usuários.
4. Rode `scripts/rotina_diaria.py` no dia do teste, para as notificações estarem atualizadas.
5. Tela: notebook com o navegador em 100% de zoom. Um dos participantes também testa no celular (menu mobile).
6. Gravação de tela (OBS ou gravador do Windows), **só com autorização** (Anexo A).

## 3. Condução (≈ 40 min por participante)

1. **Boas-vindas (3 min).** Leia o termo e colha a assinatura. Explique que o teste é do sistema, não da pessoa.
2. **Pensar em voz alta.** Peça que o participante narre o que procura e o que espera acontecer.
3. **Tarefas (25 min).** Entregue uma por vez, impressa. Não ajude. Se a pessoa travar por 3 minutos, registre *falha* e passe à próxima.
4. **Após cada tarefa:** aplique a SEQ (seção 5.1).
5. **Ao final:** aplique o SUS (seção 5.2) e a entrevista curta (seção 5.3).

## 4. Tarefas

As tarefas cobrem os objetivos específicos (1.2.2) e secundários (1.2.3) do TCC. O cenário vem entre aspas; o texto em itálico é só para o avaliador.

| # | Perfil | Cenário entregue ao participante | Critério de sucesso | Objetivo do TCC |
|---|---|---|---|---|
| T1 | Secretária | "A paciente **Fernanda** fez uma restauração de R$ 250,00. Registre esse débito." *(Ela já tem débito em aberto: o sistema pergunta se deve somar.)* | Débito registrado, decidindo conscientemente entre somar e criar novo | 1.2.2 — controle financeiro; Fig. 3, passo 6 |
| T2 | Secretária | "Ela quer parcelar o que deve em 4 vezes, com entrada de R$ 100,00 no PIX. Faça o acordo e imprima o contrato." | Parcelamento criado **e** PDF do contrato aberto | 1.2.2 — gerador de contratos |
| T3 | Secretária | "O paciente **Neymar** vai pagar uma parcela com serviço de pintura no consultório. Registre." | Parcela paga com a forma *Permuta* | 1.2.2 — permutas |
| T4 | Secretária | "Veja quem está devendo há mais tempo e prepare uma mensagem de cobrança para essa pessoa." | Lembrete gerado **e** envio registrado | Fig. 1 — gerar lembretes de cobrança |
| T5 | Secretária | "Marque uma avaliação para amanhã às 14h com o Dr. …" | Agendamento criado no horário certo | Gestão de agendamentos |
| T6 | Secretária | "O sistema está avisando de algo importante? Descubra o que é." | Abriu as notificações e leu a mais urgente | 1.2.2 — notificações |
| T7 | Dentista | "A clínica vai bater a meta de receita deste mês? Quanto falta?" *(Defina antes uma meta para o mês.)* | Resposta correta lida no painel | 1.2.3 — painel e metas |
| T8 | Dentista | "Quanto a clínica recebeu em permutas no mês passado?" | Valor correto, pelo relatório de recebimentos | Relatórios filtráveis |
| T9 | Dentista | "Um paciente pediu uma cópia de todos os dados que a clínica tem dele. Atenda o pedido." | Arquivo de exportação baixado | LGPD, art. 18 |

## 5. Instrumentos

### 5.1 SEQ — Single Ease Question (após cada tarefa)

> "No geral, esta tarefa foi: **1** (muito difícil) … **7** (muito fácil)."

Média abaixo de 5,5 aponta tarefa problemática (Sauro, 2012).

### 5.2 SUS — System Usability Scale (ao final)

Escala de 1 (discordo totalmente) a 5 (concordo totalmente):

1. Eu acho que gostaria de usar este sistema com frequência.
2. Eu achei o sistema desnecessariamente complexo.
3. Eu achei o sistema fácil de usar.
4. Eu acho que precisaria do apoio de um suporte técnico para conseguir usar este sistema.
5. Eu achei que as várias funções do sistema estão bem integradas.
6. Eu achei que o sistema apresenta muita inconsistência.
7. Eu imagino que as pessoas aprenderão a usar este sistema rapidamente.
8. Eu achei o sistema muito complicado de usar.
9. Eu me senti muito confiante usando o sistema.
10. Eu precisei aprender várias coisas antes de conseguir usar o sistema.

**Cálculo:** itens ímpares valem (resposta − 1); itens pares, (5 − resposta). Some e multiplique por 2,5 para ter uma nota de 0 a 100. **68 é a média de referência**; acima de 80 é considerado bom (Brooke, 1996; Bangor et al., 2009).

### 5.3 Entrevista final (5 min)

1. O que foi mais fácil? E o mais difícil?
2. Algo que você faz hoje na clínica e que o sistema não permite?
3. Comparando com o sistema (ou a planilha/caderno) que você usa hoje: o que é melhor e o que é pior?
4. Você trocaria? Por quê?

## 6. Planilha de coleta

Uma linha por participante e tarefa:

| Participante | Perfil | Tarefa | Sucesso (S/P/F) | Tempo (s) | Nº de erros | SEQ (1–7) | Observações / falas |
|---|---|---|---|---|---|---|---|
| P1 | Secretária | T1 | | | | | |

S = sucesso sem ajuda · P = sucesso parcial (desvio ou mais de 1 erro) · F = falha/desistência.

Uma linha por participante para o SUS: `P1 · respostas 1–10 · nota`.

## 7. Análise e o que levar para o texto

- **Taxa de sucesso por tarefa**, com o intervalo de confiança (Wilson ou Adjusted Wald, que funcionam bem com amostras pequenas)
- **Tempo mediano por tarefa.** Com amostra pequena, use a mediana, não a média
- **SEQ médio por tarefa** e **SUS médio**, com o desvio-padrão
- **Lista de problemas**, cada um com a gravidade (0–4, Nielsen), quantos participantes o encontraram e a correção feita ou proposta
- Se corrigir algo entre participantes, registre a versão testada por cada um

## Anexo A — Termo de consentimento (modelo)

> Eu, ______________________, aceito participar voluntariamente do teste de usabilidade do sistema OdontoLedger, parte do Trabalho de Conclusão de Curso de João Luiz R. Telo. Fui informado(a) de que:
> - o objetivo é avaliar o sistema, não o meu desempenho;
> - a sessão dura cerca de 40 minutos, e posso interrompê-la a qualquer momento, sem prejuízo;
> - os dados usados no teste são fictícios; nenhum dado real de paciente será exibido;
> - [ ] autorizo  [ ] não autorizo a gravação da tela e do áudio, usada apenas para análise e apagada ao fim do trabalho;
> - meus dados serão tratados de forma anônima (P1, P2, …) no texto do TCC, conforme a LGPD.
>
> Local e data: ____________  Assinatura: ____________
