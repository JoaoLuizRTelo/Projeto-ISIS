"""Relatórios gerenciais filtráveis.

Dois relatórios, com os filtros prometidos nos requisitos: período, situação do
débito, método de recebimento e tipo de procedimento.

- Recebimentos: `pagamentos` (a mesma fonte da receita do painel). O
  procedimento de um pagamento de parcela é o do débito que originou o acordo.
- Débitos: `debitos`, pela data de criação.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any, Dict, List, Optional

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ValidationError
from ..utils.serializers import serialize_record

STATUS_DEBITO = ("aberto", "parcialmente_pago", "pago", "vencido", "parcelado")
ORIGENS = ("debito", "entrada", "parcela", "avulso")
LIMITE_DIAS = 3 * 366


def _periodo(inicio: Any, fim: Any) -> tuple[date, date]:
    try:
        data_inicio = date.fromisoformat(str(inicio)[:10])
        data_fim = date.fromisoformat(str(fim)[:10])
    except (TypeError, ValueError) as exc:
        raise ValidationError("Informe o período (início e fim) no formato AAAA-MM-DD") from exc
    if data_fim < data_inicio:
        raise ValidationError("A data final é anterior à inicial")
    if (data_fim - data_inicio).days > LIMITE_DIAS:
        raise ValidationError("O período máximo do relatório é de 3 anos")
    return data_inicio, data_fim


def _inteiro(valor: Any, campo: str) -> Optional[int]:
    if valor in (None, ""):
        return None
    try:
        return int(valor)
    except (TypeError, ValueError) as exc:
        raise ValidationError(f"Filtro inválido: {campo}") from exc


def relatorio_recebimentos(dsn: str, filtros: Dict[str, Any]) -> Dict[str, Any]:
    inicio, fim = _periodo(filtros.get("inicio"), filtros.get("fim"))
    forma_id = _inteiro(filtros.get("forma_pagamento_id"), "forma de pagamento")
    procedimento_id = _inteiro(filtros.get("procedimento_id"), "procedimento")
    origem = filtros.get("origem") or None
    if origem and origem not in ORIGENS:
        raise ValidationError(f"Origem inválida. Use: {', '.join(ORIGENS)}")

    query = """
        WITH base AS (
            SELECT pg.id, pg.data_pagamento, pg.valor_pagamento, pg.is_permuta,
                   pg.observacoes, pg.paciente_id, pac.nome AS paciente_nome,
                   pg.forma_pagamento_id,
                   COALESCE(fp.nome, pg.tipo_pagamento::text) AS forma_pagamento,
                   CASE
                       WHEN pg.parcela_id IS NOT NULL THEN 'parcela'
                       WHEN pg.parcelamento_id IS NOT NULL THEN 'entrada'
                       WHEN pg.debito_id IS NOT NULL THEN 'debito'
                       ELSE 'avulso'
                   END AS origem,
                   COALESCE(d.procedimento_id, dp.procedimento_id) AS procedimento_id,
                   u.nome AS recebido_por
            FROM pagamentos pg
            JOIN pacientes pac ON pac.id = pg.paciente_id
            LEFT JOIN formaspagamentos fp ON fp.id = pg.forma_pagamento_id
            LEFT JOIN debitos d ON d.id = pg.debito_id
            LEFT JOIN parcelamentos pm ON pm.id = pg.parcelamento_id
            LEFT JOIN debitos dp ON dp.id = pm.debito_id
            LEFT JOIN usuarios u ON u.id = pg.recebido_por
            WHERE pg.data_pagamento BETWEEN %(inicio)s AND %(fim)s
        )
        SELECT b.*, pr.nome AS procedimento
        FROM base b
        LEFT JOIN procedimentos pr ON pr.id = b.procedimento_id
        WHERE (%(forma)s::int IS NULL OR b.forma_pagamento_id = %(forma)s)
          AND (%(procedimento)s::int IS NULL OR b.procedimento_id = %(procedimento)s)
          AND (%(origem)s::text IS NULL OR b.origem = %(origem)s)
        ORDER BY b.data_pagamento DESC, b.id DESC
    """
    params = {
        "inicio": inicio,
        "fim": fim,
        "forma": forma_id,
        "procedimento": procedimento_id,
        "origem": origem,
    }

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(query, params)
        linhas = cur.fetchall()

    total = sum((Decimal(str(l["valor_pagamento"])) for l in linhas), Decimal("0"))
    return serialize_record(
        {
            "periodo": {"inicio": inicio, "fim": fim},
            "linhas": linhas,
            "resumo": {
                "quantidade": len(linhas),
                "total": total,
                "por_forma": _agrupar(linhas, "forma_pagamento", "valor_pagamento"),
                "por_origem": _agrupar(linhas, "origem", "valor_pagamento"),
                "por_procedimento": _agrupar(linhas, "procedimento", "valor_pagamento"),
            },
        }
    )


def relatorio_debitos(dsn: str, filtros: Dict[str, Any]) -> Dict[str, Any]:
    inicio, fim = _periodo(filtros.get("inicio"), filtros.get("fim"))
    procedimento_id = _inteiro(filtros.get("procedimento_id"), "procedimento")
    status = filtros.get("status") or None
    if status and status not in STATUS_DEBITO:
        raise ValidationError(f"Situação inválida. Use: {', '.join(STATUS_DEBITO)}")

    query = """
        SELECT d.id, d.data_criacao, d.data_vencimento, d.descricao, d.valor_total,
               d.saldo_devedor, d.status::text AS status, d.paciente_id,
               pac.nome AS paciente_nome, pr.nome AS procedimento,
               (d.status IN ('aberto', 'parcialmente_pago', 'vencido')
                AND d.data_vencimento < CURRENT_DATE) AS em_atraso
        FROM debitos d
        JOIN pacientes pac ON pac.id = d.paciente_id
        LEFT JOIN procedimentos pr ON pr.id = d.procedimento_id
        WHERE d.data_criacao BETWEEN %(inicio)s AND %(fim)s
          AND (%(status)s::text IS NULL OR d.status::text = %(status)s)
          AND (%(procedimento)s::int IS NULL OR d.procedimento_id = %(procedimento)s)
        ORDER BY d.data_criacao DESC, d.id DESC
    """
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            query,
            {"inicio": inicio, "fim": fim, "status": status, "procedimento": procedimento_id},
        )
        linhas = cur.fetchall()

    return serialize_record(
        {
            "periodo": {"inicio": inicio, "fim": fim},
            "linhas": linhas,
            "resumo": {
                "quantidade": len(linhas),
                "valor_total": sum(
                    (Decimal(str(l["valor_total"])) for l in linhas), Decimal("0")
                ),
                "saldo_devedor": sum(
                    (Decimal(str(l["saldo_devedor"])) for l in linhas), Decimal("0")
                ),
                "por_status": _agrupar(linhas, "status", "valor_total"),
                "por_procedimento": _agrupar(linhas, "procedimento", "valor_total"),
            },
        }
    )


def _agrupar(linhas: List[Dict[str, Any]], chave: str, valor: str) -> List[Dict[str, Any]]:
    grupos: Dict[str, Dict[str, Any]] = {}
    for linha in linhas:
        nome = linha.get(chave) or "Não informado"
        grupo = grupos.setdefault(nome, {"nome": nome, "quantidade": 0, "total": Decimal("0")})
        grupo["quantidade"] += 1
        grupo["total"] += Decimal(str(linha[valor]))
    return sorted(grupos.values(), key=lambda g: g["total"], reverse=True)
