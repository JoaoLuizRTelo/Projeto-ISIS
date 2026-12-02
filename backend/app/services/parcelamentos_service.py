from __future__ import annotations

import calendar
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any, Dict, List, Optional

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ConflictError, NotFoundError, ValidationError
from ..utils.serializers import serialize_record
from . import notificacoes_service

CENTAVOS = Decimal("0.01")

# Débito que ainda pode ser parcelado (tem saldo e não foi parcelado/quitado).
STATUS_DEBITO_PENDENTE = ("aberto", "parcialmente_pago", "vencido")


def _decimal(valor: Any, campo: str) -> Decimal:
    try:
        return Decimal(str(valor))
    except (InvalidOperation, ValueError) as exc:
        raise ValidationError(f"Valor inválido para {campo}") from exc


def somar_meses(data_base: date, meses: int) -> date:
    """Mesmo dia `meses` depois; se o mês não tiver o dia, usa o último.

    Sempre parte da data original: 31/01 → 28 ou 29/02 → 31/03 (e não 28/03).
    """
    indice = data_base.month - 1 + meses
    ano = data_base.year + indice // 12
    mes = indice % 12 + 1
    dia = min(data_base.day, calendar.monthrange(ano, mes)[1])
    return date(ano, mes, dia)


def calcular_parcelas(
    valor_total: Decimal,
    valor_entrada: Decimal,
    quantidade_parcelas: int,
    taxa_juros: Decimal,
    data_primeiro_vencimento: date,
) -> Dict[str, Any]:
    """Método `calcularParcelas` da Fig. 4 — função pura, sem banco.

    Os juros (percentual simples) incidem sobre o saldo financiado
    (`valor_total - valor_entrada`). A última parcela absorve a diferença de
    arredondamento, então a soma das parcelas é sempre exata.
    """
    if quantidade_parcelas < 1:
        raise ValidationError("A quantidade de parcelas deve ser maior que zero")
    if valor_total <= 0:
        raise ValidationError("O valor total deve ser maior que zero")
    if valor_entrada < 0:
        raise ValidationError("A entrada não pode ser negativa")
    if valor_entrada >= valor_total:
        raise ValidationError("A entrada deve ser menor que o valor total")
    if taxa_juros < 0:
        raise ValidationError("A taxa de juros não pode ser negativa")

    valor_financiado = (valor_total - valor_entrada).quantize(CENTAVOS)
    valor_juros = (valor_financiado * taxa_juros / Decimal("100")).quantize(
        CENTAVOS, rounding=ROUND_HALF_UP
    )
    valor_total_com_juros = valor_financiado + valor_juros
    valor_parcela = (valor_total_com_juros / Decimal(quantidade_parcelas)).quantize(
        CENTAVOS, rounding=ROUND_HALF_UP
    )
    valor_ultima = valor_total_com_juros - valor_parcela * (quantidade_parcelas - 1)
    if valor_parcela <= 0 or valor_ultima <= 0:
        raise ValidationError("Valor muito baixo para essa quantidade de parcelas")

    parcelas = [
        {
            "numero_parcela": numero,
            "valor": valor_ultima if numero == quantidade_parcelas else valor_parcela,
            "data_vencimento": somar_meses(data_primeiro_vencimento, numero - 1),
        }
        for numero in range(1, quantidade_parcelas + 1)
    ]

    return {
        "valor_financiado": valor_financiado,
        "valor_juros": valor_juros,
        "valor_total_com_juros": valor_total_com_juros,
        "valor_parcela": valor_parcela,
        "parcelas": parcelas,
    }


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
                d.descricao as debito_descricao,
                fp.nome as forma_pagamento_nome,
                (SELECT COALESCE(SUM(valor_pago), 0) FROM parcelas
                 WHERE parcelamento_id = p.id AND status = 'pago') as total_pago
            FROM parcelamentos p
            LEFT JOIN pacientes pac ON pac.id = p.paciente_id
            LEFT JOIN debitos d ON d.id = p.debito_id
            LEFT JOIN FormasPagamentos fp ON fp.id = p.forma_pagamento_id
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
    """Cria um acordo de parcelamento com suas parcelas.

    - `debito_id` (opcional): parcela o saldo de um débito pendente do paciente
      (CT-002). O valor do acordo passa a ser o saldo do débito, que fica com
      status `parcelado` e saldo zero — a dívida continua nas parcelas.
    - `valor_entrada` (opcional): paga no ato e registrada em `pagamentos`,
      para entrar na receita. Exige a forma de pagamento.
    - `forma_pagamento_id`: forma combinada para as parcelas (vai no contrato).
    """
    required = ["paciente_id", "quantidade_parcelas", "data_primeiro_vencimento"]
    if not all(dados.get(field) not in (None, "") for field in required):
        raise ValidationError("Campos obrigatórios faltando")

    paciente_id = int(dados["paciente_id"])
    quantidade_parcelas = int(dados["quantidade_parcelas"])
    taxa_juros = _decimal(dados.get("taxa_juros") or 0, "taxa de juros")
    valor_entrada = _decimal(dados.get("valor_entrada") or 0, "entrada")
    debito_id = dados.get("debito_id") or None
    forma_pagamento_id = dados.get("forma_pagamento_id") or None
    observacoes = dados.get("observacoes", "")

    try:
        data_primeiro_vencimento = date.fromisoformat(
            str(dados["data_primeiro_vencimento"])[:10]
        )
    except ValueError as exc:
        raise ValidationError("Data do primeiro vencimento inválida") from exc

    if valor_entrada > 0 and not forma_pagamento_id:
        raise ValidationError("Informe a forma de pagamento da entrada")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute("SELECT id FROM pacientes WHERE id = %s", (paciente_id,))
        if not cur.fetchone():
            raise NotFoundError("Paciente não encontrado")

        forma = None
        if forma_pagamento_id:
            cur.execute(
                "SELECT id, codigo FROM FormasPagamentos WHERE id = %s",
                (forma_pagamento_id,),
            )
            forma = cur.fetchone()
            if not forma:
                raise ValidationError("Forma de pagamento inválida")

        if debito_id:
            # FOR UPDATE: dois parcelamentos simultâneos do mesmo débito não
            # passam ambos pela checagem.
            cur.execute(
                """
                SELECT id, paciente_id, saldo_devedor, status
                FROM debitos WHERE id = %s
                FOR UPDATE
                """,
                (debito_id,),
            )
            debito = cur.fetchone()
            if not debito:
                raise NotFoundError("Débito não encontrado")
            if debito["paciente_id"] != paciente_id:
                raise ValidationError("O débito não pertence a este paciente")
            if debito["status"] == "parcelado":
                raise ConflictError("Este débito já está parcelado")
            if debito["status"] not in STATUS_DEBITO_PENDENTE or debito[
                "saldo_devedor"
            ] <= 0:
                raise ValidationError("Este débito não tem saldo em aberto")

            saldo = Decimal(str(debito["saldo_devedor"]))
            informado = dados.get("valor_total")
            if informado not in (None, "") and _decimal(informado, "valor total") != saldo:
                raise ValidationError(
                    "O valor do parcelamento deve ser o saldo do débito "
                    f"({notificacoes_service.formatar_moeda(saldo)})"
                )
            valor_total = saldo
        else:
            if dados.get("valor_total") in (None, ""):
                raise ValidationError("Informe o valor total")
            valor_total = _decimal(dados["valor_total"], "valor total")

        calculo = calcular_parcelas(
            valor_total,
            valor_entrada,
            quantidade_parcelas,
            taxa_juros,
            data_primeiro_vencimento,
        )

        cur.execute(
            """
            INSERT INTO parcelamentos (
                paciente_id, debito_id, valor_total, quantidade_parcelas,
                taxa_juros, valor_parcela, valor_total_com_juros,
                data_primeiro_vencimento, observacoes, criado_por,
                valor_entrada, forma_pagamento_id
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING *
            """,
            (
                paciente_id,
                debito_id,
                valor_total,
                quantidade_parcelas,
                taxa_juros,
                calculo["valor_parcela"],
                calculo["valor_total_com_juros"],
                data_primeiro_vencimento,
                observacoes,
                usuario_id,
                valor_entrada,
                forma_pagamento_id,
            ),
        )
        parcelamento = cur.fetchone()
        parcelamento_id = parcelamento["id"]

        for parcela in calculo["parcelas"]:
            cur.execute(
                """
                INSERT INTO parcelas (
                    parcelamento_id, numero_parcela, valor, data_vencimento
                )
                VALUES (%s, %s, %s, %s)
                """,
                (
                    parcelamento_id,
                    parcela["numero_parcela"],
                    parcela["valor"],
                    parcela["data_vencimento"],
                ),
            )

        if debito_id:
            cur.execute(
                """
                UPDATE debitos
                SET status = 'parcelado', saldo_devedor = 0
                WHERE id = %s
                """,
                (debito_id,),
            )

        if valor_entrada > 0:
            # debito_id fica NULL de propósito: o trigger atualizar_saldo_debito
            # descontaria a entrada de um saldo que acabou de ir para as parcelas.
            is_permuta = forma["codigo"] == "permuta"
            cur.execute(
                """
                INSERT INTO pagamentos
                    (debito_id, parcelamento_id, paciente_id, valor_pagamento,
                     tipo_pagamento, data_pagamento, recebido_por, observacoes,
                     is_permuta, descricao_permuta, forma_pagamento_id)
                VALUES (NULL, %s, %s, %s, %s, CURRENT_DATE, %s, %s, %s, %s, %s)
                """,
                (
                    parcelamento_id,
                    paciente_id,
                    valor_entrada,
                    forma["codigo"],
                    usuario_id,
                    f"Entrada do parcelamento #{parcelamento_id}",
                    is_permuta,
                    f"Entrada do parcelamento #{parcelamento_id}" if is_permuta else None,
                    forma_pagamento_id,
                ),
            )

    return {
        "mensagem": "Parcelamento criado com sucesso",
        "parcelamento": serialize_record(parcelamento),
    }


