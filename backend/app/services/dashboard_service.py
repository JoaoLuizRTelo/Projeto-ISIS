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
            SELECT
                (SELECT COUNT(*) FROM pacientes) AS total_pacientes,
                (SELECT COUNT(*) FROM pacientes WHERE data_criacao::date = CURRENT_DATE) AS pacientes_novos,
                (SELECT COUNT(*) FROM agendamentos WHERE data_agendamento = CURRENT_DATE) AS agendamentos_hoje,
                (SELECT COUNT(*) FROM agendamentos WHERE data_agendamento = CURRENT_DATE AND status = 'confirmado') AS confirmados,
                (SELECT COALESCE(SUM(saldo_devedor), 0) FROM debitos WHERE saldo_devedor > 0) AS total_devido,
                (SELECT COALESCE(SUM(valor_pagamento), 0) FROM pagamentos WHERE data_pagamento = CURRENT_DATE) AS receita_dia
            """
        )
        indicador = cur.fetchone()

    return serialize_record({"indicador": indicador})
