"""Criação de débitos — `POST /api/debitos`, incluindo o passo 6 da Fig. 3."""

from __future__ import annotations

import pytest

pytestmark = pytest.mark.integracao


def _novo_debito(**campos):
    return {"descricao": "Restauração", "valor_total": 400, **campos}


def test_criar_debito_grava_saldo_igual_ao_valor(
    client, auth_admin, paciente, consultar
):
    resposta = client.post(
        "/api/debitos",
        json=_novo_debito(paciente_id=paciente["id"], data_vencimento="2026-12-10"),
        headers=auth_admin,
    )

    assert resposta.status_code == 201
    corpo = resposta.get_json()
    assert corpo["incrementado"] is False
    assert corpo["valor_total_debito"] == 400

    gravado = consultar(
        "SELECT * FROM debitos WHERE id = %s", (corpo["debito"]["id"],)
    )
    assert gravado["paciente_id"] == paciente["id"]
    assert float(gravado["valor_total"]) == 400
    assert float(gravado["saldo_devedor"]) == 400
    assert gravado["status"] == "aberto"
    assert gravado["descricao"] == "Restauração"


def test_criar_debito_pelo_catalogo_usa_nome_e_valor_do_procedimento(
    client, auth_admin, paciente, fabrica, consultar
):
    procedimento = fabrica.procedimento(valor_padrao="320.00")

    resposta = client.post(
        "/api/debitos",
        json={
            "paciente_id": paciente["id"],
            "procedimento_id": procedimento["id"],
            "data_vencimento": "2026-12-10",
        },
        headers=auth_admin,
    )

    assert resposta.status_code == 201
    gravado = consultar(
        "SELECT * FROM debitos WHERE id = %s", (resposta.get_json()["debito"]["id"],)
    )
    assert gravado["descricao"] == procedimento["nome"]
    assert float(gravado["valor_total"]) == 320.00
    assert gravado["procedimento_id"] == procedimento["id"]


def test_procedimento_inativo_e_recusado(client, auth_admin, paciente, fabrica):
    procedimento = fabrica.procedimento(ativo=False)

    resposta = client.post(
        "/api/debitos",
        json={
            "paciente_id": paciente["id"],
            "procedimento_id": procedimento["id"],
            "data_vencimento": "2026-12-10",
        },
        headers=auth_admin,
    )

    assert resposta.status_code == 400


def test_criar_debito_sem_campos_obrigatorios(client, auth_admin, paciente):
    resposta = client.post(
        "/api/debitos", json={"paciente_id": paciente["id"]}, headers=auth_admin
    )

    assert resposta.status_code == 400


def test_criar_debito_sem_descricao_nem_procedimento(client, auth_admin, paciente):
    resposta = client.post(
        "/api/debitos",
        json={
            "paciente_id": paciente["id"],
            "valor_total": 100,
            "data_vencimento": "2026-12-10",
        },
        headers=auth_admin,
    )

    assert resposta.status_code == 400


@pytest.mark.parametrize("valor", [0, -50])
def test_criar_debito_com_valor_nao_positivo(client, auth_admin, paciente, valor):
    resposta = client.post(
        "/api/debitos",
        json=_novo_debito(
            paciente_id=paciente["id"],
            valor_total=valor,
            data_vencimento="2026-12-10",
        ),
        headers=auth_admin,
    )

    assert resposta.status_code == 400


def test_dentista_nao_pode_criar_debito(client, auth_dentista, paciente):
    resposta = client.post(
        "/api/debitos",
        json=_novo_debito(paciente_id=paciente["id"], data_vencimento="2026-12-10"),
        headers=auth_dentista,
    )

    assert resposta.status_code == 403


# ── Passo 6 da Fig. 3: débito duplicado ───────────────────────────────────────


def test_debito_pendente_bloqueia_o_cadastro_com_409(
    client, auth_admin, paciente, fabrica, consultar_todos
):
    existente = fabrica.debito(paciente["id"], valor="500.00")

    resposta = client.post(
        "/api/debitos",
        json=_novo_debito(paciente_id=paciente["id"], data_vencimento="2026-12-10"),
        headers=auth_admin,
    )

    assert resposta.status_code == 409
    corpo = resposta.get_json()
    assert corpo["codigo"] == "debito_pendente_existente"
    detalhes = corpo["detalhes"]
    assert detalhes["valor_total_debito"] == 500.0
    assert [d["id"] for d in detalhes["debitos_pendentes"]] == [existente["id"]]

    # Nada foi gravado enquanto o usuário não decide.
    assert (
        len(consultar_todos("SELECT id FROM debitos WHERE paciente_id = %s", (paciente["id"],)))
        == 1
    )


