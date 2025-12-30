from __future__ import annotations

from typing import Any, Dict, List

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ValidationError
from ..utils.serializers import serialize_record


def list_debitos_por_paciente(dsn: str, paciente_id: int) -> Dict[str, List[dict]]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            """
            SELECT d.*, u.nome as criado_por_nome
            FROM debitos d
            LEFT JOIN usuarios u ON u.id = d.criado_por
            WHERE d.paciente_id = %s
            ORDER BY d.data_vencimento DESC
            """,
            (paciente_id,),
        )
        debitos = cur.fetchall()

    return serialize_record({"debitos": debitos})


def create_debito(
    dsn: str, dados: Dict[str, Any], usuario_id: int | None
) -> Dict[str, Any]:
    required = ["paciente_id", "descricao", "valor_total", "data_vencimento"]
    if not all(field in dados for field in required):
        raise ValidationError("Campos obrigatórios faltando")

    with get_connection(dsn) as conn:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO debitos (paciente_id, descricao, valor_total, saldo_devedor, data_vencimento, criado_por)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING id, valor_total, data_vencimento
            """,
            (
                dados["paciente_id"],
                dados["descricao"],
                dados["valor_total"],
                dados["valor_total"],
                dados["data_vencimento"],
                usuario_id,
            ),
        )
        debito = cur.fetchone()

    return {
        "mensagem": "Débito criado com sucesso",
        "debito": serialize_record(
            {
                "id": debito[0],
                "valor": debito[1],
                "data_vencimento": debito[2],
            }
        ),
    }
