"""Agenda — `/api/agendamentos` e as transições de status."""

from __future__ import annotations

import pytest

pytestmark = pytest.mark.integracao

DATA = "2026-11-17"
HORA = "09:30"


def _agendar(client, headers, paciente_id, dentista_id, hora=HORA, data=DATA):
    return client.post(
        "/api/agendamentos",
        json={
            "paciente_id": paciente_id,
            "dentista_id": dentista_id,
            "data_agendamento": data,
            "hora_agendamento": hora,
            "tipo_consulta": "Avaliação",
        },
        headers=headers,
    )


def test_criar_agendamento(
    client, auth_admin, paciente, dentista, consultar
):
    resposta = _agendar(client, auth_admin, paciente["id"], dentista["id"])

    assert resposta.status_code == 201
    corpo = resposta.get_json()
    gravado = consultar(
        "SELECT * FROM agendamentos WHERE id = %s", (corpo["agendamento"]["id"],)
    )
    assert gravado["paciente_id"] == paciente["id"]
    assert gravado["dentista_id"] == dentista["id"]
    assert str(gravado["data_agendamento"]) == DATA
    assert str(gravado["hora_agendamento"])[:5] == HORA
    assert gravado["status"] == "pendente"
    assert gravado["tipo_consulta"] == "Avaliação"


def test_agendamento_notifica_o_dentista(
    client, auth_admin, paciente, dentista, consultar
):
    _agendar(client, auth_admin, paciente["id"], dentista["id"])

    notificacao = consultar(
        "SELECT * FROM notificacoes WHERE usuario_id = %s ORDER BY id DESC",
        (dentista["id"],),
    )
    assert notificacao is not None
    assert paciente["nome"] in notificacao["titulo"]


def test_criar_agendamento_sem_campos_obrigatorios(client, auth_admin, paciente):
    resposta = client.post(
        "/api/agendamentos",
        json={"paciente_id": paciente["id"], "data_agendamento": DATA},
        headers=auth_admin,
    )

    assert resposta.status_code == 400


def test_mesmo_horario_do_mesmo_dentista_e_recusado(
    client, auth_admin, paciente, dentista, fabrica
):
    outro_paciente = fabrica.paciente()
    assert _agendar(client, auth_admin, paciente["id"], dentista["id"]).status_code == 201

    resposta = _agendar(client, auth_admin, outro_paciente["id"], dentista["id"])

    assert resposta.status_code == 409


def test_mesmo_horario_com_dentistas_diferentes_e_permitido(
    client, auth_admin, paciente, dentista, fabrica
):
    outro_dentista = fabrica.usuario("dentista")
    assert _agendar(client, auth_admin, paciente["id"], dentista["id"]).status_code == 201

    resposta = _agendar(client, auth_admin, paciente["id"], outro_dentista["id"])

    assert resposta.status_code == 201


def test_confirmar_agendamento(
    client, auth_admin, paciente, dentista, consultar
):
    criado = _agendar(client, auth_admin, paciente["id"], dentista["id"]).get_json()
    agendamento_id = criado["agendamento"]["id"]

    resposta = client.post(
        f"/api/agendamentos/{agendamento_id}/confirmar", headers=auth_admin
    )

    assert resposta.status_code == 200
    gravado = consultar(
        "SELECT * FROM agendamentos WHERE id = %s", (agendamento_id,)
    )
    assert gravado["status"] == "confirmado"
    # Achado 3: as colunas da Fig. 4 passaram a ser gravadas na confirmação.
    assert gravado["confirmado"] is True
    assert gravado["data_confirmacao"] is not None


def test_realizar_agendamento(client, auth_admin, paciente, dentista, consultar):
    criado = _agendar(client, auth_admin, paciente["id"], dentista["id"]).get_json()
    agendamento_id = criado["agendamento"]["id"]

    resposta = client.post(
        f"/api/agendamentos/{agendamento_id}/realizar", headers=auth_admin
    )

    assert resposta.status_code == 200
    gravado = consultar(
        "SELECT status FROM agendamentos WHERE id = %s", (agendamento_id,)
    )
    assert gravado["status"] == "realizado"


def test_cancelar_agendamento_guarda_o_motivo(
    client, auth_admin, paciente, dentista, consultar
):
    criado = _agendar(client, auth_admin, paciente["id"], dentista["id"]).get_json()
    agendamento_id = criado["agendamento"]["id"]

    resposta = client.post(
        f"/api/agendamentos/{agendamento_id}/cancelar",
        json={"motivo_cancelamento": "Paciente pediu para remarcar"},
        headers=auth_admin,
    )

    assert resposta.status_code == 200
    gravado = consultar(
        "SELECT * FROM agendamentos WHERE id = %s", (agendamento_id,)
    )
    assert gravado["status"] == "cancelado"
    assert gravado["motivo_cancelamento"] == "Paciente pediu para remarcar"


