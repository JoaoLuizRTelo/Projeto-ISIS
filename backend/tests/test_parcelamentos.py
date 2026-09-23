"""Parcelamentos — `/api/parcelamentos`, incluindo o acordo a partir de débito."""

from __future__ import annotations

import pytest

pytestmark = pytest.mark.integracao


def _criar(client, headers, **campos):
    corpo = {
        "quantidade_parcelas": 3,
        "data_primeiro_vencimento": "2026-11-10",
        **campos,
    }
    return client.post("/api/parcelamentos", json=corpo, headers=headers)


# ── Criação ───────────────────────────────────────────────────────────────────


def test_criar_parcelamento_gera_as_parcelas(
    client, auth_admin, paciente, consultar_todos
):
    resposta = _criar(
        client, auth_admin, paciente_id=paciente["id"], valor_total=1200
    )

    assert resposta.status_code == 201
    parcelamento = resposta.get_json()["parcelamento"]
    assert parcelamento["status"] == "ativo"
    assert float(parcelamento["valor_parcela"]) == 400.00
    assert float(parcelamento["valor_total_com_juros"]) == 1200.00

    parcelas = consultar_todos(
        "SELECT * FROM parcelas WHERE parcelamento_id = %s ORDER BY numero_parcela",
        (parcelamento["id"],),
    )
    assert [p["numero_parcela"] for p in parcelas] == [1, 2, 3]
    assert [float(p["valor"]) for p in parcelas] == [400.00, 400.00, 400.00]
    assert all(p["status"] == "pendente" for p in parcelas)


def test_juros_incidem_sobre_o_valor_financiado(
    client, auth_admin, paciente, consultar_todos
):
    resposta = _criar(
        client,
        auth_admin,
        paciente_id=paciente["id"],
        valor_total=1000,
        quantidade_parcelas=2,
        taxa_juros=10,
    )

    assert resposta.status_code == 201
    parcelamento = resposta.get_json()["parcelamento"]
    assert float(parcelamento["valor_total_com_juros"]) == 1100.00
    assert float(parcelamento["valor_parcela"]) == 550.00


def test_ultima_parcela_absorve_o_arredondamento(
    client, auth_admin, paciente, consultar_todos
):
    resposta = _criar(
        client, auth_admin, paciente_id=paciente["id"], valor_total=100, quantidade_parcelas=3
    )

    assert resposta.status_code == 201
    parcelas = consultar_todos(
        "SELECT valor FROM parcelas WHERE parcelamento_id = %s ORDER BY numero_parcela",
        (resposta.get_json()["parcelamento"]["id"],),
    )
    valores = [float(p["valor"]) for p in parcelas]
    assert valores == [33.33, 33.33, 33.34]
    assert round(sum(valores), 2) == 100.00


def test_vencimentos_caem_no_mesmo_dia_de_cada_mes(
    client, auth_admin, paciente, consultar_todos
):
    """31/01 → 28/02 → 31/03: sempre a partir da data original (`somar_meses`)."""
    resposta = _criar(
        client,
        auth_admin,
        paciente_id=paciente["id"],
        valor_total=900,
        data_primeiro_vencimento="2026-01-31",
    )

    assert resposta.status_code == 201
    parcelas = consultar_todos(
        """
        SELECT data_vencimento FROM parcelas
        WHERE parcelamento_id = %s ORDER BY numero_parcela
        """,
        (resposta.get_json()["parcelamento"]["id"],),
    )
    assert [str(p["data_vencimento"]) for p in parcelas] == [
        "2026-01-31",
        "2026-02-28",
        "2026-03-31",
    ]


def test_entrada_abate_o_valor_financiado_e_vira_pagamento(
    client, auth_admin, paciente, forma_dinheiro, consultar
):
    resposta = _criar(
        client,
        auth_admin,
        paciente_id=paciente["id"],
        valor_total=1000,
        quantidade_parcelas=2,
        valor_entrada=200,
        forma_pagamento_id=forma_dinheiro,
    )

    assert resposta.status_code == 201
    parcelamento = resposta.get_json()["parcelamento"]
    assert float(parcelamento["valor_entrada"]) == 200.00
    assert float(parcelamento["valor_parcela"]) == 400.00

    pagamento = consultar(
        "SELECT * FROM pagamentos WHERE parcelamento_id = %s", (parcelamento["id"],)
    )
    assert float(pagamento["valor_pagamento"]) == 200.00
    # debito_id fica NULL: o trigger de saldo descontaria de uma dívida que já
    # migrou para as parcelas.
    assert pagamento["debito_id"] is None


