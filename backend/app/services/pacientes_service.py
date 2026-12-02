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
    situacao: str = "ativos",
) -> Dict[str, Any]:
    offset = (page - 1) * limit

    filtro_situacao = {
        "ativos": "ativo = TRUE",
        "inativos": "ativo = FALSE",
        "todos": "TRUE",
    }
    if situacao not in filtro_situacao:
        raise ValidationError("Situação inválida. Use: ativos, inativos ou todos")

    # Construir WHERE clause dinamicamente
    where_clauses = [filtro_situacao[situacao]]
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
            SELECT id, nome, cpf, email, telefone, cidade, data_primeiro_atendimento,
                   ativo, data_inativacao, data_anonimizacao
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


def get_paciente(
    dsn: str, paciente_id: int, incluir_historico: bool = True
) -> Dict[str, Any]:
    """Ficha do paciente. Com `incluir_historico=False` (perfil secretária) a
    chave `historico` nem aparece na resposta: o prontuário é só da equipe
    clínica."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("SELECT * FROM pacientes WHERE id = %s", (paciente_id,))
        paciente = cur.fetchone()
        if not paciente:
            raise NotFoundError("Paciente não encontrado")

        historico = None
        if incluir_historico:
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

    ficha: Dict[str, Any] = {
        "paciente": paciente,
        "debitos": debitos,
        "valor_total_debito": valor_total_debito,
        "agendamentos": agendamentos,
    }
    if incluir_historico:
        ficha["historico"] = historico
    return serialize_record(ficha)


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


def inativar_paciente(
    dsn: str, paciente_id: int, dados: Dict[str, Any]
) -> Dict[str, Any]:
    """Tira o paciente das listas sem apagar nada (prontuário e financeiro ficam).

    Débito em aberto não impede: a cobrança continua. Agendamento futuro
    impede, porque o horário ficaria preso a um cadastro que ninguém vê.
    """
    motivo = (dados.get("motivo") or "").strip()
    if not motivo:
        raise ValidationError("Informe o motivo da inativação")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("SELECT id, ativo FROM pacientes WHERE id = %s FOR UPDATE", (paciente_id,))
        paciente = cur.fetchone()
        if not paciente:
            raise NotFoundError("Paciente não encontrado")
        if not paciente["ativo"]:
            raise ConflictError("O paciente já está inativo")

        cur.execute(
            """
            SELECT COUNT(*) AS n FROM agendamentos
            WHERE paciente_id = %s AND data_agendamento >= CURRENT_DATE
              AND status IN ('pendente', 'confirmado')
            """,
            (paciente_id,),
        )
        futuros = cur.fetchone()["n"]
        if futuros:
            raise ConflictError(
                f"O paciente tem {futuros} agendamento(s) futuro(s). Cancele antes de inativar."
            )

        cur.execute(
            """
            UPDATE pacientes
            SET ativo = FALSE, data_inativacao = CURRENT_TIMESTAMP, motivo_inativacao = %s
            WHERE id = %s
            RETURNING id, nome, ativo, data_inativacao, motivo_inativacao
            """,
            (motivo, paciente_id),
        )
        resultado = cur.fetchone()

    return {"mensagem": "Paciente inativado", "paciente": serialize_record(resultado)}


def reativar_paciente(dsn: str, paciente_id: int) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            "SELECT id, ativo, data_anonimizacao FROM pacientes WHERE id = %s FOR UPDATE",
            (paciente_id,),
        )
        paciente = cur.fetchone()
        if not paciente:
            raise NotFoundError("Paciente não encontrado")
        if paciente["data_anonimizacao"]:
            raise ConflictError("Paciente anonimizado não pode ser reativado")
        if paciente["ativo"]:
            raise ConflictError("O paciente já está ativo")

        cur.execute(
            """
            UPDATE pacientes
            SET ativo = TRUE, data_inativacao = NULL, motivo_inativacao = NULL
            WHERE id = %s
            RETURNING id, nome, ativo
            """,
            (paciente_id,),
        )
        resultado = cur.fetchone()

    return {"mensagem": "Paciente reativado", "paciente": serialize_record(resultado)}
