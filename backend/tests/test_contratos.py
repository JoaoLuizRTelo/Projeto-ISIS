"""Gerador de contrato em PDF — `GET /api/parcelamentos/<id>/contrato`.

Formalização dos acordos verbais (objetivo 1.2.2). Os testes conferem que o
PDF sai válido e restrito ao perfil financeiro; o conteúdo do documento é
conferido por amostragem no texto extraído, quando há extrator disponível.
"""

from __future__ import annotations

import pytest

pytestmark = pytest.mark.integracao


@pytest.fixture
def parcelamento(client, auth_admin, paciente, fabrica, forma_dinheiro):
    """Acordo com débito de origem e forma de pagamento — o caso completo."""
    debito = fabrica.debito(paciente["id"], valor="1200.00")
    resposta = client.post(
        "/api/parcelamentos",
        json={
            "paciente_id": paciente["id"],
            "debito_id": debito["id"],
            "quantidade_parcelas": 4,
            "data_primeiro_vencimento": "2026-11-10",
            "forma_pagamento_id": forma_dinheiro,
        },
        headers=auth_admin,
    )
    assert resposta.status_code == 201, resposta.get_json()
    return resposta.get_json()["parcelamento"]


def test_contrato_sai_como_pdf(client, auth_admin, parcelamento):
    resposta = client.get(
        f"/api/parcelamentos/{parcelamento['id']}/contrato", headers=auth_admin
    )

    assert resposta.status_code == 200
    assert resposta.mimetype == "application/pdf"
    assert resposta.data.startswith(b"%PDF-")
    assert len(resposta.data) > 1000, "PDF pequeno demais para ter conteúdo"


def test_nome_do_arquivo_identifica_o_acordo(
    client, auth_admin, parcelamento
):
    resposta = client.get(
        f"/api/parcelamentos/{parcelamento['id']}/contrato", headers=auth_admin
    )

    disposicao = resposta.headers["Content-Disposition"]
    assert f"contrato_parcelamento_{parcelamento['id']}" in disposicao
    assert disposicao.endswith(".pdf") or ".pdf" in disposicao


def test_contrato_traz_paciente_e_parcelas(client, auth_admin, paciente, parcelamento):
    """Confere o texto do PDF quando há extrator instalado."""
    pypdf = pytest.importorskip("pypdf", reason="pypdf não instalado")

    from io import BytesIO

    resposta = client.get(
        f"/api/parcelamentos/{parcelamento['id']}/contrato", headers=auth_admin
    )
    leitor = pypdf.PdfReader(BytesIO(resposta.data))
    texto = " ".join(pagina.extract_text() or "" for pagina in leitor.pages)

    assert paciente["nome"] in texto
    assert paciente["cpf"] in texto.replace(".", "").replace("-", "")
    assert "4" in texto  # quantidade de parcelas
    assert "300,00" in texto  # valor de cada parcela


def test_contrato_de_parcelamento_inexistente(client, auth_admin):
    resposta = client.get("/api/parcelamentos/99999999/contrato", headers=auth_admin)

    assert resposta.status_code == 404


def test_parcelamento_cancelado_nao_gera_contrato(
    client, auth_admin, parcelamento
):
    assert (
        client.post(
            f"/api/parcelamentos/{parcelamento['id']}/cancelar", headers=auth_admin
        ).status_code
        == 200
    )

    resposta = client.get(
        f"/api/parcelamentos/{parcelamento['id']}/contrato", headers=auth_admin
    )

    assert resposta.status_code == 400


def test_contrato_exige_perfil_financeiro(client, auth_dentista, parcelamento):
    resposta = client.get(
        f"/api/parcelamentos/{parcelamento['id']}/contrato", headers=auth_dentista
    )

    assert resposta.status_code == 403


def test_contrato_exige_autenticacao(client, parcelamento):
    resposta = client.get(f"/api/parcelamentos/{parcelamento['id']}/contrato")

    assert resposta.status_code == 401