def test_entrada_sem_forma_de_pagamento_e_recusada(client, auth_admin, paciente):
    resposta = _criar(
        client,
        auth_admin,
        paciente_id=paciente["id"],
        valor_total=1000,
        valor_entrada=200,
    )

    assert resposta.status_code == 400


def test_entrada_maior_que_o_total_e_recusada(
    client, auth_admin, paciente, forma_dinheiro
):
    resposta = _criar(
        client,
        auth_admin,
        paciente_id=paciente["id"],
        valor_total=500,
        valor_entrada=500,
        forma_pagamento_id=forma_dinheiro,
    )

    assert resposta.status_code == 400


def test_parcelamento_sem_campos_obrigatorios(client, auth_admin, paciente):
    resposta = client.post(
        "/api/parcelamentos",
        json={"paciente_id": paciente["id"]},
        headers=auth_admin,
    )

    assert resposta.status_code == 400


def test_parcelamento_sem_valor_total(client, auth_admin, paciente):
    resposta = _criar(client, auth_admin, paciente_id=paciente["id"])

    assert resposta.status_code == 400


def test_parcelamento_de_paciente_inexistente(client, auth_admin):
    resposta = _criar(client, auth_admin, paciente_id=99999999, valor_total=600)

    assert resposta.status_code == 404


def test_dentista_nao_pode_criar_parcelamento(client, auth_dentista, paciente):
    resposta = _criar(
        client, auth_dentista, paciente_id=paciente["id"], valor_total=600
    )

    assert resposta.status_code == 403


# ── Parcelamento a partir de um débito (CT-002) ───────────────────────────────


def test_parcelar_debito_zera_o_saldo_e_marca_como_parcelado(
    client, auth_admin, paciente, fabrica, consultar
):
    debito = fabrica.debito(paciente["id"], valor="900.00")

    resposta = _criar(
        client, auth_admin, paciente_id=paciente["id"], debito_id=debito["id"]
    )

    assert resposta.status_code == 201
    parcelamento = resposta.get_json()["parcelamento"]
    assert float(parcelamento["valor_total"]) == 900.00
    assert parcelamento["debito_id"] == debito["id"]

    atualizado = consultar("SELECT * FROM debitos WHERE id = %s", (debito["id"],))
    assert atualizado["status"] == "parcelado"
    assert float(atualizado["saldo_devedor"]) == 0


def test_valor_diferente_do_saldo_do_debito_e_recusado(
    client, auth_admin, paciente, fabrica
):
    debito = fabrica.debito(paciente["id"], valor="900.00")

    resposta = _criar(
        client,
        auth_admin,
        paciente_id=paciente["id"],
        debito_id=debito["id"],
        valor_total=500,
    )

    assert resposta.status_code == 400


def test_debito_ja_parcelado_nao_parcela_de_novo(
    client, auth_admin, paciente, fabrica
):
    debito = fabrica.debito(paciente["id"], valor="900.00")
    assert (
        _criar(
            client, auth_admin, paciente_id=paciente["id"], debito_id=debito["id"]
        ).status_code
        == 201
    )

    resposta = _criar(
        client, auth_admin, paciente_id=paciente["id"], debito_id=debito["id"]
    )

    assert resposta.status_code == 409


def test_debito_de_outro_paciente_nao_pode_ser_parcelado(
    client, auth_admin, fabrica
):
    dono = fabrica.paciente()
    outro = fabrica.paciente()
    debito = fabrica.debito(dono["id"])

    resposta = _criar(
        client, auth_admin, paciente_id=outro["id"], debito_id=debito["id"]
    )

    assert resposta.status_code == 400


