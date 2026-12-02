"""LGPD e auditoria — autoria nos triggers, inativação, consentimento,
exportação, anonimização e a tela de auditoria (`/api/auditoria`)."""

from __future__ import annotations

import json

import pytest

pytestmark = pytest.mark.integracao


# ── Autoria na trilha ─────────────────────────────────────────────────────────


def test_alteracao_pela_api_registra_quem_fez_e_o_ip(
    client, auth_admin, admin, paciente, consultar
):
    client.put(
        f"/api/pacientes/{paciente['id']}",
        json={"telefone": "(65) 90000-1111"},
        headers=auth_admin,
    )

    log = consultar(
        """
        SELECT usuario_id, endereco_ip, dados_anteriores, dados_novos
        FROM log_atividades
        WHERE tabela_afetada = 'pacientes' AND registro_id = %s
          AND tipo_operacao = 'UPDATE'
        ORDER BY id DESC LIMIT 1
        """,
        (paciente["id"],),
    )
    assert log["usuario_id"] == admin["id"]
    assert log["endereco_ip"]  # 127.0.0.1 no cliente de teste
    assert log["dados_novos"]["telefone"] == "(65) 90000-1111"
    assert log["dados_anteriores"]["telefone"] != "(65) 90000-1111"


def test_trilha_nunca_guarda_hash_de_senha(client, auth_admin, fabrica, consultar):
    usuario = fabrica.usuario("secretaria")
    client.put(
        f"/api/usuarios/{usuario['id']}",
        json={"nome": "Secretária Renomeada"},
        headers=auth_admin,
    )

    log = consultar(
        """
        SELECT dados_anteriores, dados_novos FROM log_atividades
        WHERE tabela_afetada = 'usuarios' AND registro_id = %s
        ORDER BY id DESC LIMIT 1
        """,
        (usuario["id"],),
    )
    assert log is not None
    assert "senha_hash" not in log["dados_novos"]
    assert "senha_hash" not in (log["dados_anteriores"] or {})


def test_operacao_fora_de_requisicao_fica_sem_autor(fabrica, consultar):
    """Scripts e a rotina diária não têm usuário: o campo fica NULL, sem erro."""
    paciente = fabrica.paciente()
    log = consultar(
        """
        SELECT usuario_id FROM log_atividades
        WHERE tabela_afetada = 'pacientes' AND registro_id = %s AND tipo_operacao = 'INSERT'
        """,
        (paciente["id"],),
    )
    assert log["usuario_id"] is None


def test_pagamento_de_parcela_fica_na_trilha_com_autor(
    client, auth_admin, admin, paciente, forma_dinheiro, consultar
):
    criado = client.post(
        "/api/parcelamentos",
        json={
            "paciente_id": paciente["id"],
            "valor_total": 200,
            "quantidade_parcelas": 2,
            "data_primeiro_vencimento": "2026-12-10",
        },
        headers=auth_admin,
    ).get_json()["parcelamento"]
    parcela = consultar(
        "SELECT id FROM parcelas WHERE parcelamento_id = %s AND numero_parcela = 1",
        (criado["id"],),
    )
    client.post(
        f"/api/parcelamentos/parcela/{parcela['id']}/pagar",
        json={"valor_pago": 100, "forma_pagamento_id": forma_dinheiro},
        headers=auth_admin,
    )

    log = consultar(
        """
        SELECT usuario_id, dados_anteriores ->> 'status' AS antes,
               dados_novos ->> 'status' AS depois
        FROM log_atividades
        WHERE tabela_afetada = 'parcelas' AND registro_id = %s AND tipo_operacao = 'UPDATE'
        """,
        (parcela["id"],),
    )
    assert (log["usuario_id"], log["antes"], log["depois"]) == (admin["id"], "pendente", "pago")


# ── Tela de auditoria ─────────────────────────────────────────────────────────


def test_auditoria_filtra_por_paciente_juntando_as_tabelas(
    client, auth_admin, paciente, fabrica
):
    fabrica.debito(paciente["id"], valor="80.00")
    client.put(
        f"/api/pacientes/{paciente['id']}",
        json={"cidade": "Várzea Grande"},
        headers=auth_admin,
    )

    corpo = client.get(
        "/api/auditoria", query_string={"paciente_id": paciente["id"]}, headers=auth_admin
    ).get_json()

    tabelas = {r["tabela_afetada"] for r in corpo["registros"]}
    assert {"pacientes", "debitos"} <= tabelas
    update = next(
        r
        for r in corpo["registros"]
        if r["tabela_afetada"] == "pacientes" and r["tipo_operacao"] == "UPDATE"
    )
    assert update["campos_alterados"] == ["cidade"]
    assert update["usuario_nome"]


