"""Lembrete de cobrança — `/api/cobrancas` (caso de uso da Fig. 1)."""

from __future__ import annotations

import pytest

from app.services.cobrancas_service import link_whatsapp

pytestmark = pytest.mark.integracao


@pytest.fixture
def paciente_inadimplente(fabrica):
    paciente = fabrica.paciente(nome="Maria Inadimplente Teste")
    fabrica.debito(paciente["id"], valor="350.00", dias_vencimento=-10)
    fabrica.debito(paciente["id"], valor="120.00", dias_vencimento=3)
    return paciente


def test_lembrete_lista_vencidos_e_a_vencer(
    client, auth_admin, paciente_inadimplente
):
    resposta = client.get(
        f"/api/cobrancas/lembrete/{paciente_inadimplente['id']}", headers=auth_admin
    )

    assert resposta.status_code == 200
    corpo = resposta.get_json()
    assert corpo["total_vencido"] == 350.00
    assert corpo["total_a_vencer"] == 120.00
    texto = corpo["texto"]
    assert texto.startswith("Olá, Maria!")
    assert "R$ 350,00" in texto and "vencido em" in texto
    assert "R$ 120,00" in texto and "vence em" in texto
    assert "Total em atraso: R$ 350,00." in texto


def test_lembrete_inclui_parcelas_vencidas(
    client, auth_admin, paciente, fabrica, conectar
):
    criado = client.post(
        "/api/parcelamentos",
        json={
            "paciente_id": paciente["id"],
            "valor_total": 600,
            "quantidade_parcelas": 2,
            "data_primeiro_vencimento": "2026-01-10",
        },
        headers=auth_admin,
    ).get_json()["parcelamento"]
    with conectar() as conn:
        conn.cursor().execute(
            "UPDATE parcelas SET status = 'vencido' WHERE parcelamento_id = %s",
            (criado["id"],),
        )

    corpo = client.get(
        f"/api/cobrancas/lembrete/{paciente['id']}", headers=auth_admin
    ).get_json()

    assert corpo["total_vencido"] == 600.00
    assert f"Parcela 1/2 do acordo nº {criado['id']}" in corpo["texto"]


def test_paciente_sem_pendencia_nao_gera_lembrete(client, auth_admin, paciente):
    resposta = client.get(f"/api/cobrancas/lembrete/{paciente['id']}", headers=auth_admin)
    assert resposta.status_code == 400


def test_lembrete_de_paciente_inexistente(client, auth_admin):
    assert client.get("/api/cobrancas/lembrete/99999999", headers=auth_admin).status_code == 404


def test_dentista_nao_gera_lembrete(client, auth_dentista, paciente_inadimplente):
    resposta = client.get(
        f"/api/cobrancas/lembrete/{paciente_inadimplente['id']}", headers=auth_dentista
    )
    assert resposta.status_code == 403


def test_registrar_envio_grava_historico_e_notifica_a_equipe(
    client, auth_admin, admin, paciente_inadimplente, consultar
):
    resposta = client.post(
        f"/api/cobrancas/lembrete/{paciente_inadimplente['id']}/envio",
        json={"canal": "whatsapp"},
        headers=auth_admin,
    )

    assert resposta.status_code == 201
    log = consultar(
        """
        SELECT usuario_id, dados_novos FROM log_atividades
        WHERE tabela_afetada = 'pacientes' AND registro_id = %s
          AND tipo_operacao = 'LEMBRETE_COBRANCA'
        """,
        (paciente_inadimplente["id"],),
    )
    assert log["usuario_id"] == admin["id"]
    assert log["dados_novos"]["canal"] == "whatsapp"

    # O próximo lembrete já mostra o envio anterior.
    corpo = client.get(
        f"/api/cobrancas/lembrete/{paciente_inadimplente['id']}", headers=auth_admin
    ).get_json()
    assert len(corpo["lembretes_anteriores"]) == 1
    assert corpo["lembretes_anteriores"][0]["usuario_nome"] == admin["nome"]

    notificacao = consultar(
        "SELECT tipo FROM notificacoes WHERE titulo = %s ORDER BY id DESC LIMIT 1",
        (f"Lembrete de cobrança enviado — {paciente_inadimplente['nome']}",),
    )
    assert notificacao["tipo"] == "cobranca"


def test_registrar_envio_com_canal_invalido(client, auth_admin, paciente_inadimplente):
    resposta = client.post(
        f"/api/cobrancas/lembrete/{paciente_inadimplente['id']}/envio",
        json={"canal": "pombo-correio"},
        headers=auth_admin,
    )
    assert resposta.status_code == 400


def test_inadimplentes_traz_o_paciente_com_o_ultimo_lembrete(
    client, auth_admin, paciente_inadimplente
):
    client.post(
        f"/api/cobrancas/lembrete/{paciente_inadimplente['id']}/envio",
        json={"canal": "telefone"},
        headers=auth_admin,
    )

    pacientes = client.get(
        "/api/cobrancas/inadimplentes", headers=auth_admin
    ).get_json()["pacientes"]

    linha = next(p for p in pacientes if p["id"] == paciente_inadimplente["id"])
    assert linha["total_vencido"] == 350.00
    assert linha["ultimo_lembrete"] is not None


@pytest.mark.parametrize(
    "telefone, esperado",
    [
        ("(65) 99876-5432", "https://wa.me/5565998765432?text=oi"),
        ("+55 65 3322-1100", "https://wa.me/556533221100?text=oi"),
        ("123", None),
        (None, None),
    ],
)
def test_link_whatsapp(telefone, esperado):
    assert link_whatsapp(telefone, "oi") == esperado
