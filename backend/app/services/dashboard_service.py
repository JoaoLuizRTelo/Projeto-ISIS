"""Painel de indicadores de desempenho e metas financeiras (objetivo 1.2.3).

Fontes, para que os números batam entre si:
- Receita: `pagamentos` — pagamento de débito, entrada e parcela (desde a
  migração `add_parcela_ao_pagamento.sql`, toda parcela paga gera uma linha).
- Pendências e inadimplência: `vw_pendencias_por_paciente` (débitos com saldo
  e parcelas em aberto).
- Resumo do dia: `vw_resumo_financeiro_diario`.
- Histórico diário: `indicadores_desempenho`, gravado pela rotina diária.
"""

from __future__ import annotations

import calendar
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import NotFoundError, ValidationError
from ..utils.serializers import serialize_record
from .parcelamentos_service import somar_meses

MESES_MAXIMO = 24


def indicadores_hoje(dsn: str) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM pacientes WHERE ativo) AS total_pacientes,
                (SELECT COUNT(*) FROM pacientes WHERE data_criacao::date = CURRENT_DATE) AS pacientes_novos,
                r.agendamentos_dia AS agendamentos_hoje,
                r.confirmados_dia AS confirmados,
                (SELECT COALESCE(SUM(total_devido), 0) FROM vw_pendencias_por_paciente) AS total_devido,
                r.receita_dia
            FROM vw_resumo_financeiro_diario r
            """
        )
        indicador = cur.fetchone()

    return serialize_record({"indicador": indicador})


# ── Capacidade da agenda ──────────────────────────────────────────────────────


def _dias_uteis(inicio: date, fim: date, dias_semana: set[int]) -> int:
    """Quantos dias entre `inicio` e `fim` (inclusive) são de atendimento."""
    total = 0
    atual = inicio
    while atual <= fim:
        if atual.isoweekday() in dias_semana:
            total += 1
        atual = date.fromordinal(atual.toordinal() + 1)
    return total


def capacidade_agenda(
    inicio: date, fim: date, config: Dict[str, Any], dentistas: int
) -> int:
    """Horários disponíveis no período: dias de atendimento × horários por dia × dentistas.

    Os parâmetros vêm do `config` (AGENDA_*), porque o sistema não guarda o
    expediente de cada dentista.
    """
    minutos_dia = (config["AGENDA_HORA_FIM"] - config["AGENDA_HORA_INICIO"]) * 60
    horarios_por_dia = max(minutos_dia // config["AGENDA_DURACAO_CONSULTA_MIN"], 0)
    return _dias_uteis(inicio, fim, config["AGENDA_DIAS_SEMANA"]) * horarios_por_dia * dentistas


def _percentual(parte: Decimal | int, todo: Decimal | int) -> Optional[Decimal]:
    if not todo:
        return None
    return (Decimal(parte) * 100 / Decimal(todo)).quantize(Decimal("0.1"))


def _ultimo_dia(mes: date) -> date:
    return mes.replace(day=calendar.monthrange(mes.year, mes.month)[1])


# ── Painel ────────────────────────────────────────────────────────────────────


def painel(dsn: str, config: Dict[str, Any], meses: int = 6) -> Dict[str, Any]:
    """Indicadores dos últimos `meses` meses, incluindo o corrente."""
    if not 1 <= meses <= MESES_MAXIMO:
        raise ValidationError(f"Informe entre 1 e {MESES_MAXIMO} meses")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("SELECT CURRENT_DATE AS hoje")
        hoje: date = cur.fetchone()["hoje"]
        mes_atual = hoje.replace(day=1)
        primeiro_mes = somar_meses(mes_atual, -(meses - 1))

        # Receita por mês, separando o que veio de parcelas e de permutas.
        cur.execute(
            """
            SELECT date_trunc('month', data_pagamento)::date AS mes,
                   SUM(valor_pagamento) AS receita,
                   COALESCE(SUM(valor_pagamento) FILTER (WHERE parcela_id IS NOT NULL), 0) AS receita_parcelas,
                   COALESCE(SUM(valor_pagamento) FILTER (WHERE is_permuta), 0) AS receita_permuta,
                   COUNT(*) AS pagamentos
            FROM pagamentos
            WHERE data_pagamento >= %s AND data_pagamento <= %s
            GROUP BY 1
            """,
            (primeiro_mes, hoje),
        )
        receita_por_mes = {linha["mes"]: linha for linha in cur.fetchall()}

        cur.execute(
            "SELECT mes, valor_meta FROM metas_financeiras WHERE mes BETWEEN %s AND %s",
            (primeiro_mes, mes_atual),
        )
        metas = {linha["mes"]: linha["valor_meta"] for linha in cur.fetchall()}

        # Agendamentos por mês. Cancelado libera o horário; falta não libera.
        cur.execute(
            """
            SELECT date_trunc('month', data_agendamento)::date AS mes,
                   COUNT(*) FILTER (WHERE status <> 'cancelado') AS ocupados,
                   COUNT(*) FILTER (WHERE status = 'realizado') AS realizados,
                   COUNT(*) FILTER (WHERE status = 'cancelado') AS cancelados,
                   COUNT(*) FILTER (WHERE status = 'não_compareceu') AS faltas
            FROM agendamentos
            WHERE data_agendamento BETWEEN %s AND %s
            GROUP BY 1
            """,
            (primeiro_mes, _ultimo_dia(mes_atual)),
        )
        agenda_por_mes = {linha["mes"]: linha for linha in cur.fetchall()}

        cur.execute(
            "SELECT COUNT(*) AS n FROM usuarios WHERE tipo_usuario = 'dentista' AND ativo"
        )
        dentistas = cur.fetchone()["n"]

        cur.execute(
            """
            SELECT COALESCE(SUM(total_devido), 0) AS total_a_receber,
                   COALESCE(SUM(total_vencido), 0) AS total_vencido,
                   COUNT(*) FILTER (WHERE total_vencido > 0) AS pacientes_inadimplentes,
                   COUNT(*) FILTER (WHERE total_devido > 0) AS pacientes_com_pendencia
            FROM vw_pendencias_por_paciente
            """
        )
        carteira = cur.fetchone()

        cur.execute(
            """
            SELECT id, nome, telefone, total_devido, total_vencido, debitos_vencidos
            FROM vw_pendencias_por_paciente
            WHERE total_vencido > 0
            ORDER BY total_vencido DESC, nome
            LIMIT 5
            """
        )
        maiores_pendencias = cur.fetchall()

        cur.execute(
            """
            SELECT data_indicador AS data, receita_dia, taxa_ocupacao,
                   inadimplencia_percentual
            FROM indicadores_desempenho
            WHERE data_indicador >= CURRENT_DATE - 90
            ORDER BY data_indicador
            """
        )
        historico = cur.fetchall()

    serie: List[Dict[str, Any]] = []
    for i in range(meses):
        mes = somar_meses(primeiro_mes, i)
        receita = receita_por_mes.get(mes, {})
        agenda = agenda_por_mes.get(mes, {})
        capacidade = capacidade_agenda(mes, _ultimo_dia(mes), config, dentistas)
        valor_receita = receita.get("receita") or Decimal("0")
        meta = metas.get(mes)
        serie.append(
            {
                "mes": mes.strftime("%Y-%m"),
                "receita": valor_receita,
                "receita_parcelas": receita.get("receita_parcelas") or Decimal("0"),
                "receita_permuta": receita.get("receita_permuta") or Decimal("0"),
                "pagamentos": receita.get("pagamentos") or 0,
                "meta": meta,
                "percentual_meta": _percentual(valor_receita, meta) if meta else None,
                "agendamentos": agenda.get("ocupados") or 0,
                "realizados": agenda.get("realizados") or 0,
                "cancelados": agenda.get("cancelados") or 0,
                "faltas": agenda.get("faltas") or 0,
                "capacidade": capacidade,
                "taxa_ocupacao": _percentual(agenda.get("ocupados") or 0, capacidade),
            }
        )

    atual = serie[-1]
    dias_no_mes = calendar.monthrange(hoje.year, hoje.month)[1]
    # Projeção linear: o ritmo de receita até hoje, estendido ao mês inteiro.
    projecao = (atual["receita"] * dias_no_mes / hoje.day).quantize(Decimal("0.01"))

    return serialize_record(
        {
            "referencia": hoje,
            "mes_atual": {
                **atual,
                "projecao": projecao,
                "percentual_projecao": _percentual(projecao, atual["meta"])
                if atual["meta"]
                else None,
                "falta_para_meta": max(atual["meta"] - atual["receita"], Decimal("0"))
                if atual["meta"]
                else None,
            },
            "serie_mensal": serie,
            "inadimplencia": {
                **carteira,
                "percentual": _percentual(
                    carteira["total_vencido"], carteira["total_a_receber"]
                ),
            },
            "maiores_pendencias": maiores_pendencias,
            "historico_diario": historico,
            "parametros_agenda": {
                "dentistas_ativos": dentistas,
                "hora_inicio": config["AGENDA_HORA_INICIO"],
                "hora_fim": config["AGENDA_HORA_FIM"],
                "duracao_consulta_min": config["AGENDA_DURACAO_CONSULTA_MIN"],
                "dias_semana": sorted(config["AGENDA_DIAS_SEMANA"]),
            },
        }
    )


def registrar_indicadores_do_dia(dsn: str, config: Dict[str, Any]) -> Dict[str, Any]:
    """Grava (ou atualiza) a linha de hoje em `indicadores_desempenho`.

    Chamada pela rotina diária. A inadimplência de um dia passado não pode ser
    reconstruída depois — o saldo muda —, então o histórico só existe se esta
    fotografia for tirada todo dia.
    """
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            "SELECT COUNT(*) AS n FROM usuarios WHERE tipo_usuario = 'dentista' AND ativo"
        )
        dentistas = cur.fetchone()["n"]
        cur.execute("SELECT CURRENT_DATE AS hoje")
        hoje = cur.fetchone()["hoje"]
        capacidade = capacidade_agenda(hoje, hoje, config, dentistas)

        cur.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM pacientes WHERE ativo) AS total_pacientes,
                (SELECT COUNT(*) FROM pacientes WHERE data_criacao::date = CURRENT_DATE) AS pacientes_novos,
                (SELECT COUNT(*) FROM agendamentos
                  WHERE data_agendamento = CURRENT_DATE AND status <> 'cancelado') AS total_agendamentos,
                (SELECT COUNT(*) FROM agendamentos
                  WHERE data_agendamento = CURRENT_DATE AND status = 'confirmado') AS agendamentos_confirmados,
                (SELECT COUNT(*) FROM agendamentos
                  WHERE data_agendamento = CURRENT_DATE AND status = 'realizado') AS agendamentos_realizados,
                (SELECT receita_dia FROM vw_resumo_financeiro_diario) AS receita_dia,
                (SELECT COALESCE(SUM(total_devido), 0) FROM vw_pendencias_por_paciente) AS total_devido,
                (SELECT COALESCE(SUM(total_vencido), 0) FROM vw_pendencias_por_paciente) AS total_vencido
            """
        )
        dados = cur.fetchone()
        taxa_ocupacao = _percentual(dados["total_agendamentos"], capacidade) or Decimal("0")
        inadimplencia = _percentual(dados["total_vencido"], dados["total_devido"]) or Decimal("0")

        cur.execute(
            """
            INSERT INTO indicadores_desempenho (
                data_indicador, total_pacientes, pacientes_novos, total_agendamentos,
                agendamentos_confirmados, agendamentos_realizados, taxa_ocupacao,
                receita_dia, inadimplencia_percentual
            )
            VALUES (CURRENT_DATE, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (data_indicador) DO UPDATE SET
                total_pacientes = EXCLUDED.total_pacientes,
                pacientes_novos = EXCLUDED.pacientes_novos,
                total_agendamentos = EXCLUDED.total_agendamentos,
                agendamentos_confirmados = EXCLUDED.agendamentos_confirmados,
                agendamentos_realizados = EXCLUDED.agendamentos_realizados,
                taxa_ocupacao = EXCLUDED.taxa_ocupacao,
                receita_dia = EXCLUDED.receita_dia,
                inadimplencia_percentual = EXCLUDED.inadimplencia_percentual
            RETURNING *
            """,
            (
                dados["total_pacientes"],
                dados["pacientes_novos"],
                dados["total_agendamentos"],
                dados["agendamentos_confirmados"],
                dados["agendamentos_realizados"],
                taxa_ocupacao,
                dados["receita_dia"],
                inadimplencia,
            ),
        )
        linha = cur.fetchone()

    return serialize_record(linha)


