from __future__ import annotations

from typing import Any, Dict, List

from psycopg2 import IntegrityError
from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ConflictError, NotFoundError, ValidationError


def list_pacientes(dsn: str, page: int, limit: int) -> Dict[str, Any]:
    offset = (page - 1) * limit
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("SELECT COUNT(*) as total FROM pacientes WHERE ativo = TRUE")
        total = cur.fetchone()["total"]

        cur.execute(
            """
            SELECT id, nome, cpf, email, telefone, cidade, data_primeiro_atendimento
            FROM pacientes
            WHERE ativo = TRUE
            ORDER BY data_criacao DESC
            LIMIT %s OFFSET %s
            """,
            (limit, offset),
        )
        pacientes = cur.fetchall()

    return {"pacientes": pacientes, "total": total, "pagina": page, "limit": limit}


def get_paciente(dsn: str, paciente_id: int) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("SELECT * FROM pacientes WHERE id = %s", (paciente_id,))
        paciente = cur.fetchone()
        if not paciente:
            raise NotFoundError("Paciente não encontrado")

        cur.execute(
            """
            SELECT * FROM historico_clinico
            WHERE paciente_id = %s
            ORDER BY data_consulta DESC
            """,
            (paciente_id,),
        )
        historico = cur.fetchall()

        cur.execute(
            """
            SELECT * FROM debitos
            WHERE paciente_id = %s AND status != 'pago'
            ORDER BY data_vencimento DESC
            """,
            (paciente_id,),
        )
        debitos = cur.fetchall()

        cur.execute(
            """
            SELECT a.*, u.nome as dentista_nome
            FROM agendamentos a
            JOIN usuarios u ON u.id = a.dentista_id
            WHERE a.paciente_id = %s
            ORDER BY a.data_agendamento DESC
            LIMIT 5
            """,
            (paciente_id,),
        )
        agendamentos = cur.fetchall()

    return {
        "paciente": paciente,
        "historico": historico,
        "debitos": debitos,
        "agendamentos": agendamentos,
    }


def create_paciente(dsn: str, dados: Dict[str, Any]) -> Dict[str, Any]:
    required = ["nome", "cpf", "data_nascimento"]
    if not all(field in dados for field in required):
        raise ValidationError("Campos obrigatórios: nome, cpf, data_nascimento")

    with get_connection(dsn) as conn:
        cur = conn.cursor()
        try:
            cur.execute(
                """
                INSERT INTO pacientes (nome, cpf, data_nascimento, genero, email, telefone, endereco, cidade, estado, cep, profissao)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id, nome, cpf, email
                """,
                (
                    dados["nome"],
                    dados["cpf"],
                    dados["data_nascimento"],
                    dados.get("genero"),
                    dados.get("email"),
                    dados.get("telefone"),
                    dados.get("endereco"),
                    dados.get("cidade"),
                    dados.get("estado"),
                    dados.get("cep"),
                    dados.get("profissao"),
                ),
            )
            paciente = cur.fetchone()
        except IntegrityError as exc:
            raise ConflictError("CPF já cadastrado") from exc

    return {
        "mensagem": "Paciente criado com sucesso",
        "paciente": {
            "id": paciente[0],
            "nome": paciente[1],
            "cpf": paciente[2],
            "email": paciente[3],
        },
    }


def update_paciente(
    dsn: str, paciente_id: int, dados: Dict[str, Any]
) -> Dict[str, Any]:
    if not dados:
        raise ValidationError("Nenhum campo para atualizar")

    campos: List[str] = []
    valores: List[Any] = []
    for chave, valor in dados.items():
        if valor is not None:
            campos.append(f"{chave} = %s")
            valores.append(valor)

    if not campos:
        raise ValidationError("Nenhum campo para atualizar")

    valores.append(paciente_id)

    with get_connection(dsn) as conn:
        cur = conn.cursor()
        cur.execute(
            f"""
            UPDATE pacientes
            SET {', '.join(campos)}, data_atualizacao = CURRENT_TIMESTAMP
            WHERE id = %s
            RETURNING id, nome, email
            """,
            valores,
        )
        paciente = cur.fetchone()
        if not paciente:
            raise NotFoundError("Paciente não encontrado")

    return {
        "mensagem": "Paciente atualizado com sucesso",
        "paciente": {"id": paciente[0], "nome": paciente[1], "email": paciente[2]},
    }