def test_auditoria_pagina_os_resultados(client, auth_admin):
    corpo = client.get(
        "/api/auditoria", query_string={"limite": 2, "pagina": 1}, headers=auth_admin
    ).get_json()
    assert len(corpo["registros"]) <= 2
    assert corpo["limite"] == 2


@pytest.mark.parametrize("perfil", ["auth_secretaria", "auth_dentista"])
def test_auditoria_e_so_do_admin(client, perfil, request):
    headers = request.getfixturevalue(perfil)
    assert client.get("/api/auditoria", headers=headers).status_code == 403


# ── Inativação ────────────────────────────────────────────────────────────────


def test_inativar_tira_da_lista_e_reativar_devolve(client, auth_admin, paciente):
    resposta = client.post(
        f"/api/pacientes/{paciente['id']}/inativar",
        json={"motivo": "Mudou de cidade"},
        headers=auth_admin,
    )
    assert resposta.status_code == 200

    ativos = client.get(
        "/api/pacientes", query_string={"cpf": paciente["cpf"]}, headers=auth_admin
    ).get_json()
    assert ativos["total"] == 0
    inativos = client.get(
        "/api/pacientes",
        query_string={"cpf": paciente["cpf"], "situacao": "inativos"},
        headers=auth_admin,
    ).get_json()
    assert [p["id"] for p in inativos["pacientes"]] == [paciente["id"]]

    assert (
        client.post(f"/api/pacientes/{paciente['id']}/reativar", headers=auth_admin).status_code
        == 200
    )
    ativos = client.get(
        "/api/pacientes", query_string={"cpf": paciente["cpf"]}, headers=auth_admin
    ).get_json()
    assert ativos["total"] == 1


def test_inativar_exige_motivo(client, auth_admin, paciente):
    resposta = client.post(
        f"/api/pacientes/{paciente['id']}/inativar", json={}, headers=auth_admin
    )
    assert resposta.status_code == 400


def test_inativar_com_agendamento_futuro_e_recusado(
    client, auth_admin, paciente, dentista, conectar
):
    with conectar() as conn:
        conn.cursor().execute(
            """
            INSERT INTO agendamentos (paciente_id, dentista_id, data_agendamento, hora_agendamento)
            VALUES (%s, %s, CURRENT_DATE + 5, '10:00')
            """,
            (paciente["id"], dentista["id"]),
        )

    resposta = client.post(
        f"/api/pacientes/{paciente['id']}/inativar",
        json={"motivo": "teste"},
        headers=auth_admin,
    )
    assert resposta.status_code == 409


def test_put_nao_inativa_por_fora(client, auth_admin, paciente, consultar):
    """`ativo` saiu dos campos editáveis: inativar exige motivo."""
    client.put(
        f"/api/pacientes/{paciente['id']}",
        json={"ativo": False, "cidade": "Cuiabá"},
        headers=auth_admin,
    )
    assert consultar("SELECT ativo FROM pacientes WHERE id = %s", (paciente["id"],))["ativo"]


# ── Consentimento ─────────────────────────────────────────────────────────────


def test_consentimento_concedido_e_revogado_fica_no_historico(
    client, auth_secretaria, paciente
):
    url = f"/api/pacientes/{paciente['id']}/consentimentos"
    inicial = client.get(url, headers=auth_secretaria).get_json()
    assert inicial["finalidades"]["comunicacao"]["concedido"] is False
    assert inicial["finalidades"]["comunicacao"]["registrado"] is False

    for concedido in (True, False):
        resposta = client.post(
            url,
            json={"finalidade": "comunicacao", "concedido": concedido},
            headers=auth_secretaria,
        )
        assert resposta.status_code == 201

    final = client.get(url, headers=auth_secretaria).get_json()
    assert final["finalidades"]["comunicacao"]["concedido"] is False
    assert final["finalidades"]["comunicacao"]["registrado"] is True
    assert [h["concedido"] for h in final["historico"]] == [False, True]


@pytest.mark.parametrize(
    "corpo",
    [{"finalidade": "marketing", "concedido": True}, {"finalidade": "comunicacao"}],
)
def test_consentimento_invalido(client, auth_admin, paciente, corpo):
    resposta = client.post(
        f"/api/pacientes/{paciente['id']}/consentimentos", json=corpo, headers=auth_admin
    )
    assert resposta.status_code == 400


