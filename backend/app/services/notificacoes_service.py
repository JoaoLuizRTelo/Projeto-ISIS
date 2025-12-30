from __future__ import annotations

from typing import Dict, List

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..utils.serializers import serialize_record


def listar_notificacoes(
    dsn: str, usuario_id: int, apenas_nao_lidas: bool
) -> Dict[str, List[dict]]:
    query = "SELECT * FROM notificacoes WHERE usuario_id = %s"
    params = [usuario_id]
    if apenas_nao_lidas:
        query += " AND lida = FALSE"
    query += " ORDER BY data_criacao DESC LIMIT 20"

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(query, params)
        notificacoes = cur.fetchall()

    return serialize_record({"notificacoes": notificacoes})