def test_debito_quitado_nao_pode_ser_parcelado(client, auth_admin, paciente, fabrica):
    debito = fabrica.debito(paciente["id"], valor="100.00", status="pago")

    resposta = _criar(
        client, auth_admin, paciente_id=paciente["id"], debito_id=debito["id"]
    )

    assert resposta.status_code == 400


# ── Pagamento de parcelas ─────────────────────────────────────────────────────


@pytest.fixture
def parcelamento_de_debito(client, auth_admin, paciente, fabrica, consultar_todos):
    """Acordo de 900 em 3×300, originado de um débito."""
    debito = fabrica.debito(paciente["id"], valor="900.00")
    resposta = _criar(
        client, auth_admin, paciente_id=paciente["id"], debito_id=debito["id"]
    )
    assert resposta.status_code == 201
    parcelamento = resposta.get_json()["parcelamento"]
    parcelas = consultar_todos(
        "SELECT * FROM parcelas WHERE parcelamento_id = %s ORDER BY numero_parcela",
        (parcelamento["id"],),
    )
    return {"debito": debito, "parcelamento": parcelamento, "parcelas": parcelas}


def test_pagar_parcela_marca_como_paga(
    client, auth_admin, admin, parcelamento_de_debito, forma_dinheiro, consultar
):
    parcela = parcelamento_de_debito["parcelas"][0]

    resposta = client.post(
        f"/api/parcelamentos/parcela/{parcela['id']}/pagar",
        json={"valor_pago": 300, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    assert resposta.status_code == 200
    gravada = consultar("SELECT * FROM parcelas WHERE id = %s", (parcela["id"],))
    assert gravada["status"] == "pago"
    assert float(gravada["valor_pago"]) == 300.00
    assert gravada["data_pagamento"] is not None
    assert gravada["recebido_por"] == admin["id"]


def test_parcela_ja_paga_nao_recebe_de_novo(
    client, auth_admin, parcelamento_de_debito, forma_dinheiro
):
    parcela = parcelamento_de_debito["parcelas"][0]
    pagamento = {"valor_pago": 300, "forma_pagamento_id": forma_dinheiro}
    client.post(
        f"/api/parcelamentos/parcela/{parcela['id']}/pagar",
        json=pagamento,
        headers=auth_admin,
    )

    resposta = client.post(
        f"/api/parcelamentos/parcela/{parcela['id']}/pagar",
        json=pagamento,
        headers=auth_admin,
    )

    assert resposta.status_code == 400


def test_parcela_inexistente(client, auth_admin, forma_dinheiro):
    resposta = client.post(
        "/api/parcelamentos/parcela/99999999/pagar",
        json={"valor_pago": 10, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    assert resposta.status_code == 404


def test_pagar_todas_as_parcelas_quita_o_acordo_e_o_debito(
    client, auth_admin, parcelamento_de_debito, forma_dinheiro, consultar
):
    for parcela in parcelamento_de_debito["parcelas"]:
        resposta = client.post(
            f"/api/parcelamentos/parcela/{parcela['id']}/pagar",
            json={"valor_pago": 300, "forma_pagamento_id": forma_dinheiro},
            headers=auth_admin,
        )
        assert resposta.status_code == 200

    acordo = consultar(
        "SELECT status FROM parcelamentos WHERE id = %s",
        (parcelamento_de_debito["parcelamento"]["id"],),
    )
    assert acordo["status"] == "quitado"

    debito = consultar(
        "SELECT status FROM debitos WHERE id = %s",
        (parcelamento_de_debito["debito"]["id"],),
    )
    assert debito["status"] == "pago"


# ── Quitação antecipada e cancelamento ────────────────────────────────────────


def test_quitacao_antecipada_paga_todas_as_pendentes(
    client, auth_admin, parcelamento_de_debito, forma_dinheiro, consultar_todos, consultar
):
    parcelamento_id = parcelamento_de_debito["parcelamento"]["id"]

    resposta = client.post(
        f"/api/parcelamentos/{parcelamento_id}/quitar",
        json={"forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    assert resposta.status_code == 200
    parcelas = consultar_todos(
        "SELECT status FROM parcelas WHERE parcelamento_id = %s", (parcelamento_id,)
    )
    assert all(p["status"] == "pago" for p in parcelas)
    assert (
        consultar(
            "SELECT status FROM parcelamentos WHERE id = %s", (parcelamento_id,)
        )["status"]
        == "quitado"
    )
    assert (
        consultar(
            "SELECT status FROM debitos WHERE id = %s",
            (parcelamento_de_debito["debito"]["id"],),
        )["status"]
        == "pago"
    )


def test_parcelamento_quitado_nao_quita_de_novo(
    client, auth_admin, parcelamento_de_debito, forma_dinheiro
):
    parcelamento_id = parcelamento_de_debito["parcelamento"]["id"]
    client.post(
        f"/api/parcelamentos/{parcelamento_id}/quitar",
        json={"forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    resposta = client.post(
        f"/api/parcelamentos/{parcelamento_id}/quitar",
        json={"forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    assert resposta.status_code == 400


def test_cancelar_devolve_o_saldo_ao_debito(
    client, auth_admin, parcelamento_de_debito, consultar_todos, consultar
):
    parcelamento_id = parcelamento_de_debito["parcelamento"]["id"]

    resposta = client.post(
        f"/api/parcelamentos/{parcelamento_id}/cancelar", headers=auth_admin
    )

    assert resposta.status_code == 200
    parcelas = consultar_todos(
        "SELECT status FROM parcelas WHERE parcelamento_id = %s", (parcelamento_id,)
    )
    assert all(p["status"] == "cancelado" for p in parcelas)

    debito = consultar(
        "SELECT * FROM debitos WHERE id = %s",
        (parcelamento_de_debito["debito"]["id"],),
    )
    assert float(debito["saldo_devedor"]) == 900.00
    assert debito["status"] == "aberto"


def test_cancelar_desconta_o_que_ja_foi_pago_nas_parcelas(
    client, auth_admin, parcelamento_de_debito, forma_dinheiro, consultar
):
    parcelamento_id = parcelamento_de_debito["parcelamento"]["id"]
    primeira = parcelamento_de_debito["parcelas"][0]
    client.post(
        f"/api/parcelamentos/parcela/{primeira['id']}/pagar",
        json={"valor_pago": 300, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    resposta = client.post(
        f"/api/parcelamentos/{parcelamento_id}/cancelar", headers=auth_admin
    )

    assert resposta.status_code == 200
    debito = consultar(
        "SELECT * FROM debitos WHERE id = %s",
        (parcelamento_de_debito["debito"]["id"],),
    )
    assert float(debito["saldo_devedor"]) == 600.00
    assert debito["status"] == "parcialmente_pago"


def test_parcelamento_quitado_nao_pode_ser_cancelado(
    client, auth_admin, parcelamento_de_debito, forma_dinheiro
):
    parcelamento_id = parcelamento_de_debito["parcelamento"]["id"]
    client.post(
        f"/api/parcelamentos/{parcelamento_id}/quitar",
        json={"forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    resposta = client.post(
        f"/api/parcelamentos/{parcelamento_id}/cancelar", headers=auth_admin
    )

    assert resposta.status_code == 400


# ── Consulta ──────────────────────────────────────────────────────────────────


def test_buscar_parcelamento_traz_as_parcelas(
    client, auth_admin, parcelamento_de_debito
):
    parcelamento_id = parcelamento_de_debito["parcelamento"]["id"]

    resposta = client.get(f"/api/parcelamentos/{parcelamento_id}", headers=auth_admin)

    assert resposta.status_code == 200
    corpo = resposta.get_json()
    assert corpo["parcelamento"]["id"] == parcelamento_id
    assert len(corpo["parcelamento"]["parcelas"]) == 3


def test_buscar_parcelamento_inexistente(client, auth_admin):
    resposta = client.get("/api/parcelamentos/99999999", headers=auth_admin)

    assert resposta.status_code == 404


def test_listar_parcelamentos_por_paciente(
    client, auth_admin, paciente, parcelamento_de_debito
):
    resposta = client.get(
        f"/api/parcelamentos?paciente_id={paciente['id']}", headers=auth_admin
    )

    assert resposta.status_code == 200
    parcelamentos = resposta.get_json()["parcelamentos"]
    assert [p["id"] for p in parcelamentos] == [
        parcelamento_de_debito["parcelamento"]["id"]
    ]