def _sincronizar_debito_quitado(cur, parcelamento_id: int) -> None:
    """Parcelamento quitado → o débito que o originou também está pago."""
    cur.execute(
        """
        UPDATE debitos d
        SET status = 'pago'
        FROM parcelamentos p
        WHERE p.id = %s AND d.id = p.debito_id AND d.status = 'parcelado'
        """,
        (parcelamento_id,),
    )


def _restaurar_debito(cur, parcelamento: Dict[str, Any]) -> None:
    """Cancelamento: o que não foi pago no acordo volta a ser saldo do débito.

    Saldo = valor do acordo − entrada − tudo o que foi pago nas parcelas. Os
    juros já pagos abatem o principal: um acordo desfeito não cobra juros.
    """
    cur.execute(
        """
        SELECT COALESCE(SUM(valor_pago), 0) AS pago
        FROM parcelas
        WHERE parcelamento_id = %s AND status = 'pago'
        """,
        (parcelamento["id"],),
    )
    pago = Decimal(str(cur.fetchone()["pago"]))
    saldo = max(
        Decimal(str(parcelamento["valor_total"]))
        - Decimal(str(parcelamento.get("valor_entrada") or 0))
        - pago,
        Decimal("0"),
    )
    cur.execute(
        """
        UPDATE debitos
        SET saldo_devedor = %(saldo)s,
            status = CASE
                WHEN %(saldo)s <= 0 THEN 'pago'::status_debito
                WHEN %(saldo)s < valor_total THEN 'parcialmente_pago'::status_debito
                ELSE 'aberto'::status_debito
            END
        WHERE id = %(debito_id)s AND status = 'parcelado'
        """,
        {"saldo": saldo, "debito_id": parcelamento["debito_id"]},
    )


