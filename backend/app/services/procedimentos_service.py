from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional

import psycopg2.errors
from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ConflictError, NotFoundError, ValidationError
from ..utils.serializers import serialize_record


def _valor_decimal(valor: Any, campo: str) -> Decimal:
    try:
        convertido = Decimal(str(valor))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValidationError(f"{campo} inválido") from exc
    if convertido < 0:
        raise ValidationError(f"{campo} não pode ser negativo")
    return convertido.quantize(Decimal("0.01"))


# ── Catálogo ──────────────────────────────────────────────────────────────────


def listar_procedimentos(
    dsn: str, incluir_inativos: bool = False
) -> Dict[str, List[dict]]:
    query = "SELECT * FROM procedimentos"
    if not incluir_inativos:
        query += " WHERE ativo = TRUE"
    query += " ORDER BY nome"

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(query)
        procedimentos = cur.fetchall()

    return serialize_record({"procedimentos": procedimentos})


def obter_procedimento(dsn: str, procedimento_id: int) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("SELECT * FROM procedimentos WHERE id = %s", (procedimento_id,))
        procedimento = cur.fetchone()
        if not procedimento:
            raise NotFoundError("Procedimento não encontrado")

    return serialize_record({"procedimento": procedimento})


def criar_procedimento(dsn: str, dados: Dict[str, Any]) -> Dict[str, Any]:
    nome = str(dados.get("nome", "")).strip()
    if not nome:
        raise ValidationError("O nome do procedimento é obrigatório")

    if "valor_padrao" not in dados:
        raise ValidationError("O valor padrão é obrigatório")
    valor_padrao = _valor_decimal(dados["valor_padrao"], "Valor padrão")

    tempo = dados.get("tempo_estimado_minutos")
    if tempo is not None:
        tempo = int(tempo)
        if tempo <= 0:
            raise ValidationError("O tempo estimado deve ser maior que zero")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # Não há UNIQUE em `nome` no banco; a checagem evita catálogo duplicado
        # sem exigir uma migração de constraint.
        cur.execute(
            "SELECT id FROM procedimentos WHERE LOWER(nome) = LOWER(%s)", (nome,)
        )
        if cur.fetchone():
            raise ConflictError("Já existe um procedimento com esse nome")

        cur.execute(
            """
            INSERT INTO procedimentos
                (nome, descricao, valor_padrao, tempo_estimado_minutos)
            VALUES (%s, %s, %s, %s)
            RETURNING *
            """,
            (
                nome,
                str(dados.get("descricao", "")).strip() or None,
                valor_padrao,
                tempo,
            ),
        )
        procedimento = cur.fetchone()

    return serialize_record(
        {"mensagem": "Procedimento criado com sucesso", "procedimento": procedimento}
    )


def atualizar_procedimento(
    dsn: str, procedimento_id: int, dados: Dict[str, Any]
) -> Dict[str, Any]:
    campos: List[str] = []
    valores: List[Any] = []

    if "nome" in dados:
        nome = str(dados["nome"]).strip()
        if not nome:
            raise ValidationError("O nome não pode ficar vazio")
        campos.append("nome = %s")
        valores.append(nome)

    if "descricao" in dados:
        campos.append("descricao = %s")
        valores.append(str(dados["descricao"]).strip() or None)

    if "valor_padrao" in dados:
        campos.append("valor_padrao = %s")
        valores.append(_valor_decimal(dados["valor_padrao"], "Valor padrão"))

    if "tempo_estimado_minutos" in dados:
        tempo = dados["tempo_estimado_minutos"]
        if tempo is not None:
            tempo = int(tempo)
            if tempo <= 0:
                raise ValidationError("O tempo estimado deve ser maior que zero")
        campos.append("tempo_estimado_minutos = %s")
        valores.append(tempo)

    if "ativo" in dados:
        campos.append("ativo = %s")
        valores.append(bool(dados["ativo"]))

    if not campos:
        raise ValidationError("Nenhum campo válido para atualizar")

    valores.append(procedimento_id)

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        if "nome" in dados:
            cur.execute(
                "SELECT id FROM procedimentos WHERE LOWER(nome) = LOWER(%s) AND id <> %s",
                (str(dados["nome"]).strip(), procedimento_id),
            )
            if cur.fetchone():
                raise ConflictError("Já existe um procedimento com esse nome")

        cur.execute(
            f"UPDATE procedimentos SET {', '.join(campos)} WHERE id = %s RETURNING *",
            valores,
        )
        procedimento = cur.fetchone()
        if not procedimento:
            raise NotFoundError("Procedimento não encontrado")

    return serialize_record(
        {
            "mensagem": "Procedimento atualizado com sucesso",
            "procedimento": procedimento,
        }
    )


