from __future__ import annotations

from datetime import date, time
from typing import Any, Dict, List

import psycopg2.errors
from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ConflictError, ValidationError
from ..utils.serializers import serialize_record
from . import notificacoes_service


def _formatar_hora(valor: Any) -> str:
    """HH:MM, aceitando time ou string."""
    if valor is None:
        return "—"
    if isinstance(valor, str):
        return valor[:5]
    return valor.strftime("%H:%M")


def _serialize_agendamento(agendamento: dict) -> dict:
    """
    DEPRECATED: Usar serialize_record() do utils/serializers.py em vez disso.
    Mantido para compatibilidade.
    """
    return serialize_record(agendamento)


def list_agendamentos(dsn: str, filtros: Dict[str, Any]) -> Dict[str, List[dict]]:
    data = filtros.get("data")
    data_inicio = filtros.get("data_inicio")
    data_fim = filtros.get("data_fim")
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
    elif data_inicio and data_fim:
        query.append(" AND a.data_agendamento >= %s AND a.data_agendamento <= %s")
        params.append(data_inicio)
        params.append(data_fim)
    elif data_inicio:
        query.append(" AND a.data_agendamento >= %s")
        params.append(data_inicio)
    elif data_fim:
        query.append(" AND a.data_agendamento <= %s")
        params.append(data_fim)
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


def create_agendamento(
    dsn: str, dados: Dict[str, Any], usuario_id: int | None = None
) -> Dict[str, Any]:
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
        except psycopg2.errors.UniqueViolation as exc:
            raise ConflictError("Horário já agendado para este dentista") from exc

        # Avisa o dentista da nova consulta (a menos que ele mesmo a tenha criado).
        dentista_id = int(dados["dentista_id"])
        if dentista_id != usuario_id:
            cur.execute(
                "SELECT nome FROM pacientes WHERE id = %s", (dados["paciente_id"],)
            )
            paciente = cur.fetchone()
            paciente_nome = paciente[0] if paciente else "Paciente"

            notificacoes_service.criar_notificacao(
                cur,
                dentista_id,
                notificacoes_service.TIPO_AGENDAMENTO_CRIADO,
                f"Nova consulta agendada — {paciente_nome}",
                (
                    f"{dados.get('tipo_consulta', 'Consulta')} em "
                    f"{notificacoes_service.formatar_data(agendamento[1])} às "
                    f"{_formatar_hora(agendamento[2])}."
                ),
                notificacoes_service.PRIORIDADE_NORMAL,
            )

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


def update_agendamento(
    dsn: str, agendamento_id: int, dados: Dict[str, Any]
) -> Dict[str, Any]:
    """Atualiza um agendamento existente."""
    campos_permitidos = [
        "paciente_id",
        "data_agendamento",
        "hora_agendamento",
        "tipo_consulta",
        "status",
    ]
    updates = []
    params: List[Any] = []

    for campo in campos_permitidos:
        if campo in dados:
            updates.append(f"{campo} = %s")
            params.append(dados[campo])

    if not updates:
        raise ValidationError("Nenhum campo para atualizar")

    params.append(agendamento_id)

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # Verifica se o agendamento existe
        cur.execute("SELECT id FROM agendamentos WHERE id = %s", (agendamento_id,))
        if not cur.fetchone():
            raise ValidationError("Agendamento não encontrado")

        sql = f"UPDATE agendamentos SET {', '.join(updates)} WHERE id = %s RETURNING *"
        try:
            cur.execute(sql, params)
        except psycopg2.errors.UniqueViolation as exc:
            # Remarcar para um horário ocupado, ou reabrir uma consulta
            # cancelada cujo horário já foi reaproveitado.
            raise ConflictError("Horário já agendado para este dentista") from exc
        agendamento = cur.fetchone()

        # Busca dados completos com joins
        cur.execute(
            """
            SELECT a.*, p.nome as paciente_nome, u.nome as dentista_nome
            FROM agendamentos a
            JOIN pacientes p ON p.id = a.paciente_id
            JOIN usuarios u ON u.id = a.dentista_id
            WHERE a.id = %s
            """,
            (agendamento_id,),
        )
        agendamento_completo = cur.fetchone()

    return {
        "mensagem": "Agendamento atualizado com sucesso",
        "agendamento": _serialize_agendamento(agendamento_completo),
    }