def test_atualizar_agendamento(
    client, auth_admin, paciente, dentista, consultar
):
    criado = _agendar(client, auth_admin, paciente["id"], dentista["id"]).get_json()
    agendamento_id = criado["agendamento"]["id"]

    resposta = client.put(
        f"/api/agendamentos/{agendamento_id}",
        json={"hora_agendamento": "14:00", "tipo_consulta": "Retorno"},
        headers=auth_admin,
    )

    assert resposta.status_code == 200
    gravado = consultar(
        "SELECT * FROM agendamentos WHERE id = %s", (agendamento_id,)
    )
    assert str(gravado["hora_agendamento"])[:5] == "14:00"
    assert gravado["tipo_consulta"] == "Retorno"


def test_listar_agendamentos_por_data(
    client, auth_admin, paciente, dentista
):
    criado = _agendar(client, auth_admin, paciente["id"], dentista["id"]).get_json()
    agendamento_id = criado["agendamento"]["id"]

    resposta = client.get(f"/api/agendamentos?data={DATA}", headers=auth_admin)

    assert resposta.status_code == 200
    agendamentos = resposta.get_json()["agendamentos"]
    encontrado = next(a for a in agendamentos if a["id"] == agendamento_id)
    assert encontrado["paciente_nome"] == paciente["nome"]
    assert encontrado["dentista_nome"] == dentista["nome"]


def test_listar_agendamentos_por_dentista(
    client, auth_admin, paciente, dentista
):
    _agendar(client, auth_admin, paciente["id"], dentista["id"])

    resposta = client.get(
        f"/api/agendamentos?dentista_id={dentista['id']}", headers=auth_admin
    )

    assert resposta.status_code == 200
    agendamentos = resposta.get_json()["agendamentos"]
    assert agendamentos
    assert all(a["dentista_id"] == dentista["id"] for a in agendamentos)


def test_perfil_paciente_nao_pode_agendar(
    client, autenticar, fabrica, paciente, dentista
):
    usuario_paciente = fabrica.usuario("paciente")

    resposta = _agendar(
        client, autenticar(usuario_paciente), paciente["id"], dentista["id"]
    )

    assert resposta.status_code == 403


# ── Horário de consulta cancelada (achado 1) ─────────────────────────────────


def test_horario_de_consulta_cancelada_pode_ser_reaproveitado(
    client, auth_admin, paciente, fabrica, dentista
):
    outro = fabrica.paciente()
    cancelada = _agendar(client, auth_admin, paciente["id"], dentista["id"]).get_json()
    client.post(
        f"/api/agendamentos/{cancelada['agendamento']['id']}/cancelar",
        json={"motivo_cancelamento": "desistiu"},
        headers=auth_admin,
    )

    resposta = _agendar(client, auth_admin, outro["id"], dentista["id"])

    assert resposta.status_code == 201


def test_reabrir_cancelada_em_horario_ja_reaproveitado_e_recusado(
    client, auth_admin, paciente, fabrica, dentista
):
    outro = fabrica.paciente()
    cancelada = _agendar(client, auth_admin, paciente["id"], dentista["id"]).get_json()
    cancelada_id = cancelada["agendamento"]["id"]
    client.post(
        f"/api/agendamentos/{cancelada_id}/cancelar",
        json={"motivo_cancelamento": "desistiu"},
        headers=auth_admin,
    )
    _agendar(client, auth_admin, outro["id"], dentista["id"])

    resposta = client.put(
        f"/api/agendamentos/{cancelada_id}",
        json={"status": "pendente"},
        headers=auth_admin,
    )

    assert resposta.status_code == 409


def test_remarcar_para_horario_ocupado_e_recusado(
    client, auth_admin, paciente, fabrica, dentista
):
    outro = fabrica.paciente()
    _agendar(client, auth_admin, paciente["id"], dentista["id"], hora="10:00")
    segundo = _agendar(client, auth_admin, outro["id"], dentista["id"], hora="11:00").get_json()

    resposta = client.put(
        f"/api/agendamentos/{segundo['agendamento']['id']}",
        json={"hora_agendamento": "10:00"},
        headers=auth_admin,
    )

    assert resposta.status_code == 409