# ── Metas ─────────────────────────────────────────────────────────────────────


def _mes(valor: Any) -> date:
    """Aceita 'AAAA-MM' (ou uma data) e devolve o dia 1 do mês."""
    try:
        return date.fromisoformat(f"{str(valor)[:7]}-01")
    except ValueError as exc:
        raise ValidationError("Mês inválido — use o formato AAAA-MM") from exc


def listar_metas(dsn: str, ano: Optional[int] = None) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        query = """
            SELECT m.id, to_char(m.mes, 'YYYY-MM') AS mes, m.valor_meta, m.observacao,
                   u.nome AS definido_por_nome, m.data_atualizacao,
                   (SELECT COALESCE(SUM(valor_pagamento), 0) FROM pagamentos
                     WHERE date_trunc('month', data_pagamento) = m.mes) AS realizado
            FROM metas_financeiras m
            LEFT JOIN usuarios u ON u.id = m.definido_por
        """
        params: List[Any] = []
        if ano:
            query += " WHERE EXTRACT(YEAR FROM m.mes) = %s"
            params.append(ano)
        query += " ORDER BY m.mes DESC"
        cur.execute(query, params)
        metas = cur.fetchall()
    return serialize_record({"metas": metas})


def definir_meta(
    dsn: str, mes: str, dados: Dict[str, Any], usuario_id: Optional[int]
) -> Dict[str, Any]:
    """Cria ou substitui a meta de receita do mês."""
    primeiro_dia = _mes(mes)
    try:
        valor = Decimal(str(dados.get("valor_meta")))
    except (InvalidOperation, ValueError) as exc:
        raise ValidationError("Informe o valor da meta") from exc
    if not valor.is_finite() or valor <= 0:
        raise ValidationError("A meta deve ser maior que zero")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            """
            INSERT INTO metas_financeiras (mes, valor_meta, observacao, definido_por)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (mes) DO UPDATE SET
                valor_meta = EXCLUDED.valor_meta,
                observacao = EXCLUDED.observacao,
                definido_por = EXCLUDED.definido_por
            RETURNING id, to_char(mes, 'YYYY-MM') AS mes, valor_meta, observacao
            """,
            (primeiro_dia, valor.quantize(Decimal("0.01")), dados.get("observacao"), usuario_id),
        )
        meta = cur.fetchone()

    return {"mensagem": "Meta salva", "meta": serialize_record(meta)}


def remover_meta(dsn: str, mes: str) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor()
        cur.execute("DELETE FROM metas_financeiras WHERE mes = %s", (_mes(mes),))
        if cur.rowcount == 0:
            raise NotFoundError("Não há meta para este mês")
    return {"mensagem": "Meta removida"}
