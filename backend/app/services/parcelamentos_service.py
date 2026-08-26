from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Any, Dict, List, Optional

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import NotFoundError, ValidationError
from ..utils.serializers import serialize_record
from . import notificacoes_service


def listar_parcelamentos(
    dsn: str,
    status: Optional[str] = None,
    paciente_id: Optional[int] = None,
) -> Dict[str, List[dict]]:
    """Lista todos os parcelamentos com filtros opcionais."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        query = """
            SELECT 
                p.*,
                pac.nome as paciente_nome,
                d.descricao as debito_descricao,
                (SELECT COUNT(*) FROM parcelas WHERE parcelamento_id = p.id AND status = 'pago') as parcelas_pagas,
                (SELECT COUNT(*) FROM parcelas WHERE parcelamento_id = p.id AND status = 'vencido') as parcelas_vencidas,
                (SELECT COALESCE(SUM(valor_pago), 0) FROM parcelas WHERE parcelamento_id = p.id AND status = 'pago') as total_pago
            FROM parcelamentos p
            LEFT JOIN pacientes pac ON pac.id = p.paciente_id
            LEFT JOIN debitos d ON d.id = p.debito_id
            WHERE 1=1
        """
        params: List[Any] = []

        if status:
            query += " AND p.status = %s"
            params.append(status)

        if paciente_id:
            query += " AND p.paciente_id = %s"
            params.append(paciente_id)

        query += " ORDER BY p.created_at DESC"

        cur.execute(query, params)
        parcelamentos = cur.fetchall()

    return serialize_record({"parcelamentos": parcelamentos})


def buscar_parcelamento(dsn: str, parcelamento_id: int) -> Dict[str, Any]:
    """Busca um parcelamento específico com suas parcelas."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # Busca o parcelamento
        cur.execute(
            """
            SELECT 
                p.*,
                pac.nome as paciente_nome,
                pac.telefone as paciente_telefone,
                d.descricao as debito_descricao
            FROM parcelamentos p
            LEFT JOIN pacientes pac ON pac.id = p.paciente_id
            LEFT JOIN debitos d ON d.id = p.debito_id
            WHERE p.id = %s
            """,
            (parcelamento_id,),
        )
        parcelamento = cur.fetchone()

        if not parcelamento:
            raise NotFoundError("Parcelamento não encontrado")

        # Busca as parcelas
        cur.execute(
            """
            SELECT 
                pa.*,
                fp.nome as forma_pagamento_nome,
                u.nome as recebido_por_nome
            FROM parcelas pa
            LEFT JOIN FormasPagamentos fp ON fp.id = pa.forma_pagamento_id
            LEFT JOIN usuarios u ON u.id = pa.recebido_por
            WHERE pa.parcelamento_id = %s
            ORDER BY pa.numero_parcela
            """,
            (parcelamento_id,),
        )
        parcelas = cur.fetchall()

        result = dict(parcelamento)
        result["parcelas"] = parcelas

    return serialize_record({"parcelamento": result})