def cancel_agendamento(
    dsn: str,
    agendamento_id: int,
    motivo_cancelamento: str = "",
    usuario_id: int | None = None,
) -> Dict[str, Any]:
    """Cancela um agendamento."""
    if not motivo_cancelamento:
        raise ValidationError("Informe o motivo do cancelamento")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute(
            """
            SELECT a.id, a.status, a.dentista_id, a.data_agendamento,
                   a.hora_agendamento, p.nome AS paciente_nome
            FROM agendamentos a
            JOIN pacientes p ON p.id = a.paciente_id
            WHERE a.id = %s
            """,
            (agendamento_id,),
        )
        agendamento = cur.fetchone()

        if not agendamento:
            raise ValidationError("Agendamento não encontrado")

        if agendamento["status"] == "cancelado":
            raise ValidationError("Agendamento já está cancelado")

        cur.execute(
            "UPDATE agendamentos SET status = 'cancelado', motivo_cancelamento = %s WHERE id = %s",
            (motivo_cancelamento, agendamento_id),
        )

        titulo = f"Consulta cancelada — {agendamento['paciente_nome']}"
        mensagem = (
            f"{notificacoes_service.formatar_data(agendamento['data_agendamento'])} às "
            f"{_formatar_hora(agendamento['hora_agendamento'])}. "
            f"Motivo: {motivo_cancelamento}"
        )

        # O dentista da consulta precisa saber; a recepção também, para
        # reaproveitar o horário.
        if agendamento["dentista_id"] != usuario_id:
            notificacoes_service.criar_notificacao(
                cur,
                agendamento["dentista_id"],
                notificacoes_service.TIPO_AGENDAMENTO_CANCELADO,
                titulo,
                mensagem,
                notificacoes_service.PRIORIDADE_ALTA,
            )

        notificacoes_service.criar_notificacao_para_perfis(
            cur,
            ("admin", "secretaria"),
            notificacoes_service.TIPO_AGENDAMENTO_CANCELADO,
            titulo,
            mensagem,
            notificacoes_service.PRIORIDADE_ALTA,
            excluir_usuario_id=usuario_id,
        )

    return {"mensagem": "Agendamento cancelado com sucesso"}


def confirm_agendamento(dsn: str, agendamento_id: int) -> Dict[str, Any]:
    """Confirma um agendamento."""
    with get_connection(dsn) as conn:
        cur = conn.cursor()

        cur.execute(
            "SELECT id, status FROM agendamentos WHERE id = %s", (agendamento_id,)
        )
        agendamento = cur.fetchone()

        if not agendamento:
            raise ValidationError("Agendamento não encontrado")

        # `confirmado`/`data_confirmacao` (Fig. 4) registram que o paciente
        # confirmou presença e quando; o estado corrente continua em `status`.
        cur.execute(
            """
            UPDATE agendamentos
            SET status = 'confirmado', confirmado = TRUE,
                data_confirmacao = COALESCE(data_confirmacao, CURRENT_TIMESTAMP)
            WHERE id = %s
            """,
            (agendamento_id,),
        )

    return {"mensagem": "Agendamento confirmado com sucesso"}


def complete_agendamento(dsn: str, agendamento_id: int) -> Dict[str, Any]:
    """Marca um agendamento como realizado."""
    with get_connection(dsn) as conn:
        cur = conn.cursor()

        cur.execute(
            "SELECT id, status FROM agendamentos WHERE id = %s", (agendamento_id,)
        )
        agendamento = cur.fetchone()

        if not agendamento:
            raise ValidationError("Agendamento não encontrado")

        cur.execute(
            "UPDATE agendamentos SET status = 'realizado' WHERE id = %s",
            (agendamento_id,),
        )

    return {"mensagem": "Agendamento marcado como realizado"}