def _forma_pagamento(cur, forma_pagamento_id: Any) -> Dict[str, Any]:
    """Busca a forma de pagamento; obrigatória porque vira `tipo_pagamento`."""
    if not forma_pagamento_id:
        raise ValidationError("Informe a forma de pagamento")
    cur.execute(
        "SELECT id, codigo FROM FormasPagamentos WHERE id = %s",
        (forma_pagamento_id,),
    )
    forma = cur.fetchone()
    if not forma:
        raise ValidationError("Forma de pagamento inválida")
    return forma


def _registrar_recebimento_parcela(
    cur,
    parcela: Dict[str, Any],
    parcelamento: Dict[str, Any],
    valor: Decimal,
    forma: Dict[str, Any],
    usuario_id: Optional[int],
    observacao: str,
) -> None:
    """Grava o pagamento da parcela em `pagamentos`, que é a fonte da receita.

    Sem esta linha o recebimento existia só em `parcelas` e ficava fora do
    painel e dos relatórios. `debito_id` fica NULL pelo mesmo motivo da
    entrada: o trigger `atualizar_saldo_debito` descontaria de novo um saldo
    que já foi transferido para o parcelamento.
    """
    referencia = (
        f"Parcela {parcela['numero_parcela']}/{parcelamento['quantidade_parcelas']} "
        f"do parcelamento #{parcelamento['id']}"
    )
    is_permuta = forma["codigo"] == "permuta"
    cur.execute(
        """
        INSERT INTO pagamentos
            (debito_id, parcelamento_id, parcela_id, paciente_id, valor_pagamento,
             tipo_pagamento, data_pagamento, recebido_por, observacoes,
             is_permuta, descricao_permuta, forma_pagamento_id)
        VALUES (NULL, %s, %s, %s, %s, %s, CURRENT_DATE, %s, %s, %s, %s, %s)
        """,
        (
            parcelamento["id"],
            parcela["id"],
            parcelamento["paciente_id"],
            valor,
            forma["codigo"],
            usuario_id,
            f"{referencia} — {observacao}" if observacao else referencia,
            is_permuta,
            referencia if is_permuta else None,
            forma["id"],
        ),
    )


