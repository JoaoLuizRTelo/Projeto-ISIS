from __future__ import annotations

from typing import Any, Dict

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..utils.serializers import serialize_record


def indicadores_hoje(dsn: str) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            """
            SELECT * FROM indicadores_desempenho
            WHERE data_indicador = CURRENT_DATE
            """
        )
        indicador = cur.fetchone()

        if not indicador:
            cur.execute(
                """
                SELECT 
                    COUNT(DISTINCT p.id) as total_pacientes,
                    COALESCE(SUM(CASE WHEN p.data_criacao::date = CURRENT_DATE THEN 1 ELSE 0 END), 0) as pacientes_novos,
                    COUNT(DISTINCT a.id) as agendamentos_hoje,
                    COUNT(DISTINCT CASE WHEN a.data_agendamento = CURRENT_DATE AND a.status = 'confirmado' THEN a.id END) as confirmados
                FROM pacientes p
                CROSS JOIN agendamentos a
                """
            )
            indicador = cur.fetchone()

    return serialize_record({"indicador": indicador})
