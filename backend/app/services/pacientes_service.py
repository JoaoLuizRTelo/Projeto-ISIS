from __future__ import annotations

from typing import Any, Dict, List

from psycopg2 import IntegrityError
from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ConflictError, NotFoundError, ValidationError
from ..utils.serializers import serialize_record
from . import debitos_service


def list_pacientes(
    dsn: str,
    page: int,
    limit: int,
    paciente_id: int | None = None,
    nome: str | None = None,
    cpf: str | None = None,
) -> Dict[str, Any]:
    offset = (page - 1) * limit

    # Construir WHERE clause dinamicamente
    where_clauses = ["ativo = TRUE"]
    params: List[Any] = []

    if paciente_id is not None:
        where_clauses.append("id = %s")
        params.append(paciente_id)

    if nome:
        where_clauses.append("nome ILIKE %s")
        params.append(f"%{nome}%")

    if cpf:
        where_clauses.append("cpf LIKE %s")
        params.append(f"%{cpf}%")

    where_sql = " AND ".join(where_clauses)

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # Count total com filtros
        cur.execute(
            f"SELECT COUNT(*) as total FROM pacientes WHERE {where_sql}", params
        )
        total = cur.fetchone()["total"]

        # Query principal com filtros
        cur.execute(
            f"""
            SELECT id, nome, cpf, email, telefone, cidade, data_primeiro_atendimento
            FROM pacientes
            WHERE {where_sql}
            ORDER BY nome ASC
            LIMIT %s OFFSET %s
            """,
            params + [limit, offset],
        )
        pacientes = cur.fetchall()

    return serialize_record(
        {"pacientes": pacientes, "total": total, "pagina": page, "limit": limit}
    )


def get_paciente(dsn: str, paciente_id: int) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("SELECT * FROM pacientes WHERE id = %s", (paciente_id,))
        paciente = cur.fetchone()
        if not paciente:
            raise NotFoundError("Paciente não encontrado")

        cur.execute(
            """
            SELECT h.*, u.nome AS dentista_nome
            FROM historico_clinico h
            JOIN usuarios u ON u.id = h.dentista_id
            WHERE h.paciente_id = %s
            ORDER BY h.data_consulta DESC, h.id DESC
            """,
            (paciente_id,),
        )
        historico = cur.fetchall()

        cur.execute(
            """
            SELECT * FROM debitos
            WHERE paciente_id = %s AND status NOT IN ('pago', 'parcelado')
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

        # `valorTotalDebito` da Fig. 4: derivado de SUM(saldo_devedor), sem
        # coluna redundante em `pacientes` (ver debitos_service).
        valor_total_debito = debitos_service.calcular_valor_total_debito(
            cur, paciente_id
        )

    return serialize_record(
        {
            "paciente": paciente,
            "historico": historico,
            "debitos": debitos,
            "valor_total_debito": valor_total_debito,
            "agendamentos": agendamentos,
        }
    )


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
        "paciente": serialize_record(
            {
                "id": paciente[0],
                "nome": paciente[1],
                "cpf": paciente[2],
                "email": paciente[3],
            }
        ),
    }


ALLOWED_PACIENTE_FIELDS = {
    "nome",
    "cpf",
    "data_nascimento",
    "genero",
    "email",
    "telefone",
    "endereco",
    "cidade",
    "estado",
    "cep",
    "rg",
    "profissao",
    "data_primeiro_atendimento",
    "ativo",
}


def update_paciente(
    dsn: str, paciente_id: int, dados: Dict[str, Any]
) -> Dict[str, Any]:
    if not dados:
        raise ValidationError("Nenhum campo para atualizar")

    campos: List[str] = []
    valores: List[Any] = []
    for chave, valor in dados.items():
        if chave in ALLOWED_PACIENTE_FIELDS and valor is not None:
            campos.append(f"{chave} = %s")
            valores.append(valor)

    if not campos:
        raise ValidationError("Nenhum campo válido para atualizar")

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
        "paciente": serialize_record(
            {"id": paciente[0], "nome": paciente[1], "email": paciente[2]}
        ),
    }
