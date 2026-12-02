from __future__ import annotations

from typing import Any, Dict, List

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ConflictError, ValidationError
from ..utils.serializers import serialize_record
from . import notificacoes_service

# Estados em que o débito ainda tem saldo a receber. `parcelado` fica de fora:
# a cobrança passou para as parcelas, somar ali seria contar duas vezes.
STATUS_PENDENTES = ("aberto", "parcialmente_pago", "vencido")


def listar_debitos_pendentes(cur, paciente_id: int) -> List[dict]:
    """Débitos do paciente que ainda podem receber incremento (passo 6, Fig. 3)."""
    cur.execute(
        """
        SELECT id, descricao, valor_total, saldo_devedor, data_vencimento, status
        FROM debitos
        WHERE paciente_id = %s
          AND status = ANY(%s::status_debito[])
          AND saldo_devedor > 0
        ORDER BY data_vencimento ASC
        """,
        (paciente_id, list(STATUS_PENDENTES)),
    )
    return [dict(linha) for linha in cur.fetchall()]


def calcular_valor_total_debito(cur, paciente_id: int):
    """`valorTotalDebito` do Paciente (Fig. 4) — derivado, não armazenado.

    O saldo é mantido pela trigger `atualizar_saldo_debito` a cada pagamento;
    somar na leitura evita uma coluna redundante em `pacientes` que precisaria
    de trigger própria em débitos, pagamentos e parcelas para não desviar.
    """
    cur.execute(
        """
        SELECT COALESCE(SUM(saldo_devedor), 0) AS total
        FROM debitos
        WHERE paciente_id = %s AND status = ANY(%s::status_debito[])
        """,
        (paciente_id, list(STATUS_PENDENTES)),
    )
    linha = cur.fetchone()
    return linha["total"] if isinstance(linha, dict) else linha[0]


def obter_valor_total_debito(dsn: str, paciente_id: int) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        total = calcular_valor_total_debito(cur, paciente_id)

    return serialize_record({"paciente_id": paciente_id, "valor_total_debito": total})


def list_all_debitos(dsn: str, page: int = 1, limit: int = 50) -> Dict[str, Any]:
    offset = (page - 1) * limit

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute("SELECT COUNT(*) as total FROM debitos")
        total = cur.fetchone()["total"]

        cur.execute(
            """
            SELECT d.*, p.nome as paciente_nome, proc.nome as procedimento_nome
            FROM debitos d
            LEFT JOIN pacientes p ON p.id = d.paciente_id
            LEFT JOIN procedimentos proc ON proc.id = d.procedimento_id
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
            SELECT d.*, u.nome as criado_por_nome, proc.nome as procedimento_nome
            FROM debitos d
            LEFT JOIN usuarios u ON u.id = d.criado_por
            LEFT JOIN procedimentos proc ON proc.id = d.procedimento_id
            WHERE d.paciente_id = %s
            ORDER BY d.data_vencimento DESC
            """,
            (paciente_id,),
        )
        debitos = cur.fetchall()
        valor_total_debito = calcular_valor_total_debito(cur, paciente_id)

    return serialize_record(
        {"debitos": debitos, "valor_total_debito": valor_total_debito}
    )


def _aumentar_debito(
    cur,
    debito_id: int,
    paciente_id: int,
    valor: Any,
    descricao: str,
) -> dict:
    """Método `aumentar` da Fig. 4: soma ao débito pendente em vez de criar outro.

    A descrição nova é anexada à existente para não perder o histórico do que
    originou cada acréscimo. O `procedimento_id` do débito original é mantido:
    a partir do segundo lançamento o débito deixa de representar um único
    procedimento do catálogo.
    """
    from ..errors import NotFoundError

    cur.execute(
        """
        SELECT id, paciente_id, descricao, valor_total, saldo_devedor, status
        FROM debitos
        WHERE id = %s
        """,
        (debito_id,),
    )
    alvo = cur.fetchone()
    if not alvo:
        raise NotFoundError("Débito a incrementar não encontrado")
    if alvo["paciente_id"] != paciente_id:
        raise ValidationError("O débito informado é de outro paciente")
    if alvo["status"] not in STATUS_PENDENTES:
        raise ValidationError(
            "Só é possível somar a um débito em aberto, parcialmente pago ou vencido"
        )

    descricao_final = alvo["descricao"]
    if descricao and descricao not in descricao_final:
        descricao_final = f"{descricao_final} + {descricao}"

    cur.execute(
        """
        UPDATE debitos
        SET valor_total = valor_total + %s,
            saldo_devedor = saldo_devedor + %s,
            descricao = %s
        WHERE id = %s
        RETURNING id, descricao, valor_total, saldo_devedor, data_vencimento, status
        """,
        (valor, valor, descricao_final, debito_id),
    )
    return dict(cur.fetchone())