def test_lembrete_informa_se_ha_consentimento_de_comunicacao(
    client, auth_admin, paciente, fabrica
):
    fabrica.debito(paciente["id"], valor="90.00", dias_vencimento=-3)
    url = f"/api/cobrancas/lembrete/{paciente['id']}"
    assert client.get(url, headers=auth_admin).get_json()["consentimento_comunicacao"] is False

    client.post(
        f"/api/pacientes/{paciente['id']}/consentimentos",
        json={"finalidade": "comunicacao", "concedido": True},
        headers=auth_admin,
    )
    assert client.get(url, headers=auth_admin).get_json()["consentimento_comunicacao"] is True


# ── Exportação ────────────────────────────────────────────────────────────────


def test_exportacao_traz_os_dados_e_fica_auditada(
    client, auth_admin, admin, paciente, fabrica, consultar
):
    fabrica.debito(paciente["id"], valor="70.00")

    resposta = client.get(f"/api/pacientes/{paciente['id']}/exportar", headers=auth_admin)

    assert resposta.status_code == 200
    assert "attachment" in resposta.headers["Content-Disposition"]
    dados = json.loads(resposta.data)
    assert dados["paciente"]["cpf"] == paciente["cpf"]
    assert len(dados["debitos"]) == 1
    assert {"historico_clinico", "agendamentos", "pagamentos", "parcelamentos", "consentimentos"} <= set(dados)
    log = consultar(
        """
        SELECT usuario_id FROM log_atividades
        WHERE tabela_afetada = 'pacientes' AND registro_id = %s AND tipo_operacao = 'EXPORTACAO'
        """,
        (paciente["id"],),
    )
    assert log["usuario_id"] == admin["id"]


def test_secretaria_nao_exporta_prontuario(client, auth_secretaria, paciente):
    resposta = client.get(
        f"/api/pacientes/{paciente['id']}/exportar", headers=auth_secretaria
    )
    assert resposta.status_code == 403


# ── Anonimização ──────────────────────────────────────────────────────────────


def test_anonimizar_apaga_identificadores_e_o_rastro_deles(
    client, auth_admin, fabrica, consultar
):
    paciente = fabrica.paciente(nome="Titular Que Pediu Exclusao")
    client.put(
        f"/api/pacientes/{paciente['id']}",
        json={"email": "titular@example.com"},
        headers=auth_admin,
    )

    resposta = client.post(f"/api/pacientes/{paciente['id']}/anonimizar", headers=auth_admin)

    assert resposta.status_code == 200
    gravado = consultar("SELECT * FROM pacientes WHERE id = %s", (paciente["id"],))
    assert gravado["nome"] == f"Paciente anonimizado #{paciente['id']}"
    assert gravado["cpf"].startswith("ANON-")
    assert gravado["email"] is None and gravado["rg"] is None
    assert gravado["ativo"] is False and gravado["data_anonimizacao"] is not None
    vazamentos = consultar(
        """
        SELECT COUNT(*) AS n FROM log_atividades
        WHERE tabela_afetada = 'pacientes' AND registro_id = %s
          AND (dados_anteriores::text LIKE %s OR dados_novos::text LIKE %s)
        """,
        (paciente["id"], "%Titular Que Pediu%", "%Titular Que Pediu%"),
    )
    assert vazamentos["n"] == 0


def test_anonimizar_paciente_com_prontuario_e_recusado(
    client, auth_admin, paciente, dentista, conectar
):
    with conectar() as conn:
        conn.cursor().execute(
            """
            INSERT INTO historico_clinico (paciente_id, dentista_id, data_consulta, queixa_principal)
            VALUES (%s, %s, CURRENT_DATE, 'dor')
            """,
            (paciente["id"], dentista["id"]),
        )

    resposta = client.post(f"/api/pacientes/{paciente['id']}/anonimizar", headers=auth_admin)

    assert resposta.status_code == 409
    assert "20 anos" in resposta.get_json()["erro"]


def test_anonimizar_paciente_com_debito_em_aberto_e_recusado(
    client, auth_admin, paciente, fabrica
):
    fabrica.debito(paciente["id"], valor="50.00")
    resposta = client.post(f"/api/pacientes/{paciente['id']}/anonimizar", headers=auth_admin)
    assert resposta.status_code == 409


def test_so_admin_anonimiza(client, auth_dentista, paciente):
    resposta = client.post(
        f"/api/pacientes/{paciente['id']}/anonimizar", headers=auth_dentista
    )
    assert resposta.status_code == 403
