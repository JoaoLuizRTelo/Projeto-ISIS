"""Painel de indicadores e metas — `/api/dashboard` (objetivo 1.2.3)."""

from __future__ import annotations

from datetime import date

import pytest

from app.services.dashboard_service import capacidade_agenda

pytestmark = pytest.mark.integracao


@pytest.fixture
def mes_atual(consultar) -> str:
    """Mês corrente segundo o banco (o fuso é o da conexão, não o da máquina)."""
    return consultar(
        "SELECT to_char(timezone('America/Cuiaba', now()), 'YYYY-MM') AS mes"
    )["mes"]


@pytest.fixture
def meta_preservada(conectar, mes_atual, admin):
    """Guarda a meta real do mês corrente e a devolve no fim do teste."""
    with conectar() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT valor_meta, observacao, definido_por FROM metas_financeiras "
            "WHERE mes = %s",
            (f"{mes_atual}-01",),
        )
        original = cur.fetchone()
    yield mes_atual
    with conectar() as conn:
        cur = conn.cursor()
        cur.execute("DELETE FROM metas_financeiras WHERE mes = %s", (f"{mes_atual}-01",))
        if original:
            cur.execute(
                "INSERT INTO metas_financeiras (mes, valor_meta, observacao, definido_por) "
                "VALUES (%s, %s, %s, %s)",
                (f"{mes_atual}-01", *original),
            )


@pytest.fixture
def parcela_paga_hoje(client, auth_admin, paciente, fabrica, forma_dinheiro, consultar):
    """Acordo de 900 em 3× a partir de um débito, com a primeira parcela paga."""
    debito = fabrica.debito(paciente["id"], valor="900.00")
    criado = client.post(
        "/api/parcelamentos",
        json={
            "paciente_id": paciente["id"],
            "debito_id": debito["id"],
            "quantidade_parcelas": 3,
            "data_primeiro_vencimento": "2026-11-10",
        },
        headers=auth_admin,
    ).get_json()["parcelamento"]
    parcela = consultar(
        "SELECT id FROM parcelas WHERE parcelamento_id = %s AND numero_parcela = 1",
        (criado["id"],),
    )
    return {"parcelamento": criado, "parcela": parcela}


# ── Painel ────────────────────────────────────────────────────────────────────


def test_painel_traz_a_serie_do_periodo_pedido(client, auth_admin, mes_atual):
    resposta = client.get("/api/dashboard/painel?meses=6", headers=auth_admin)

    assert resposta.status_code == 200
    corpo = resposta.get_json()
    assert len(corpo["serie_mensal"]) == 6
    assert corpo["serie_mensal"][-1]["mes"] == mes_atual
    assert corpo["mes_atual"]["mes"] == mes_atual
    assert {"percentual", "total_vencido", "total_a_receber"} <= set(
        corpo["inadimplencia"]
    )


@pytest.mark.parametrize("meses", [0, 25])
def test_painel_recusa_periodo_fora_do_limite(client, auth_admin, meses):
    resposta = client.get(f"/api/dashboard/painel?meses={meses}", headers=auth_admin)
    assert resposta.status_code == 400


def test_painel_exige_login(client):
    assert client.get("/api/dashboard/painel").status_code == 401


