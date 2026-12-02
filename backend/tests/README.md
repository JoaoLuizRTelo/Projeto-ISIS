# Testes de integração — OdontoLedger

Exercitam a API de ponta a ponta: requisição HTTP pelo `test_client` do Flask,
passando pelas rotas, pelos serviços, pelo banco e pelas triggers. Não há mock
— o que o teste afirma é o que o sistema faz.

## Como rodar

```bash
cd backend
venv/Scripts/python -m pytest              # tudo
venv/Scripts/python -m pytest tests/test_debitos.py
venv/Scripts/python -m pytest -k pagamento
```

A suíte inteira leva alguns minutos: cada requisição abre uma conexão nova com
o Neon (`psycopg2.connect` por requisição, ver P3 dos requisitos não
funcionais), e a latência de rede domina o tempo.

## Banco

Roda contra **`DATABASE_URL_TEST`** do `backend/.env`, nunca contra
`DATABASE_URL`:

- sem a variável, a suíte é pulada por inteiro;
- se ela for igual à de produção, a suíte falha de propósito, antes de tocar
  em qualquer tabela.

O banco de teste precisa ter o schema e as formas de pagamento cadastradas.

## Isolamento

Não dá para envolver um teste em transação: cada serviço abre a própria
conexão e dá commit (`app/db.py`). Então a limpeza é explícita:

- a fixture `fabrica` cria usuários, pacientes, procedimentos e débitos e
  apaga tudo no teardown, mesmo quando o teste falha;
- as linhas-filhas (`debitos`, `agendamentos`, `pagamentos`, `parcelas`) somem
  por `ON DELETE CASCADE` do paciente ou do parcelamento;
- `notificacoes` e `log_atividades` são apagadas por marca d'água ao fim da
  sessão — os serviços escrevem nelas para usuários que já existiam no banco,
  então não há id de criação para rastrear.

Cada teste cria o próprio paciente e o próprio usuário, com e-mail e CPF
aleatórios, e por isso a ordem de execução não importa.

## O que está coberto

| Arquivo | Assunto |
|---|---|
| `test_auth.py` | login, token, perfis, troca de senha |
| `test_debitos.py` | cadastro de débito, catálogo de procedimentos, passo 6 da Fig. 3 (duplicidade) |
| `test_pagamentos.py` | recebimento parcial e total, permuta, formas de pagamento |
| `test_agendamentos.py` | criação, conflito de horário, confirmar/realizar/cancelar, filtros |
| `test_parcelamentos.py` | cálculo das parcelas, acordo a partir de débito, quitação, cancelamento |
| `test_contratos.py` | geração do contrato em PDF e restrição por perfil |

O teste de conteúdo do PDF usa `pypdf`; sem a biblioteca instalada, ele é
pulado e os demais continuam valendo.
