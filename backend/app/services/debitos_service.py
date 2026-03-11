from __future__ import annotations

from typing import Any, Dict, List

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ValidationError
from ..utils.serializers import serialize_record


def list_all_debitos(dsn: str) -> Dict[str, List[dict]]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            """
            SELECT d.*, p.nome as paciente_nome
            FROM debitos d
            LEFT JOIN pacientes p ON p.id = d.paciente_id
            ORDER BY d.data_vencimento DESC
            """
        )
        debitos = cur.fetchall()

    return serialize_record({"debitos": debitos})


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


def update_debito(dsn: str, debito_id: int, dados: Dict[str, Any]) -> Dict[str, Any]:
    allowed = {"descricao", "valor_total", "saldo_devedor", "data_vencimento", "status"}
    campos = [k for k in dados if k in allowed and dados[k] is not None]
    if not campos:
        raise ValidationError("Nenhum campo válido para atualizar")

    from ..errors import NotFoundError

    sets = ", ".join(f"{c} = %s" for c in campos)
    valores = [dados[c] for c in campos] + [debito_id]

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            f"""
            UPDATE debitos
            SET {sets}
            WHERE id = %s
            RETURNING id, descricao, valor_total, saldo_devedor, data_vencimento, status
            """,
            valores,
        )
        debito = cur.fetchone()
        if not debito:
            raise NotFoundError("Débito não encontrado")

    return {
        "mensagem": "Débito atualizado com sucesso",
        "debito": serialize_record(debito),
    }


def registrar_pagamento(
    dsn: str,
    debito_id: int,
    valor_pago: float,
    usuario_id: int | None = None,
    is_permuta: bool = False,
    descricao_permuta: str = "",
) -> Dict[str, Any]:
    from ..errors import NotFoundError

    if valor_pago <= 0:
        raise ValidationError("O valor pago deve ser maior que zero")

    if is_permuta and not descricao_permuta:
        raise ValidationError("Informe a descrição da permuta")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute(
            "SELECT id, paciente_id, saldo_devedor, status FROM debitos WHERE id = %s",
            (debito_id,),
        )
        debito = cur.fetchone()
        if not debito:
            raise NotFoundError("Débito não encontrado")

        if debito["status"] == "pago":
            raise ValidationError("Este débito já está quitado")

        novo_saldo = max(float(debito["saldo_devedor"]) - valor_pago, 0)
        novo_status = "pago" if novo_saldo == 0 else debito["status"]

        cur.execute(
            """
            UPDATE debitos
            SET saldo_devedor = %s, status = %s
            WHERE id = %s
            RETURNING id, descricao, valor_total, saldo_devedor, status
            """,
            (novo_saldo, novo_status, debito_id),
        )
        atualizado = cur.fetchone()

        tipo = "permuta" if is_permuta else "dinheiro"
        cur.execute(
            """
            INSERT INTO pagamentos
                (debito_id, paciente_id, valor_pagamento, tipo_pagamento,
                 data_pagamento, recebido_por, is_permuta, descricao_permuta)
            VALUES (%s, %s, %s, %s, CURRENT_DATE, %s, %s, %s)
            """,
            (
                debito_id,
                debito["paciente_id"],
                valor_pago,
                tipo,
                usuario_id,
                is_permuta,
                descricao_permuta if is_permuta else None,
            ),
        )

    return {
        "mensagem": "Pagamento registrado com sucesso",
        "debito": serialize_record(atualizado),
    }
