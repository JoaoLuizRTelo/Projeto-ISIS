"""Login e controle de acesso — `POST /api/auth/login` e os decorators."""

from __future__ import annotations

import pytest

pytestmark = pytest.mark.integracao


def test_login_com_credenciais_validas_devolve_token(client, admin):
    resposta = client.post(
        "/api/auth/login", json={"email": admin["email"], "senha": admin["senha"]}
    )

    assert resposta.status_code == 200
    corpo = resposta.get_json()
    assert corpo["token"]
    assert corpo["usuario"]["id"] == admin["id"]
    assert corpo["usuario"]["tipo_usuario"] == "admin"
    assert "senha_hash" not in corpo["usuario"]


def test_login_com_senha_errada_e_recusado(client, admin):
    resposta = client.post(
        "/api/auth/login", json={"email": admin["email"], "senha": "senha-errada"}
    )

    assert resposta.status_code == 401
    assert resposta.get_json()["codigo"] == "auth_error"


def test_login_com_email_inexistente_e_recusado(client):
    resposta = client.post(
        "/api/auth/login",
        json={"email": "ninguem@exemplo.test", "senha": "qualquer-coisa"},
    )

    assert resposta.status_code == 401


def test_login_sem_campos_obrigatorios(client):
    resposta = client.post("/api/auth/login", json={"email": "sem@senha.test"})

    assert resposta.status_code == 400


def test_usuario_inativo_nao_consegue_logar(client, fabrica):
    inativo = fabrica.usuario("secretaria", ativo=False)

    resposta = client.post(
        "/api/auth/login", json={"email": inativo["email"], "senha": inativo["senha"]}
    )

    assert resposta.status_code == 401


def test_rota_protegida_sem_token(client):
    assert client.get("/api/debitos").status_code == 401


def test_rota_protegida_com_token_invalido(client):
    resposta = client.get(
        "/api/debitos", headers={"Authorization": "Bearer nao-e-um-jwt"}
    )

    assert resposta.status_code == 401


def test_rota_protegida_com_cabecalho_malformado(client, auth_admin):
    token = auth_admin["Authorization"].split()[1]

    resposta = client.get("/api/debitos", headers={"Authorization": token})

    assert resposta.status_code == 401


def test_token_valido_abre_rota_protegida(client, auth_admin):
    assert client.get("/api/debitos", headers=auth_admin).status_code == 200


def test_alterar_senha_exige_a_senha_atual(client, admin, auth_admin):
    resposta = client.post(
        "/api/auth/alterar-senha",
        json={"senha_atual": "nao-e-a-minha-senha", "nova_senha": "outra-senha-123"},
        headers=auth_admin,
    )

    assert resposta.status_code == 401


def test_alterar_senha_troca_a_credencial(client, admin, auth_admin):
    nova_senha = "senha-nova-do-teste-456"

    resposta = client.post(
        "/api/auth/alterar-senha",
        json={"senha_atual": admin["senha"], "nova_senha": nova_senha},
        headers=auth_admin,
    )
    assert resposta.status_code == 200

    # A senha antiga deixa de valer e a nova passa a valer.
    assert (
        client.post(
            "/api/auth/login",
            json={"email": admin["email"], "senha": admin["senha"]},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/login", json={"email": admin["email"], "senha": nova_senha}
        ).status_code
        == 200
    )