def pagar_parcela(
    dsn: str,
    parcela_id: int,
    dados: Dict[str, Any],
    usuario_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Registra o pagamento de uma parcela (na parcela e em `pagamentos`)."""
    valor_pago = _decimal(dados.get("valor_pago") or 0, "valor pago")
    forma_pagamento_id = dados.get("forma_pagamento_id")
    observacao = dados.get("observacao", "")

    if valor_pago <= 0:
        raise ValidationError("O valor pago deve ser maior que zero")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # FOR UPDATE: dois cliques simultâneos não pagam a mesma parcela duas vezes.
        cur.execute(
            """
            SELECT pa.*, p.paciente_id, p.quantidade_parcelas
            FROM parcelas pa
            JOIN parcelamentos p ON p.id = pa.parcelamento_id
            WHERE pa.id = %s
            FOR UPDATE OF pa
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

        forma = _forma_pagamento(cur, forma_pagamento_id)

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

        parcelamento_id = parcela["parcelamento_id"]
        _registrar_recebimento_parcela(
            cur,
            parcela,
            {
                "id": parcelamento_id,
                "paciente_id": parcela["paciente_id"],
                "quantidade_parcelas": parcela["quantidade_parcelas"],
            },
            valor_pago,
            forma,
            usuario_id,
            observacao,
        )

        # Verifica se todas as parcelas foram pagas para quitar o parcelamento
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
            _sincronizar_debito_quitado(cur, parcelamento_id)
        else:
            # Pagou a(s) atrasada(s): o acordo volta a estar em dia.
            cur.execute(
                """
                UPDATE parcelamentos p
                SET status = 'ativo'
                WHERE p.id = %s AND p.status = 'inadimplente'
                  AND NOT EXISTS (
                      SELECT 1 FROM parcelas pa
                      WHERE pa.parcelamento_id = p.id AND pa.status = 'vencido'
                  )
                """,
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
    valor_total_pago = _decimal(dados.get("valor_total_pago") or 0, "valor pago")
    observacao = dados.get("observacao", "Quitação antecipada")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute(
            "SELECT * FROM parcelamentos WHERE id = %s FOR UPDATE",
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

        valor_restante = sum(Decimal(str(p["valor"])) for p in parcelas_pendentes)

        # Quitar é pagar o que resta: omitir o valor significa o saldo cheio, e
        # qualquer outro valor é recusado. Aceitar menos apagaria a diferença —
        # as parcelas virariam `pago` e o débito de origem seria quitado junto,
        # sem registro do que deixou de entrar. Desconto de quitação, se um dia
        # existir, precisa de campo próprio (quem autorizou e por quê), não de
        # um valor_pago menor.
        if valor_total_pago <= 0:
            valor_total_pago = valor_restante
        elif valor_total_pago != valor_restante:
            raise ValidationError(
                "A quitação deve corresponder ao saldo restante "
                f"({notificacoes_service.formatar_moeda(valor_restante)})"
            )

        forma = _forma_pagamento(cur, forma_pagamento_id)

        # Uma linha em `pagamentos` por parcela, e não uma só pelo total: cada
        # recebimento fica ligado à parcela que quitou.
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
                    parcela["valor"],
                    forma_pagamento_id,
                    usuario_id,
                    observacao,
                    parcela["id"],
                ),
            )
            _registrar_recebimento_parcela(
                cur,
                parcela,
                parcelamento,
                Decimal(str(parcela["valor"])),
                forma,
                usuario_id,
                observacao,
            )

        # Atualiza status do parcelamento
        cur.execute(
            "UPDATE parcelamentos SET status = 'quitado' WHERE id = %s RETURNING *",
            (parcelamento_id,),
        )
        parcelamento_atualizado = cur.fetchone()
        _sincronizar_debito_quitado(cur, parcelamento_id)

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

        if parcelamento["debito_id"]:
            _restaurar_debito(cur, parcelamento)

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