def test_somar_ao_debito_existente_aumenta_em_vez_de_criar(
    client, auth_admin, paciente, fabrica, consultar, consultar_todos
):
    existente = fabrica.debito(paciente["id"], valor="500.00")

    resposta = client.post(
        "/api/debitos",
        json=_novo_debito(
            paciente_id=paciente["id"],
            valor_total=150.50,
            descricao="Canal",
            data_vencimento="2026-12-10",
            somar_ao_debito_id=existente["id"],
        ),
        headers=auth_admin,
    )

    assert resposta.status_code == 201
    corpo = resposta.get_json()
    assert corpo["incrementado"] is True
    assert corpo["debito"]["id"] == existente["id"]
    assert corpo["valor_total_debito"] == 650.50

    atualizado = consultar("SELECT * FROM debitos WHERE id = %s", (existente["id"],))
    assert float(atualizado["valor_total"]) == 650.50
    assert float(atualizado["saldo_devedor"]) == 650.50
    assert atualizado["descricao"] == "Débito de teste + Canal"

    debitos = consultar_todos(
        "SELECT id FROM debitos WHERE paciente_id = %s", (paciente["id"],)
    )
    assert len(debitos) == 1, "o incremento não pode criar um segundo débito"


def test_forcar_novo_registra_debito_separado(
    client, auth_admin, paciente, fabrica, consultar_todos
):
    fabrica.debito(paciente["id"], valor="500.00")

    resposta = client.post(
        "/api/debitos",
        json=_novo_debito(
            paciente_id=paciente["id"],
            valor_total=200,
            data_vencimento="2026-12-10",
            forcar_novo=True,
        ),
        headers=auth_admin,
    )

    assert resposta.status_code == 201
    assert resposta.get_json()["incrementado"] is False
    assert resposta.get_json()["valor_total_debito"] == 700.0

    debitos = consultar_todos(
        "SELECT id FROM debitos WHERE paciente_id = %s", (paciente["id"],)
    )
    assert len(debitos) == 2


def test_nao_soma_a_debito_de_outro_paciente(client, auth_admin, fabrica):
    dono = fabrica.paciente()
    outro = fabrica.paciente()
    debito_do_dono = fabrica.debito(dono["id"])

    resposta = client.post(
        "/api/debitos",
        json=_novo_debito(
            paciente_id=outro["id"],
            data_vencimento="2026-12-10",
            somar_ao_debito_id=debito_do_dono["id"],
        ),
        headers=auth_admin,
    )

    assert resposta.status_code == 400


def test_debito_parcelado_nao_conta_como_pendencia(
    client, auth_admin, paciente, fabrica
):
    """Parcelado: a cobrança virou parcelas, somar ali contaria duas vezes."""
    fabrica.debito(paciente["id"], valor="500.00", status="parcelado")

    resposta = client.post(
        "/api/debitos",
        json=_novo_debito(paciente_id=paciente["id"], data_vencimento="2026-12-10"),
        headers=auth_admin,
    )

    assert resposta.status_code == 201


def test_listagem_por_paciente_traz_o_total_derivado(
    client, auth_admin, paciente, fabrica
):
    fabrica.debito(paciente["id"], valor="300.00")
    fabrica.debito(paciente["id"], valor="120.00", status="vencido")
    fabrica.debito(paciente["id"], valor="999.00", status="pago")

    resposta = client.get(
        f"/api/debitos/paciente/{paciente['id']}", headers=auth_admin
    )

    assert resposta.status_code == 200
    assert resposta.get_json()["valor_total_debito"] == 420.0


def test_rota_de_total_do_paciente(client, auth_admin, paciente, fabrica):
    fabrica.debito(paciente["id"], valor="80.00")

    resposta = client.get(
        f"/api/debitos/paciente/{paciente['id']}/total", headers=auth_admin
    )

    assert resposta.status_code == 200
    assert resposta.get_json() == {
        "paciente_id": paciente["id"],
        "valor_total_debito": 80.0,
    }
