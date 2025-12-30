from __future__ import annotations

from datetime import date, time
from typing import Any, Dict, List

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ConflictError, ValidationError
from ..utils.serializers import serialize_record


def _serialize_agendamento(agendamento: dict) -> dict:
    """
    DEPRECATED: Usar serialize_record() do utils/serializers.py em vez disso.
    Mantido para compatibilidade.
    """
    return serialize_record(agendamento)


def list_agendamentos(dsn: str, filtros: Dict[str, Any]) -> Dict[str, List[dict]]:
    data = filtros.get("data")
    dentista_id = filtros.get("dentista_id")
    status = filtros.get("status")

    query = [
        """
        SELECT a.*, p.nome as paciente_nome, u.nome as dentista_nome
        FROM agendamentos a
        JOIN pacientes p ON p.id = a.paciente_id
        JOIN usuarios u ON u.id = a.dentista_id
        WHERE 1=1
        """
    ]
    params: List[Any] = []

    if data:
        query.append(" AND a.data_agendamento = %s")
        params.append(data)
    if dentista_id:
        query.append(" AND a.dentista_id = %s")
        params.append(dentista_id)
    if status:
        query.append(" AND a.status = %s")
        params.append(status)

    query.append(" ORDER BY a.data_agendamento, a.hora_agendamento")
    sql = "".join(query)

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(sql, params)
        agendamentos = cur.fetchall()

    # Serializa cada agendamento para evitar erro JSON
    agendamentos_serializados = [_serialize_agendamento(ag) for ag in agendamentos]

    return serialize_record({"agendamentos": agendamentos_serializados})


def create_agendamento(dsn: str, dados: Dict[str, Any]) -> Dict[str, Any]:
    required = ["paciente_id", "dentista_id", "data_agendamento", "hora_agendamento"]
    if not all(field in dados for field in required):
        raise ValidationError("Campos obrigatórios faltando")

    with get_connection(dsn) as conn:
        cur = conn.cursor()
        try:
            cur.execute(
                """
                INSERT INTO agendamentos (paciente_id, dentista_id, data_agendamento, hora_agendamento, tipo_consulta)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING id, data_agendamento, hora_agendamento
                """,
                (
                    dados["paciente_id"],
                    dados["dentista_id"],
                    dados["data_agendamento"],
                    dados["hora_agendamento"],
                    dados.get("tipo_consulta", "Consulta"),
                ),
            )
            agendamento = cur.fetchone()
        except Exception as exc:
            # psycopg2 raises IntegrityError for unique constraint violations
            raise ConflictError("Horário já agendado para este dentista") from exc

    return {
        "mensagem": "Agendamento criado com sucesso",
        "agendamento": serialize_record(
            {
                "id": agendamento[0],
                "data": agendamento[1],
                "hora": agendamento[2],
            }
        ),
    }
