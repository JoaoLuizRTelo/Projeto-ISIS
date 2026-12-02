"""Recebimento de pagamentos — `POST /api/debitos/<id>/pagamento`.

O saldo e o status do débito são mantidos pela trigger
`trigger_atualizar_saldo_debito`; os testes conferem o resultado no banco,
não só o que a API devolve.
"""

from __future__ import annotations

import pytest

pytestmark = pytest.mark.integracao


def test_pagamento_parcial_reduz_o_saldo(
    client, auth_admin, paciente, fabrica, forma_dinheiro, consultar
):
    debito = fabrica.debito(paciente["id"], valor="500.00")

    resposta = client.post(
        f"/api/debitos/{debito['id']}/pagamento",
        json={"valor_pago": 200, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    assert resposta.status_code == 200
    atualizado = consultar("SELECT * FROM debitos WHERE id = %s", (debito["id"],))
    assert float(atualizado["saldo_devedor"]) == 300.00
    assert atualizado["status"] == "parcialmente_pago"


def test_pagamento_total_quita_o_debito(
    client, auth_admin, paciente, fabrica, forma_dinheiro, consultar
):
    debito = fabrica.debito(paciente["id"], valor="500.00")

    resposta = client.post(
        f"/api/debitos/{debito['id']}/pagamento",
        json={"valor_pago": 500, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    assert resposta.status_code == 200
    atualizado = consultar("SELECT * FROM debitos WHERE id = %s", (debito["id"],))
    assert float(atualizado["saldo_devedor"]) == 0
    assert atualizado["status"] == "pago"


def test_pagamento_e_registrado_com_a_forma_escolhida(
    client, auth_admin, admin, paciente, fabrica, forma_dinheiro, consultar
):
    debito = fabrica.debito(paciente["id"], valor="500.00")

    client.post(
        f"/api/debitos/{debito['id']}/pagamento",
        json={"valor_pago": 120, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    pagamento = consultar(
        "SELECT * FROM pagamentos WHERE debito_id = %s", (debito["id"],)
    )
    assert float(pagamento["valor_pagamento"]) == 120
    assert pagamento["forma_pagamento_id"] == forma_dinheiro
    assert pagamento["tipo_pagamento"] == "dinheiro"
    assert pagamento["recebido_por"] == admin["id"]
    assert pagamento["is_permuta"] is False


def test_dois_pagamentos_parciais_somam_ate_quitar(
    client, auth_admin, paciente, fabrica, forma_dinheiro, consultar
):
    debito = fabrica.debito(paciente["id"], valor="300.00")

    for valor in (100, 200):
        resposta = client.post(
            f"/api/debitos/{debito['id']}/pagamento",
            json={"valor_pago": valor, "forma_pagamento_id": forma_dinheiro},
            headers=auth_admin,
        )
        assert resposta.status_code == 200

    atualizado = consultar("SELECT * FROM debitos WHERE id = %s", (debito["id"],))
    assert float(atualizado["saldo_devedor"]) == 0
    assert atualizado["status"] == "pago"


def test_pagamento_maior_que_o_saldo_e_recusado(
    client, auth_admin, paciente, fabrica, forma_dinheiro, consultar
):
    debito = fabrica.debito(paciente["id"], valor="500.00")

    resposta = client.post(
        f"/api/debitos/{debito['id']}/pagamento",
        json={"valor_pago": 500.01, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    assert resposta.status_code == 400
    intacto = consultar("SELECT * FROM debitos WHERE id = %s", (debito["id"],))
    assert float(intacto["saldo_devedor"]) == 500.00


def test_pagamento_sem_forma_de_pagamento_e_recusado(
    client, auth_admin, paciente, fabrica
):
    debito = fabrica.debito(paciente["id"])

    resposta = client.post(
        f"/api/debitos/{debito['id']}/pagamento",
        json={"valor_pago": 50},
        headers=auth_admin,
    )

    assert resposta.status_code == 400


def test_pagamento_com_forma_inexistente_e_recusado(
    client, auth_admin, paciente, fabrica
):
    debito = fabrica.debito(paciente["id"])

    resposta = client.post(
        f"/api/debitos/{debito['id']}/pagamento",
        json={"valor_pago": 50, "forma_pagamento_id": 99999},
        headers=auth_admin,
    )

    assert resposta.status_code == 400


def test_pagamento_sem_valor_e_recusado(client, auth_admin, paciente, fabrica):
    debito = fabrica.debito(paciente["id"])

    resposta = client.post(
        f"/api/debitos/{debito['id']}/pagamento", json={}, headers=auth_admin
    )

    assert resposta.status_code == 400


def test_pagamento_em_debito_inexistente(client, auth_admin, forma_dinheiro):
    resposta = client.post(
        "/api/debitos/99999999/pagamento",
        json={"valor_pago": 10, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    assert resposta.status_code == 404


def test_debito_ja_quitado_nao_recebe_pagamento(
    client, auth_admin, paciente, fabrica, forma_dinheiro
):
    debito = fabrica.debito(paciente["id"], valor="100.00", status="pago")

    resposta = client.post(
        f"/api/debitos/{debito['id']}/pagamento",
        json={"valor_pago": 10, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    assert resposta.status_code == 400


def test_debito_parcelado_nao_recebe_pagamento_direto(
    client, auth_admin, paciente, fabrica, forma_dinheiro
):
    """Parcelado: o recebimento acontece nas parcelas, não no débito."""
    debito = fabrica.debito(paciente["id"], valor="100.00", status="parcelado")

    resposta = client.post(
        f"/api/debitos/{debito['id']}/pagamento",
        json={"valor_pago": 10, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    assert resposta.status_code == 400


# ── Permuta (controle financeiro do objetivo 1.2.2) ───────────────────────────


def test_permuta_exige_descricao(
    client, auth_admin, paciente, fabrica, forma_permuta
):
    debito = fabrica.debito(paciente["id"])

    resposta = client.post(
        f"/api/debitos/{debito['id']}/pagamento",
        json={
            "valor_pago": 100,
            "forma_pagamento_id": forma_permuta,
            "is_permuta": True,
        },
        headers=auth_admin,
    )

    assert resposta.status_code == 400


def test_permuta_e_registrada_como_permuta(
    client, auth_admin, paciente, fabrica, forma_permuta, consultar
):
    debito = fabrica.debito(paciente["id"], valor="400.00")

    resposta = client.post(
        f"/api/debitos/{debito['id']}/pagamento",
        json={
            "valor_pago": 400,
            "forma_pagamento_id": forma_permuta,
            "is_permuta": True,
            "descricao_permuta": "Troca por serviço de marcenaria",
        },
        headers=auth_admin,
    )

    assert resposta.status_code == 200
    pagamento = consultar(
        "SELECT * FROM pagamentos WHERE debito_id = %s", (debito["id"],)
    )
    assert pagamento["is_permuta"] is True
    assert pagamento["tipo_pagamento"] == "permuta"
    assert pagamento["descricao_permuta"] == "Troca por serviço de marcenaria"

    quitado = consultar("SELECT status FROM debitos WHERE id = %s", (debito["id"],))
    assert quitado["status"] == "pago"


def test_dentista_nao_pode_receber_pagamento(
    client, auth_dentista, paciente, fabrica, forma_dinheiro
):
    debito = fabrica.debito(paciente["id"])

    resposta = client.post(
        f"/api/debitos/{debito['id']}/pagamento",
        json={"valor_pago": 10, "forma_pagamento_id": forma_dinheiro},
        headers=auth_dentista,
    )

    assert resposta.status_code == 403