def criar_parcelamento(
    dsn: str,
    dados: Dict[str, Any],
    usuario_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Cria um novo parcelamento com suas parcelas."""
    required = [
        "paciente_id",
        "valor_total",
        "quantidade_parcelas",
        "data_primeiro_vencimento",
    ]
    if not all(field in dados for field in required):
        raise ValidationError("Campos obrigatórios faltando")

    paciente_id = int(dados["paciente_id"])
    valor_total = Decimal(str(dados["valor_total"]))
    quantidade_parcelas = int(dados["quantidade_parcelas"])
    taxa_juros = Decimal(str(dados.get("taxa_juros", 0)))
    data_primeiro_vencimento = dados["data_primeiro_vencimento"]
    debito_id = dados.get("debito_id")
    observacoes = dados.get("observacoes", "")

    if quantidade_parcelas < 1:
        raise ValidationError("A quantidade de parcelas deve ser maior que zero")

    if valor_total <= 0:
        raise ValidationError("O valor total deve ser maior que zero")

    # Calcula valor com juros usando Decimal para precisão
    valor_juros = valor_total * (taxa_juros / Decimal("100"))
    valor_total_com_juros = valor_total + valor_juros
    valor_parcela = valor_total_com_juros / Decimal(quantidade_parcelas)

    # Arredonda para 2 casas decimais usando quantize
    centavos = Decimal("0.01")
    valor_parcela = valor_parcela.quantize(centavos)
    valor_total_com_juros = valor_total_com_juros.quantize(centavos)

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # Verifica se o paciente existe
        cur.execute("SELECT id FROM pacientes WHERE id = %s", (paciente_id,))
        if not cur.fetchone():
            raise NotFoundError("Paciente não encontrado")

        # Cria o parcelamento
        cur.execute(
            """
            INSERT INTO parcelamentos (
                paciente_id, debito_id, valor_total, quantidade_parcelas,
                taxa_juros, valor_parcela, valor_total_com_juros,
                data_primeiro_vencimento, observacoes, criado_por
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING *
            """,
            (
                paciente_id,
                debito_id,
                valor_total,
                quantidade_parcelas,
                taxa_juros,
                valor_parcela,
                valor_total_com_juros,
                data_primeiro_vencimento,
                observacoes,
                usuario_id,
            ),
        )
        parcelamento = cur.fetchone()
        parcelamento_id = parcelamento["id"]

        # Cria as parcelas
        if isinstance(data_primeiro_vencimento, str):
            data_venc = date.fromisoformat(data_primeiro_vencimento)
        else:
            data_venc = data_primeiro_vencimento

        centavos = Decimal("0.01")
        for i in range(1, quantidade_parcelas + 1):
            # Ajusta valor da última parcela para compensar arredondamentos
            valor_parcela_atual = valor_parcela
            if i == quantidade_parcelas:
                # Soma das parcelas anteriores
                soma_anteriores = valor_parcela * Decimal(quantidade_parcelas - 1)
                valor_parcela_atual = valor_total_com_juros - soma_anteriores
                valor_parcela_atual = valor_parcela_atual.quantize(centavos)

            cur.execute(
                """
                INSERT INTO parcelas (
                    parcelamento_id, numero_parcela, valor, data_vencimento
                )
                VALUES (%s, %s, %s, %s)
                """,
                (parcelamento_id, i, valor_parcela_atual, data_venc),
            )

            # Próximo mês
            mes = data_venc.month + 1
            ano = data_venc.year
            if mes > 12:
                mes = 1
                ano += 1

            # Ajusta dia se necessário (ex: dia 31 em fevereiro)
            dia = min(
                data_venc.day, 28 if mes == 2 else 30 if mes in [4, 6, 9, 11] else 31
            )
            data_venc = date(ano, mes, dia)

    return {
        "mensagem": "Parcelamento criado com sucesso",
        "parcelamento": serialize_record(parcelamento),
    }


def pagar_parcela(
    dsn: str,
    parcela_id: int,
    dados: Dict[str, Any],
    usuario_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Registra o pagamento de uma parcela."""
    valor_pago = Decimal(str(dados.get("valor_pago", 0)))
    forma_pagamento_id = dados.get("forma_pagamento_id")
    observacao = dados.get("observacao", "")

    if valor_pago <= 0:
        raise ValidationError("O valor pago deve ser maior que zero")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # Busca a parcela
        cur.execute(
            """
            SELECT pa.*, p.id as parcelamento_id
            FROM parcelas pa
            JOIN parcelamentos p ON p.id = pa.parcelamento_id
            WHERE pa.id = %s
            """,
            (parcela_id,),
        )
        parcela = cur.fetchone()

        if not parcela:
            raise NotFoundError("Parcela não encontrada")

        if parcela["status"] == "pago":
            raise ValidationError("Esta parcela já foi paga")

        if parcela["status"] == "cancelado":
            raise ValidationError("Esta parcela foi cancelada")

        # Atualiza a parcela
        cur.execute(
            """
            UPDATE parcelas
            SET 
                status = 'pago',
                data_pagamento = CURRENT_DATE,
                valor_pago = %s,
                forma_pagamento_id = %s,
                recebido_por = %s,
                observacao = %s
            WHERE id = %s
            RETURNING *
            """,
            (valor_pago, forma_pagamento_id, usuario_id, observacao, parcela_id),
        )
        parcela_atualizada = cur.fetchone()

        # Verifica se todas as parcelas foram pagas para quitar o parcelamento
        parcelamento_id = parcela["parcelamento_id"]
        cur.execute(
            """
            SELECT COUNT(*) as total, 
                   COUNT(*) FILTER (WHERE status = 'pago') as pagas
            FROM parcelas
            WHERE parcelamento_id = %s AND status != 'cancelado'
            """,
            (parcelamento_id,),
        )
        contagem = cur.fetchone()

        if contagem["total"] == contagem["pagas"]:
            cur.execute(
                "UPDATE parcelamentos SET status = 'quitado' WHERE id = %s",
                (parcelamento_id,),
            )

    return {
        "mensagem": "Parcela paga com sucesso",
        "parcela": serialize_record(parcela_atualizada),
    }


def quitar_parcelamento(
    dsn: str,
    parcelamento_id: int,
    dados: Dict[str, Any],
    usuario_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Quita todas as parcelas pendentes de um parcelamento."""
    forma_pagamento_id = dados.get("forma_pagamento_id")
    valor_total_pago = Decimal(str(dados.get("valor_total_pago", 0)))
    observacao = dados.get("observacao", "Quitação antecipada")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # Busca o parcelamento
        cur.execute(
            "SELECT * FROM parcelamentos WHERE id = %s",
            (parcelamento_id,),
        )
        parcelamento = cur.fetchone()

        if not parcelamento:
            raise NotFoundError("Parcelamento não encontrado")

        if parcelamento["status"] == "quitado":
            raise ValidationError("Este parcelamento já está quitado")

        if parcelamento["status"] == "cancelado":
            raise ValidationError("Este parcelamento foi cancelado")

        # Busca parcelas pendentes
        cur.execute(
            """
            SELECT * FROM parcelas 
            WHERE parcelamento_id = %s AND status IN ('pendente', 'vencido')
            ORDER BY numero_parcela
            """,
            (parcelamento_id,),
        )
        parcelas_pendentes = cur.fetchall()

        if not parcelas_pendentes:
            raise ValidationError("Não há parcelas pendentes para quitar")

        # Calcula valor restante
        valor_restante = sum(Decimal(str(p["valor"])) for p in parcelas_pendentes)

        # Se não informou valor, usa o valor restante
        if valor_total_pago <= 0:
            valor_total_pago = valor_restante

        # Distribui o pagamento entre as parcelas
        valor_por_parcela = valor_total_pago / len(parcelas_pendentes)

        for parcela in parcelas_pendentes:
            cur.execute(
                """
                UPDATE parcelas
                SET 
                    status = 'pago',
                    data_pagamento = CURRENT_DATE,
                    valor_pago = %s,
                    forma_pagamento_id = %s,
                    recebido_por = %s,
                    observacao = %s
                WHERE id = %s
                """,
                (
                    round(valor_por_parcela, 2),
                    forma_pagamento_id,
                    usuario_id,
                    observacao,
                    parcela["id"],
                ),
            )

        # Atualiza status do parcelamento
        cur.execute(
            "UPDATE parcelamentos SET status = 'quitado' WHERE id = %s RETURNING *",
            (parcelamento_id,),
        )
        parcelamento_atualizado = cur.fetchone()

    return {
        "mensagem": "Parcelamento quitado com sucesso",
        "parcelamento": serialize_record(parcelamento_atualizado),
    }


def cancelar_parcelamento(
    dsn: str,
    parcelamento_id: int,
    usuario_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Cancela um parcelamento e suas parcelas pendentes."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # Busca o parcelamento
        cur.execute(
            "SELECT * FROM parcelamentos WHERE id = %s",
            (parcelamento_id,),
        )
        parcelamento = cur.fetchone()

        if not parcelamento:
            raise NotFoundError("Parcelamento não encontrado")

        if parcelamento["status"] == "quitado":
            raise ValidationError("Não é possível cancelar um parcelamento quitado")

        if parcelamento["status"] == "cancelado":
            raise ValidationError("Este parcelamento já foi cancelado")

        # Cancela parcelas pendentes
        cur.execute(
            """
            UPDATE parcelas 
            SET status = 'cancelado' 
            WHERE parcelamento_id = %s AND status IN ('pendente', 'vencido')
            """,
            (parcelamento_id,),
        )

        # Atualiza status do parcelamento
        cur.execute(
            "UPDATE parcelamentos SET status = 'cancelado' WHERE id = %s RETURNING *",
            (parcelamento_id,),
        )
        parcelamento_atualizado = cur.fetchone()

    return {
        "mensagem": "Parcelamento cancelado com sucesso",
        "parcelamento": serialize_record(parcelamento_atualizado),
    }


def atualizar_parcelamento(
    dsn: str,
    parcelamento_id: int,
    dados: Dict[str, Any],
) -> Dict[str, Any]:
    """Atualiza dados de um parcelamento."""
    allowed = {"observacoes"}
    campos = [k for k in dados if k in allowed and dados[k] is not None]

    if not campos:
        raise ValidationError("Nenhum campo válido para atualizar")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute(
            "SELECT * FROM parcelamentos WHERE id = %s",
            (parcelamento_id,),
        )
        parcelamento = cur.fetchone()

        if not parcelamento:
            raise NotFoundError("Parcelamento não encontrado")

        sets = ", ".join(f"{c} = %s" for c in campos)
        valores = [dados[c] for c in campos] + [parcelamento_id]

        cur.execute(
            f"""
            UPDATE parcelamentos
            SET {sets}
            WHERE id = %s
            RETURNING *
            """,
            valores,
        )
        parcelamento_atualizado = cur.fetchone()

    return {
        "mensagem": "Parcelamento atualizado com sucesso",
        "parcelamento": serialize_record(parcelamento_atualizado),
    }


def atualizar_parcelas_vencidas(dsn: str, dias_aviso: int = 3) -> Dict[str, int]:
    """Atualiza o status de parcelas vencidas. Executar diariamente.

    Além da mudança de status, gera as notificações internas de cobrança:
    uma por parcela que acabou de vencer e uma por parcela que vence nos
    próximos `dias_aviso` dias. Idempotente — rodar duas vezes não duplica.
    """
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # Atualiza parcelas vencidas
        cur.execute(
            """
            UPDATE parcelas
            SET status = 'vencido'
            WHERE status = 'pendente' AND data_vencimento < CURRENT_DATE
            """
        )
        parcelas_atualizadas = cur.rowcount

        # Atualiza parcelamentos com parcelas vencidas para inadimplente
        cur.execute(
            """
            UPDATE parcelamentos p
            SET status = 'inadimplente'
            WHERE status = 'ativo'
            AND EXISTS (
                SELECT 1 FROM parcelas pa
                WHERE pa.parcelamento_id = p.id AND pa.status = 'vencido'
            )
            """
        )
        parcelamentos_atualizados = cur.rowcount

        notificacoes_criadas = _notificar_parcelas(cur, dias_aviso)

    return {
        "parcelas_atualizadas": parcelas_atualizadas,
        "parcelamentos_atualizados": parcelamentos_atualizados,
        "notificacoes_criadas": notificacoes_criadas,
    }


def _notificar_parcelas(cur, dias_aviso: int) -> int:
    """Gera as notificações de parcela vencida e de parcela a vencer.

    Roda na mesma transação da atualização de status, com o cursor recebido.
    """
    total = 0

    # Parcelas vencidas — prioridade urgente, notificação única por parcela.
    cur.execute(
        """
        SELECT pa.id, pa.numero_parcela, pa.valor, pa.data_vencimento,
               p.quantidade_parcelas, pac.nome AS paciente_nome,
               CURRENT_DATE - pa.data_vencimento AS dias_atraso
        FROM parcelas pa
        JOIN parcelamentos p ON p.id = pa.parcelamento_id
        JOIN pacientes pac ON pac.id = p.paciente_id
        WHERE pa.status = 'vencido'
        ORDER BY pa.data_vencimento
        """
    )
    for parcela in cur.fetchall():
        titulo = (
            f"Parcela {parcela['numero_parcela']}/{parcela['quantidade_parcelas']} "
            f"vencida — {parcela['paciente_nome']}"
        )
        mensagem = (
            f"{notificacoes_service.formatar_moeda(parcela['valor'])} em atraso há "
            f"{parcela['dias_atraso']} dia(s) "
            f"(venceu em {notificacoes_service.formatar_data(parcela['data_vencimento'])})."
        )
        total += notificacoes_service.notificar_perfis_sem_duplicar(
            cur,
            notificacoes_service.PERFIS_FINANCEIRO,
            notificacoes_service.TIPO_PARCELA_VENCIDA,
            titulo,
            mensagem,
            notificacoes_service.PRIORIDADE_URGENTE,
        )

    # Parcelas a vencer — aviso preventivo, um por parcela.
    cur.execute(
        """
        SELECT pa.id, pa.numero_parcela, pa.valor, pa.data_vencimento,
               p.quantidade_parcelas, pac.nome AS paciente_nome
        FROM parcelas pa
        JOIN parcelamentos p ON p.id = pa.parcelamento_id
        JOIN pacientes pac ON pac.id = p.paciente_id
        WHERE pa.status = 'pendente'
          AND pa.data_vencimento BETWEEN CURRENT_DATE AND CURRENT_DATE + %s
        ORDER BY pa.data_vencimento
        """,
        (dias_aviso,),
    )
    for parcela in cur.fetchall():
        titulo = (
            f"Parcela {parcela['numero_parcela']}/{parcela['quantidade_parcelas']} "
            f"a vencer — {parcela['paciente_nome']}"
        )
        mensagem = (
            f"{notificacoes_service.formatar_moeda(parcela['valor'])} vence em "
            f"{notificacoes_service.formatar_data(parcela['data_vencimento'])}."
        )
        total += notificacoes_service.notificar_perfis_sem_duplicar(
            cur,
            notificacoes_service.PERFIS_FINANCEIRO,
            notificacoes_service.TIPO_PARCELA_A_VENCER,
            titulo,
            mensagem,
            notificacoes_service.PRIORIDADE_ALTA,
        )

    return total


def listar_parcelas_proximas(dsn: str, dias: int = 7) -> Dict[str, List[dict]]:
    """Lista parcelas com vencimento nos próximos N dias."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute(
            """
            SELECT 
                pa.*,
                p.paciente_id,
                pac.nome as paciente_nome,
                pac.telefone as paciente_telefone
            FROM parcelas pa
            JOIN parcelamentos p ON p.id = pa.parcelamento_id
            JOIN pacientes pac ON pac.id = p.paciente_id
            WHERE pa.status = 'pendente'
            AND pa.data_vencimento BETWEEN CURRENT_DATE AND CURRENT_DATE + %s
            ORDER BY pa.data_vencimento
            """,
            (dias,),
        )
        parcelas = cur.fetchall()

    return serialize_record({"parcelas": parcelas})
