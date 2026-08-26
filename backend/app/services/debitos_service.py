from __future__ import annotations

from typing import Any, Dict, List

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ValidationError
from ..utils.serializers import serialize_record
from . import notificacoes_service


def list_all_debitos(dsn: str, page: int = 1, limit: int = 50) -> Dict[str, Any]:
    offset = (page - 1) * limit

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute("SELECT COUNT(*) as total FROM debitos")
        total = cur.fetchone()["total"]

        cur.execute(
            """
            SELECT d.*, p.nome as paciente_nome
            FROM debitos d
            LEFT JOIN pacientes p ON p.id = d.paciente_id
            ORDER BY d.data_vencimento DESC
            LIMIT %s OFFSET %s
            """,
            (limit, offset),
        )
        debitos = cur.fetchall()

    return serialize_record(
        {"debitos": debitos, "total": total, "pagina": page, "limit": limit}
    )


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

        # Passo 8 da Fig. 3: notificar a equipe do débito recém-registrado.
        cur.execute(
            "SELECT nome FROM pacientes WHERE id = %s", (dados["paciente_id"],)
        )
        paciente = cur.fetchone()
        paciente_nome = paciente[0] if paciente else f"paciente #{dados['paciente_id']}"

        notificacoes_service.criar_notificacao_para_perfis(
            cur,
            notificacoes_service.PERFIS_FINANCEIRO,
            notificacoes_service.TIPO_DEBITO_CRIADO,
            f"Novo débito de {notificacoes_service.formatar_moeda(debito[1])} — {paciente_nome}",
            (
                f"{dados['descricao']} · vencimento em "
                f"{notificacoes_service.formatar_data(debito[2])}."
            ),
            notificacoes_service.PRIORIDADE_NORMAL,
            excluir_usuario_id=usuario_id,
        )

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
    forma_pagamento_id: int | None = None,
) -> Dict[str, Any]:
    from ..errors import NotFoundError

    if valor_pago <= 0:
        raise ValidationError("O valor pago deve ser maior que zero")

    if is_permuta and not descricao_permuta:
        raise ValidationError("Informe a descrição da permuta")

    if forma_pagamento_id is None:
        raise ValidationError("Selecione uma forma de pagamento")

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

        if valor_pago > float(debito["saldo_devedor"]):
            raise ValidationError("O valor pago não pode ser maior que o saldo devedor")

        cur.execute(
            "SELECT id, codigo FROM FormasPagamentos WHERE id = %s",
            (forma_pagamento_id,),
        )
        forma_pagamento = cur.fetchone()
        if not forma_pagamento:
            raise ValidationError("Forma de pagamento inválida")

        tipo = "permuta" if is_permuta else forma_pagamento["codigo"]

        # A trigger `trigger_atualizar_saldo_debito` (função atualizar_saldo_debito)
        # já desconta valor_pagamento de debitos.saldo_devedor e define o status
        # (pago/parcialmente_pago) ao inserir em pagamentos. Não repetir o UPDATE
        # aqui: fazê-lo antes do INSERT descontava o pagamento em dobro.
        cur.execute(
            """
            INSERT INTO pagamentos
                (debito_id, paciente_id, valor_pagamento, tipo_pagamento,
                 data_pagamento, recebido_por, is_permuta, descricao_permuta,
                 forma_pagamento_id)
            VALUES (%s, %s, %s, %s, CURRENT_DATE, %s, %s, %s, %s)
            """,
            (
                debito_id,
                debito["paciente_id"],
                valor_pago,
                tipo,
                usuario_id,
                is_permuta,
                descricao_permuta if is_permuta else None,
                forma_pagamento_id,
            ),
        )

        cur.execute(
            """
            SELECT id, descricao, valor_total, saldo_devedor, status
            FROM debitos
            WHERE id = %s
            """,
            (debito_id,),
        )
        atualizado = cur.fetchone()

    return {
        "mensagem": "Pagamento registrado com sucesso",
        "debito": serialize_record(atualizado),
    }
