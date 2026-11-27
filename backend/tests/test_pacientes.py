"""Pacientes e prontuário — cadastro (`POST /api/pacientes`), registro do
histórico clínico e o bloqueio do prontuário para a secretária.

A inativação de paciente já é coberta em `test_lgpd_auditoria.py`.
"""

from __future__ import annotations

import random

import pytest

pytestmark = pytest.mark.integracao


@pytest.fixture
def cpf_novo(conectar):
    """CPF que ainda não existe no banco.

    Os pacientes criados pela API não passam pela `fabrica`, então a limpeza
    é por CPF: roda no teardown mesmo que o teste falhe no meio (ou que a API
    grave algo que deveria ter recusado).
    """
    cpf = str(random.randint(10**9, 10**10 - 1)) + "2"
    yield cpf
    with conectar() as conn:
        conn.cursor().execute("DELETE FROM pacientes WHERE cpf = %s", (cpf,))


def _dados_paciente(cpf: str, **extra) -> dict:
    return {
        "nome": "Paciente Cadastro API",
        "cpf": cpf,
        "data_nascimento": "1985-06-15",
        "email": "paciente.api@exemplo.test",
        "telefone": "(65) 99999-0000",
        "cidade": "Cuiabá",
        "estado": "MT",
        **extra,
    }


def _registro_clinico(**extra) -> dict:
    return {
        "data_consulta": "2026-11-20",
        "queixa_principal": "Dor no dente 36",
        "diagnostico": "Cárie profunda",
        "tratamento_realizado": "Restauração em resina",
        **extra,
    }


# ── Cadastro ──────────────────────────────────────────────────────────────────


def test_cadastro_valido_grava_no_banco(client, auth_secretaria, cpf_novo, consultar):
    resposta = client.post(
        "/api/pacientes", json=_dados_paciente(cpf_novo), headers=auth_secretaria
    )

    assert resposta.status_code == 201, resposta.get_json()
    corpo = resposta.get_json()
    assert corpo["paciente"]["cpf"] == cpf_novo

    linha = consultar(
        """
        SELECT id, nome, data_nascimento, email, cidade, estado, ativo
        FROM pacientes WHERE cpf = %s
        """,
        (cpf_novo,),
    )
    assert linha is not None
    assert linha["id"] == corpo["paciente"]["id"]
    assert linha["nome"] == "Paciente Cadastro API"
    assert linha["data_nascimento"].isoformat() == "1985-06-15"
    assert linha["email"] == "paciente.api@exemplo.test"
    assert (linha["cidade"], linha["estado"]) == ("Cuiabá", "MT")
    assert linha["ativo"] is True


@pytest.mark.parametrize("campo", ["nome", "cpf", "data_nascimento"])
def test_cadastro_sem_campo_obrigatorio_e_recusado(
    client, auth_secretaria, cpf_novo, consultar, campo
):
    dados = _dados_paciente(cpf_novo)
    del dados[campo]

    resposta = client.post("/api/pacientes", json=dados, headers=auth_secretaria)

    assert resposta.status_code == 400
    assert resposta.get_json()["codigo"] == "validation_error"
    assert consultar(
        "SELECT COUNT(*) AS n FROM pacientes WHERE cpf = %s OR (nome = %s AND email = %s)",
        (cpf_novo, dados.get("nome", ""), "paciente.api@exemplo.test"),
    )["n"] == 0


def test_cadastro_com_cpf_duplicado_e_recusado(
    client, auth_secretaria, cpf_novo, consultar
):
    primeira = client.post(
        "/api/pacientes", json=_dados_paciente(cpf_novo), headers=auth_secretaria
    )
    assert primeira.status_code == 201

    segunda = client.post(
        "/api/pacientes",
        json=_dados_paciente(cpf_novo, nome="Outra Pessoa"),
        headers=auth_secretaria,
    )

    assert segunda.status_code == 409
    assert segunda.get_json()["codigo"] == "conflict"
    assert "CPF" in segunda.get_json()["erro"]
    assert consultar(
        "SELECT COUNT(*) AS n FROM pacientes WHERE cpf = %s", (cpf_novo,)
    )["n"] == 1


# ── Prontuário: dentista ──────────────────────────────────────────────────────


def test_dentista_registra_historico_clinico(
    client, auth_dentista, dentista, paciente, consultar
):
    resposta = client.post(
        f"/api/pacientes/{paciente['id']}/historico",
        json=_registro_clinico(),
        headers=auth_dentista,
    )

    assert resposta.status_code == 201, resposta.get_json()
    registro = resposta.get_json()["historico"]

    linha = consultar(
        """
        SELECT paciente_id, dentista_id, data_consulta, queixa_principal,
               diagnostico, tratamento_realizado
        FROM historico_clinico WHERE id = %s
        """,
        (registro["id"],),
    )
    assert linha["paciente_id"] == paciente["id"]
    # Sem `dentista_id` no corpo, o responsável é quem está logado.
    assert linha["dentista_id"] == dentista["id"]
    assert linha["data_consulta"].isoformat() == "2026-11-20"
    assert linha["queixa_principal"] == "Dor no dente 36"
    assert linha["diagnostico"] == "Cárie profunda"

    # E o dentista enxerga o registro na leitura.
    lista = client.get(
        f"/api/pacientes/{paciente['id']}/historico", headers=auth_dentista
    )
    assert lista.status_code == 200
    assert [h["id"] for h in lista.get_json()["historico"]] == [registro["id"]]


# ── Prontuário: secretária ────────────────────────────────────────────────────


@pytest.fixture
def registro_existente(client, auth_dentista, paciente) -> dict:
    resposta = client.post(
        f"/api/pacientes/{paciente['id']}/historico",
        json=_registro_clinico(),
        headers=auth_dentista,
    )
    assert resposta.status_code == 201, resposta.get_json()
    return resposta.get_json()["historico"]


def test_secretaria_nao_le_o_historico(
    client, auth_secretaria, paciente, registro_existente
):
    lista = client.get(
        f"/api/pacientes/{paciente['id']}/historico", headers=auth_secretaria
    )
    assert lista.status_code == 403

    unico = client.get(
        f"/api/historico/{registro_existente['id']}", headers=auth_secretaria
    )
    assert unico.status_code == 403


def test_ficha_do_paciente_nao_leva_o_historico_para_a_secretaria(
    client, auth_secretaria, auth_dentista, paciente, registro_existente
):
    """A ficha embute o prontuário: a secretária abre a ficha, mas sem ele."""
    ficha_secretaria = client.get(
        f"/api/pacientes/{paciente['id']}", headers=auth_secretaria
    )
    assert ficha_secretaria.status_code == 200
    corpo = ficha_secretaria.get_json()
    assert corpo["paciente"]["id"] == paciente["id"]
    assert "historico" not in corpo
    assert "Cárie profunda" not in ficha_secretaria.get_data(as_text=True)

    ficha_dentista = client.get(
        f"/api/pacientes/{paciente['id']}", headers=auth_dentista
    )
    assert [h["id"] for h in ficha_dentista.get_json()["historico"]] == [
        registro_existente["id"]
    ]


def test_secretaria_nao_registra_historico(
    client, auth_secretaria, paciente, consultar
):
    resposta = client.post(
        f"/api/pacientes/{paciente['id']}/historico",
        json=_registro_clinico(),
        headers=auth_secretaria,
    )

    assert resposta.status_code == 403
    assert consultar(
        "SELECT COUNT(*) AS n FROM historico_clinico WHERE paciente_id = %s",
        (paciente["id"],),
    )["n"] == 0
