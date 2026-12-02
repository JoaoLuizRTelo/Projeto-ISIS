"""Relatórios filtráveis — `/api/relatorios`."""

from __future__ import annotations

import pytest

pytestmark = pytest.mark.integracao


@pytest.fixture
def hoje(consultar) -> str:
    return consultar(
        "SELECT to_char(timezone('America/Cuiaba', now()), 'YYYY-MM-DD') AS d"
    )["d"]


@pytest.fixture
def cenario(client, auth_admin, paciente, fabrica, forma_dinheiro, forma_permuta, consultar):
    """Débito com procedimento pago em dinheiro + acordo com parcela paga em permuta."""
    procedimento = fabrica.procedimento(valor_padrao="400.00")
    com_procedimento = consultar(
        """
        INSERT INTO debitos (paciente_id, descricao, valor_total, saldo_devedor,
                             data_vencimento, procedimento_id)
        VALUES (%s, 'Canal', 400, 400, CURRENT_DATE + 30, %s)
        RETURNING id
        """,
        (paciente["id"], procedimento["id"]),
    )
    client.post(
        f"/api/debitos/{com_procedimento['id']}/pagamento",
        json={"valor_pago": 150, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )
    debito_parcelado = fabrica.debito(paciente["id"], valor="300.00")
    acordo = client.post(
        "/api/parcelamentos",
        json={
            "paciente_id": paciente["id"],
            "debito_id": debito_parcelado["id"],
            "quantidade_parcelas": 3,
            "data_primeiro_vencimento": "2026-12-10",
        },
        headers=auth_admin,
    ).get_json()["parcelamento"]
    parcela = consultar(
        "SELECT id FROM parcelas WHERE parcelamento_id = %s AND numero_parcela = 1",
        (acordo["id"],),
    )
    client.post(
        f"/api/parcelamentos/parcela/{parcela['id']}/pagar",
        json={"valor_pago": 100, "forma_pagamento_id": forma_permuta},
        headers=auth_admin,
    )
    return {"procedimento": procedimento, "paciente": paciente}


def _recebimentos(client, headers, **filtros):
    return client.get("/api/relatorios/recebimentos", query_string=filtros, headers=headers)


def _do_paciente(corpo, paciente_id):
    return [l for l in corpo["linhas"] if l["paciente_id"] == paciente_id]


def test_recebimentos_do_periodo_trazem_debito_e_parcela(
    client, auth_admin, cenario, hoje
):
    resposta = _recebimentos(client, auth_admin, inicio=hoje, fim=hoje)

    assert resposta.status_code == 200
    linhas = _do_paciente(resposta.get_json(), cenario["paciente"]["id"])
    assert sorted((l["origem"], l["valor_pagamento"]) for l in linhas) == [
        ("debito", 150.0),
        ("parcela", 100.0),
    ]


def test_filtro_por_forma_de_pagamento(client, auth_admin, cenario, hoje, forma_permuta):
    corpo = _recebimentos(
        client, auth_admin, inicio=hoje, fim=hoje, forma_pagamento_id=forma_permuta
    ).get_json()

    linhas = _do_paciente(corpo, cenario["paciente"]["id"])
    assert [l["origem"] for l in linhas] == ["parcela"]
    assert all(l["is_permuta"] for l in corpo["linhas"])


def test_filtro_por_procedimento(client, auth_admin, cenario, hoje):
    corpo = _recebimentos(
        client,
        auth_admin,
        inicio=hoje,
        fim=hoje,
        procedimento_id=cenario["procedimento"]["id"],
    ).get_json()

    assert [(l["origem"], l["valor_pagamento"]) for l in corpo["linhas"]] == [
        ("debito", 150.0)
    ]
    assert corpo["resumo"]["total"] == 150.0


def test_filtro_por_origem(client, auth_admin, cenario, hoje):
    corpo = _recebimentos(client, auth_admin, inicio=hoje, fim=hoje, origem="parcela").get_json()
    assert {l["origem"] for l in corpo["linhas"]} == {"parcela"}


def test_resumo_soma_as_linhas(client, auth_admin, cenario, hoje):
    corpo = _recebimentos(client, auth_admin, inicio=hoje, fim=hoje).get_json()
    soma = round(sum(l["valor_pagamento"] for l in corpo["linhas"]), 2)
    assert corpo["resumo"]["total"] == soma
    assert round(sum(g["total"] for g in corpo["resumo"]["por_forma"]), 2) == soma


def test_relatorio_de_debitos_filtra_por_situacao(client, auth_admin, cenario, hoje):
    resposta = client.get(
        "/api/relatorios/debitos",
        query_string={"inicio": hoje, "fim": hoje, "status": "parcelado"},
        headers=auth_admin,
    )

    assert resposta.status_code == 200
    linhas = _do_paciente(resposta.get_json(), cenario["paciente"]["id"])
    assert [l["status"] for l in linhas] == ["parcelado"]


def test_relatorio_de_debitos_filtra_por_procedimento(client, auth_admin, cenario, hoje):
    corpo = client.get(
        "/api/relatorios/debitos",
        query_string={
            "inicio": hoje,
            "fim": hoje,
            "procedimento_id": cenario["procedimento"]["id"],
        },
        headers=auth_admin,
    ).get_json()

    assert len(corpo["linhas"]) == 1
    assert corpo["linhas"][0]["saldo_devedor"] == 250.0


@pytest.mark.parametrize(
    "filtros",
    [
        {},
        {"inicio": "2026-02-01", "fim": "2026-01-01"},
        {"inicio": "2020-01-01", "fim": "2026-01-01"},
        {"inicio": "2026-01-01", "fim": "2026-01-31", "origem": "outra"},
        {"inicio": "2026-01-01", "fim": "2026-01-31", "forma_pagamento_id": "x"},
    ],
)
def test_filtros_invalidos_sao_recusados(client, auth_admin, filtros):
    assert _recebimentos(client, auth_admin, **filtros).status_code == 400


def test_situacao_de_debito_invalida(client, auth_admin):
    resposta = client.get(
        "/api/relatorios/debitos",
        query_string={"inicio": "2026-01-01", "fim": "2026-01-31", "status": "x"},
        headers=auth_admin,
    )
    assert resposta.status_code == 400


def test_dentista_nao_ve_relatorio_financeiro(client, auth_dentista):
    resposta = _recebimentos(client, auth_dentista, inicio="2026-01-01", fim="2026-01-31")
    assert resposta.status_code == 403