def create_debito(
    dsn: str, dados: Dict[str, Any], usuario_id: int | None
) -> Dict[str, Any]:
    """Registra um débito, opcionalmente ligado a um procedimento do catálogo.

    Com `procedimento_id`, a descrição e o valor podem ser omitidos: valem o
    nome e o `valor_padrao` do catálogo (método `associarProcedimento` da
    Fig. 4 do TCC).

    Passo 6 da Fig. 3: se o paciente já tem débito pendente, nada é gravado e
    a resposta é 409 com a lista de pendências, para o frontend perguntar se é
    para somar. A decisão volta em `somar_ao_debito_id` (incrementa aquele
    débito) ou `forcar_novo` (registra um débito separado mesmo assim).
    """
    if "paciente_id" not in dados or "data_vencimento" not in dados:
        raise ValidationError("Campos obrigatórios faltando")

    paciente_id = dados["paciente_id"]
    procedimento_id = dados.get("procedimento_id")
    descricao = str(dados.get("descricao", "")).strip()
    valor_total = dados.get("valor_total")
    somar_ao_debito_id = dados.get("somar_ao_debito_id")
    forcar_novo = bool(dados.get("forcar_novo", False))

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        if procedimento_id is not None:
            cur.execute(
                "SELECT nome, valor_padrao, ativo FROM procedimentos WHERE id = %s",
                (procedimento_id,),
            )
            procedimento = cur.fetchone()
            if not procedimento:
                raise ValidationError("Procedimento não encontrado no catálogo")
            if not procedimento["ativo"]:
                raise ValidationError("Este procedimento está inativo")

            # O catálogo preenche o que a requisição não trouxe; um valor
            # explícito continua vencendo (desconto, pacote, reajuste).
            descricao = descricao or procedimento["nome"]
            if valor_total is None:
                valor_total = procedimento["valor_padrao"]

        if not descricao:
            raise ValidationError("Informe a descrição ou um procedimento")
        if valor_total is None:
            raise ValidationError("Informe o valor do débito")
        if float(valor_total) <= 0:
            raise ValidationError("O valor do débito deve ser maior que zero")

        cur.execute("SELECT nome FROM pacientes WHERE id = %s", (paciente_id,))
        paciente = cur.fetchone()
        paciente_nome = paciente["nome"] if paciente else f"paciente #{paciente_id}"

        # Passo 6: sem decisão do usuário, a duplicidade barra a gravação.
        if somar_ao_debito_id is None and not forcar_novo:
            pendentes = listar_debitos_pendentes(cur, paciente_id)
            if pendentes:
                raise ConflictError(
                    f"{paciente_nome} já possui débito pendente",
                    error_code="debito_pendente_existente",
                    detalhes=serialize_record(
                        {
                            "paciente_id": paciente_id,
                            "paciente_nome": paciente_nome,
                            "debitos_pendentes": pendentes,
                            "valor_total_debito": calcular_valor_total_debito(
                                cur, paciente_id
                            ),
                        }
                    ),
                )

        if somar_ao_debito_id is not None:
            debito = _aumentar_debito(
                cur, int(somar_ao_debito_id), paciente_id, valor_total, descricao
            )
            incrementado = True
        else:
            cur.execute(
                """
                INSERT INTO debitos (paciente_id, descricao, valor_total, saldo_devedor,
                                     data_vencimento, criado_por, procedimento_id)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                RETURNING id, descricao, valor_total, saldo_devedor,
                          data_vencimento, status
                """,
                (
                    paciente_id,
                    descricao,
                    valor_total,
                    valor_total,
                    dados["data_vencimento"],
                    usuario_id,
                    procedimento_id,
                ),
            )
            debito = dict(cur.fetchone())
            incrementado = False

        # Passo 7: o total do paciente é lido dos débitos, não guardado nele.
        valor_total_debito = calcular_valor_total_debito(cur, paciente_id)

        # Passo 8 da Fig. 3: notificar a equipe do lançamento.
        if incrementado:
            titulo = (
                f"Débito aumentado em "
                f"{notificacoes_service.formatar_moeda(valor_total)} — {paciente_nome}"
            )
            corpo = (
                f"{descricao} · saldo devedor agora é "
                f"{notificacoes_service.formatar_moeda(debito['saldo_devedor'])}."
            )
        else:
            titulo = (
                f"Novo débito de "
                f"{notificacoes_service.formatar_moeda(debito['valor_total'])} — "
                f"{paciente_nome}"
            )
            corpo = (
                f"{descricao} · vencimento em "
                f"{notificacoes_service.formatar_data(debito['data_vencimento'])}."
            )

        notificacoes_service.criar_notificacao_para_perfis(
            cur,
            notificacoes_service.PERFIS_FINANCEIRO,
            notificacoes_service.TIPO_DEBITO_CRIADO,
            titulo,
            corpo,
            notificacoes_service.PRIORIDADE_NORMAL,
            excluir_usuario_id=usuario_id,
        )

    return {
        "mensagem": (
            "Débito existente aumentado com sucesso"
            if incrementado
            else "Débito criado com sucesso"
        ),
        "incrementado": incrementado,
        "debito": serialize_record(debito),
        "valor_total_debito": serialize_record(valor_total_debito),
    }


def update_debito(dsn: str, debito_id: int, dados: Dict[str, Any]) -> Dict[str, Any]:
    allowed = {
        "descricao",
        "valor_total",
        "saldo_devedor",
        "data_vencimento",
        "status",
        "procedimento_id",
    }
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

        if debito["status"] == "parcelado":
            raise ValidationError(
                "Este débito foi parcelado — registre o pagamento nas parcelas"
            )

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