def test_parcela_paga_entra_na_receita_do_mes_e_na_fatia_de_parcelas(
    client, auth_admin, forma_dinheiro, parcela_paga_hoje
):
    antes = client.get("/api/dashboard/painel?meses=1", headers=auth_admin).get_json()

    client.post(
        f"/api/parcelamentos/parcela/{parcela_paga_hoje['parcela']['id']}/pagar",
        json={"valor_pago": 300, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    depois = client.get("/api/dashboard/painel?meses=1", headers=auth_admin).get_json()
    assert round(depois["mes_atual"]["receita"] - antes["mes_atual"]["receita"], 2) == 300
    assert (
        round(
            depois["mes_atual"]["receita_parcelas"]
            - antes["mes_atual"]["receita_parcelas"],
            2,
        )
        == 300
    )


def test_pendencias_contam_as_parcelas_em_aberto(
    client, auth_admin, parcela_paga_hoje, consultar, paciente
):
    """O débito parcelado fica com saldo zero; a dívida está nas parcelas."""
    pendencia = consultar(
        "SELECT total_devido, total_debitos FROM vw_pendencias_por_paciente WHERE id = %s",
        (paciente["id"],),
    )
    assert float(pendencia["total_devido"]) == 900.00
    assert pendencia["total_debitos"] == 3


def test_resumo_diario_nao_multiplica_a_receita(consultar):
    """A versão antiga da view fazia FULL JOIN ON 1=1 com agendamentos."""
    view = consultar("SELECT receita_dia FROM vw_resumo_financeiro_diario")
    direto = consultar(
        "SELECT COALESCE(SUM(valor_pagamento), 0) AS receita FROM pagamentos "
        "WHERE data_pagamento = CURRENT_DATE"
    )
    assert view["receita_dia"] == direto["receita"]


def test_indicadores_do_dia_sao_gravados_uma_vez_por_dia(dsn, app, consultar):
    from app.services import dashboard_service

    dashboard_service.registrar_indicadores_do_dia(dsn, app.config)
    dashboard_service.registrar_indicadores_do_dia(dsn, app.config)

    linhas = consultar(
        "SELECT COUNT(*) AS n FROM indicadores_desempenho WHERE data_indicador = CURRENT_DATE"
    )
    assert linhas["n"] == 1


# ── Capacidade da agenda (função pura) ────────────────────────────────────────


def test_capacidade_considera_dias_de_atendimento_horarios_e_dentistas():
    config = {
        "AGENDA_HORA_INICIO": 8,
        "AGENDA_HORA_FIM": 18,
        "AGENDA_DURACAO_CONSULTA_MIN": 60,
        "AGENDA_DIAS_SEMANA": {1, 2, 3, 4, 5},
    }
    # 01/06/2026 é segunda; a semana tem 5 dias úteis, 10 horários cada.
    assert capacidade_agenda(date(2026, 6, 1), date(2026, 6, 7), config, 2) == 100
    assert capacidade_agenda(date(2026, 6, 6), date(2026, 6, 7), config, 2) == 0


# ── Metas ─────────────────────────────────────────────────────────────────────


def test_admin_define_meta_e_o_painel_compara_com_o_realizado(
    client, auth_admin, meta_preservada
):
    resposta = client.put(
        f"/api/dashboard/metas/{meta_preservada}",
        json={"valor_meta": 20000, "observacao": "meta de teste"},
        headers=auth_admin,
    )
    assert resposta.status_code == 200

    painel = client.get("/api/dashboard/painel?meses=1", headers=auth_admin).get_json()
    atual = painel["mes_atual"]
    assert atual["meta"] == 20000
    assert atual["percentual_meta"] == round(atual["receita"] * 100 / 20000, 1)
    assert atual["falta_para_meta"] == round(max(20000 - atual["receita"], 0), 2)


def test_definir_meta_de_novo_substitui_a_anterior(client, auth_admin, meta_preservada):
    for valor in (10000, 15000):
        client.put(
            f"/api/dashboard/metas/{meta_preservada}",
            json={"valor_meta": valor},
            headers=auth_admin,
        )

    metas = client.get("/api/dashboard/metas", headers=auth_admin).get_json()["metas"]
    do_mes = [m for m in metas if m["mes"] == meta_preservada]
    assert len(do_mes) == 1
    assert do_mes[0]["valor_meta"] == 15000


@pytest.mark.parametrize("corpo", [{}, {"valor_meta": 0}, {"valor_meta": -5}, {"valor_meta": "abc"}])
def test_meta_invalida_e_recusada(client, auth_admin, meta_preservada, corpo):
    resposta = client.put(
        f"/api/dashboard/metas/{meta_preservada}", json=corpo, headers=auth_admin
    )
    assert resposta.status_code == 400


def test_mes_invalido_e_recusado(client, auth_admin):
    resposta = client.put(
        "/api/dashboard/metas/2026-13", json={"valor_meta": 100}, headers=auth_admin
    )
    assert resposta.status_code == 400


def test_secretaria_nao_define_meta(client, auth_secretaria, mes_atual):
    resposta = client.put(
        f"/api/dashboard/metas/{mes_atual}",
        json={"valor_meta": 100},
        headers=auth_secretaria,
    )
    assert resposta.status_code == 403


def test_remover_meta(client, auth_admin, meta_preservada):
    client.put(
        f"/api/dashboard/metas/{meta_preservada}",
        json={"valor_meta": 5000},
        headers=auth_admin,
    )

    assert (
        client.delete(f"/api/dashboard/metas/{meta_preservada}", headers=auth_admin).status_code
        == 200
    )
    assert (
        client.delete(f"/api/dashboard/metas/{meta_preservada}", headers=auth_admin).status_code
        == 404
    )