def desativar_procedimento(dsn: str, procedimento_id: int) -> Dict[str, Any]:
    """Inativa em vez de excluir: agendamentos e débitos já registrados
    referenciam o procedimento e precisam continuar legíveis."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            "UPDATE procedimentos SET ativo = FALSE WHERE id = %s RETURNING *",
            (procedimento_id,),
        )
        procedimento = cur.fetchone()
        if not procedimento:
            raise NotFoundError("Procedimento não encontrado")

    return serialize_record(
        {
            "mensagem": "Procedimento desativado com sucesso",
            "procedimento": procedimento,
        }
    )


# ── Procedimentos de um agendamento (passo 4 da Fig. 3) ───────────────────────


def listar_do_agendamento(dsn: str, agendamento_id: int) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        procedimentos = _consultar_do_agendamento(cur, agendamento_id)
        total = sum(Decimal(str(p["valor_realizado"] or 0)) for p in procedimentos)

    return serialize_record(
        {"procedimentos": procedimentos, "valor_total": total}
    )


def _consultar_do_agendamento(cur, agendamento_id: int) -> List[dict]:
    cur.execute(
        """
        SELECT pa.id, pa.agendamento_id, pa.procedimento_id, pa.valor_realizado,
               pa.realizado, p.nome, p.descricao, p.valor_padrao,
               p.tempo_estimado_minutos
        FROM procedimento_agendamento pa
        JOIN procedimentos p ON p.id = pa.procedimento_id
        WHERE pa.agendamento_id = %s
        ORDER BY p.nome
        """,
        (agendamento_id,),
    )
    return cur.fetchall()


def definir_do_agendamento(
    dsn: str, agendamento_id: int, itens: List[Dict[str, Any]]
) -> Dict[str, Any]:
    """Substitui o conjunto de procedimentos do agendamento pelo informado.

    Trabalha por substituição (e não por inserções incrementais) porque a tela
    envia o estado final da seleção; a tabela tem UNIQUE (agendamento_id,
    procedimento_id), então reenviar o mesmo item não pode virar erro.
    """
    if not isinstance(itens, list):
        raise ValidationError("Envie uma lista de procedimentos")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute("SELECT id FROM agendamentos WHERE id = %s", (agendamento_id,))
        if not cur.fetchone():
            raise NotFoundError("Agendamento não encontrado")

        vistos: set[int] = set()
        normalizados: List[tuple] = []
        for item in itens:
            if "procedimento_id" not in item:
                raise ValidationError("Cada item precisa de procedimento_id")
            procedimento_id = int(item["procedimento_id"])
            if procedimento_id in vistos:
                raise ValidationError(
                    "O mesmo procedimento foi enviado mais de uma vez"
                )
            vistos.add(procedimento_id)

            cur.execute(
                "SELECT id, valor_padrao FROM procedimentos WHERE id = %s",
                (procedimento_id,),
            )
            procedimento = cur.fetchone()
            if not procedimento:
                raise ValidationError(
                    f"Procedimento {procedimento_id} não existe no catálogo"
                )

            # Sem valor informado, vale o preço de tabela.
            valor = item.get("valor_realizado")
            valor_realizado = (
                _valor_decimal(valor, "Valor realizado")
                if valor is not None
                else procedimento["valor_padrao"]
            )
            normalizados.append(
                (
                    agendamento_id,
                    procedimento_id,
                    valor_realizado,
                    bool(item.get("realizado", False)),
                )
            )

        cur.execute(
            "DELETE FROM procedimento_agendamento WHERE agendamento_id = %s",
            (agendamento_id,),
        )
        for linha in normalizados:
            cur.execute(
                """
                INSERT INTO procedimento_agendamento
                    (agendamento_id, procedimento_id, valor_realizado, realizado)
                VALUES (%s, %s, %s, %s)
                """,
                linha,
            )

        procedimentos = _consultar_do_agendamento(cur, agendamento_id)
        total = sum(Decimal(str(p["valor_realizado"] or 0)) for p in procedimentos)

    return serialize_record(
        {
            "mensagem": "Procedimentos do agendamento atualizados",
            "procedimentos": procedimentos,
            "valor_total": total,
        }
    )


def marcar_realizado(
    dsn: str, vinculo_id: int, realizado: bool
) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            """
            UPDATE procedimento_agendamento
            SET realizado = %s
            WHERE id = %s
            RETURNING id, agendamento_id, procedimento_id, valor_realizado, realizado
            """,
            (realizado, vinculo_id),
        )
        vinculo = cur.fetchone()
        if not vinculo:
            raise NotFoundError("Procedimento do agendamento não encontrado")

    return serialize_record(
        {
            "mensagem": "Procedimento atualizado",
            "procedimento": vinculo,
        }
    )
