from __future__ import annotations

import logging
from datetime import date
from decimal import Decimal
from typing import Any, Dict, List, Optional, Sequence

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import NotFoundError
from ..utils.serializers import serialize_record

logger = logging.getLogger(__name__)

# Tipos usados pelos geradores automáticos. `notificacoes.tipo` é VARCHAR livre
# no banco, então a lista serve de contrato entre backend e frontend (define o
# ícone e a cor na central de notificações).
TIPO_DEBITO_CRIADO = "debito_criado"
TIPO_PARCELA_A_VENCER = "parcela_a_vencer"
TIPO_PARCELA_VENCIDA = "parcela_vencida"
TIPO_COBRANCA = "cobranca"
TIPO_CONSULTA_DO_DIA = "consulta_do_dia"
TIPO_AGENDAMENTO_CRIADO = "agendamento_criado"
TIPO_AGENDAMENTO_CANCELADO = "agendamento_cancelado"

# prioridade: 1 = normal, 2 = alta, 3 = urgente
PRIORIDADE_NORMAL = 1
PRIORIDADE_ALTA = 2
PRIORIDADE_URGENTE = 3

# Quem recebe cada família de aviso.
PERFIS_FINANCEIRO = ("admin", "secretaria")
PERFIS_EQUIPE = ("admin", "dentista", "secretaria")


def formatar_moeda(valor: Any) -> str:
    """R$ 1.234,56 — formatação pt-BR sem depender de locale do sistema."""
    if valor is None:
        return "R$ 0,00"
    texto = f"{Decimal(str(valor)):,.2f}"
    # en-US -> pt-BR: troca separadores em uma passada.
    texto = texto.replace(",", "\x00").replace(".", ",").replace("\x00", ".")
    return f"R$ {texto}"


def formatar_data(valor: Any) -> str:
    """dd/mm/aaaa, aceitando date/datetime ou string ISO."""
    if valor is None:
        return "—"
    if isinstance(valor, str):
        try:
            valor = date.fromisoformat(valor[:10])
        except ValueError:
            return valor
    return valor.strftime("%d/%m/%Y")


# ── Escrita (usada pelos ganchos dos outros serviços) ────────────────────────
#
# As funções abaixo recebem um `cur` já aberto em vez de um DSN: assim a
# notificação entra na MESMA transação da operação que a originou. Se o débito
# falhar e sofrer rollback, a notificação sobre ele não sobra no banco.


def criar_notificacao(
    cur,
    usuario_id: int,
    tipo: str,
    titulo: str,
    mensagem: str,
    prioridade: int = PRIORIDADE_NORMAL,
) -> Optional[int]:
    """Insere uma notificação na transação corrente. Retorna o id criado."""
    if not usuario_id:
        return None

    cur.execute(
        """
        INSERT INTO notificacoes (usuario_id, tipo, titulo, mensagem, prioridade)
        VALUES (%s, %s, %s, %s, %s)
        RETURNING id
        """,
        (usuario_id, tipo, titulo, mensagem, prioridade),
    )
    row = cur.fetchone()
    # O cursor pode ser RealDictCursor ou o padrão, dependendo do chamador.
    return row["id"] if isinstance(row, dict) else row[0]


def criar_notificacao_para_perfis(
    cur,
    perfis: Sequence[str],
    tipo: str,
    titulo: str,
    mensagem: str,
    prioridade: int = PRIORIDADE_NORMAL,
    excluir_usuario_id: Optional[int] = None,
) -> List[int]:
    """Notifica todos os usuários ativos dos perfis informados.

    `excluir_usuario_id` evita notificar quem executou a própria ação.
    """
    if not perfis:
        return []

    cur.execute(
        """
        SELECT id FROM usuarios
        WHERE ativo = TRUE
          AND tipo_usuario = ANY(%s::tipo_usuario[])
          AND (%s::int IS NULL OR id <> %s::int)
        """,
        (list(perfis), excluir_usuario_id, excluir_usuario_id),
    )
    linhas = cur.fetchall()
    destinatarios = [linha["id"] if isinstance(linha, dict) else linha[0] for linha in linhas]

    criadas: List[int] = []
    for usuario_id in destinatarios:
        novo_id = criar_notificacao(
            cur, usuario_id, tipo, titulo, mensagem, prioridade
        )
        if novo_id is not None:
            criadas.append(novo_id)
    return criadas


def ja_notificado(
    cur,
    usuario_id: int,
    tipo: str,
    titulo: str,
    apenas_hoje: bool = False,
) -> bool:
    """Evita duplicatas quando a rotina diária roda mais de uma vez.

    Com `apenas_hoje=True` a checagem se limita ao dia corrente (consultas do
    dia); sem ele, a notificação é única para sempre (uma parcela só vence uma
    vez).
    """
    query = """
        SELECT 1 FROM notificacoes
        WHERE usuario_id = %s AND tipo = %s AND titulo = %s
    """
    params: List[Any] = [usuario_id, tipo, titulo]
    if apenas_hoje:
        query += " AND data_criacao::date = CURRENT_DATE"
    query += " LIMIT 1"

    cur.execute(query, params)
    return cur.fetchone() is not None


def notificar_perfis_sem_duplicar(
    cur,
    perfis: Sequence[str],
    tipo: str,
    titulo: str,
    mensagem: str,
    prioridade: int = PRIORIDADE_NORMAL,
    apenas_hoje: bool = False,
) -> int:
    """Como `criar_notificacao_para_perfis`, mas pulando quem já foi avisado."""
    cur.execute(
        """
        SELECT id FROM usuarios
        WHERE ativo = TRUE AND tipo_usuario = ANY(%s::tipo_usuario[])
        """,
        (list(perfis),),
    )
    linhas = cur.fetchall()
    destinatarios = [linha["id"] if isinstance(linha, dict) else linha[0] for linha in linhas]

    total = 0
    for usuario_id in destinatarios:
        if ja_notificado(cur, usuario_id, tipo, titulo, apenas_hoje):
            continue
        if criar_notificacao(cur, usuario_id, tipo, titulo, mensagem, prioridade):
            total += 1
    return total


# ── Leitura ───────────────────────────────────────────────────────────────────


def listar_notificacoes(
    dsn: str,
    usuario_id: int,
    apenas_nao_lidas: bool,
    limit: int = 20,
) -> Dict[str, Any]:
    query = "SELECT * FROM notificacoes WHERE usuario_id = %s"
    params: List[Any] = [usuario_id]
    if apenas_nao_lidas:
        query += " AND lida = FALSE"
    query += " ORDER BY lida ASC, prioridade DESC, data_criacao DESC LIMIT %s"
    params.append(limit)

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(query, params)
        notificacoes = cur.fetchall()

        cur.execute(
            "SELECT COUNT(*) AS total FROM notificacoes WHERE usuario_id = %s AND lida = FALSE",
            (usuario_id,),
        )
        nao_lidas = cur.fetchone()["total"]

    return serialize_record({"notificacoes": notificacoes, "nao_lidas": nao_lidas})


def contar_nao_lidas(dsn: str, usuario_id: int) -> Dict[str, int]:
    with get_connection(dsn) as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT COUNT(*) FROM notificacoes WHERE usuario_id = %s AND lida = FALSE",
            (usuario_id,),
        )
        total = cur.fetchone()[0]

    return {"nao_lidas": total}


def marcar_como_lida(dsn: str, notificacao_id: int, usuario_id: int) -> Dict[str, Any]:
    """Método `marcarComoLida` da classe Notificacao (Fig. 4 do TCC)."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            """
            UPDATE notificacoes
            SET lida = TRUE, data_leitura = CURRENT_TIMESTAMP
            WHERE id = %s AND usuario_id = %s
            RETURNING id, lida, data_leitura
            """,
            (notificacao_id, usuario_id),
        )
        notificacao = cur.fetchone()
        if not notificacao:
            # Também cobre a tentativa de ler notificação de outro usuário.
            raise NotFoundError("Notificação não encontrada")

        cur.execute(
            "SELECT COUNT(*) AS total FROM notificacoes WHERE usuario_id = %s AND lida = FALSE",
            (usuario_id,),
        )
        nao_lidas = cur.fetchone()["total"]

    return serialize_record(
        {
            "mensagem": "Notificação marcada como lida",
            "notificacao": notificacao,
            "nao_lidas": nao_lidas,
        }
    )


def marcar_todas_como_lidas(dsn: str, usuario_id: int) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor()
        cur.execute(
            """
            UPDATE notificacoes
            SET lida = TRUE, data_leitura = CURRENT_TIMESTAMP
            WHERE usuario_id = %s AND lida = FALSE
            """,
            (usuario_id,),
        )
        atualizadas = cur.rowcount

    return {
        "mensagem": f"{atualizadas} notificação(ões) marcada(s) como lida(s)",
        "atualizadas": atualizadas,
        "nao_lidas": 0,
    }


# ── Rotina diária ─────────────────────────────────────────────────────────────


def gerar_notificacoes_do_dia(dsn: str) -> Dict[str, int]:
    """Gera as notificações de "consultas do dia" para cada dentista.

    Idempotente: rodar duas vezes no mesmo dia não duplica nada.
    """
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute(
            """
            SELECT a.dentista_id, u.nome AS dentista_nome, COUNT(*) AS total,
                   MIN(a.hora_agendamento) AS primeira_hora
            FROM agendamentos a
            JOIN usuarios u ON u.id = a.dentista_id
            WHERE a.data_agendamento = CURRENT_DATE
              AND a.status IN ('pendente', 'confirmado')
              AND u.ativo = TRUE
            GROUP BY a.dentista_id, u.nome
            """
        )
        agendas = cur.fetchall()

        criadas = 0
        for agenda in agendas:
            titulo = f"Você tem {agenda['total']} consulta(s) hoje"
            if ja_notificado(
                cur,
                agenda["dentista_id"],
                TIPO_CONSULTA_DO_DIA,
                titulo,
                apenas_hoje=True,
            ):
                continue

            primeira = agenda["primeira_hora"]
            hora_txt = primeira.strftime("%H:%M") if primeira else "—"
            mensagem = (
                f"Agenda de hoje: {agenda['total']} consulta(s), "
                f"a primeira às {hora_txt}."
            )
            if criar_notificacao(
                cur,
                agenda["dentista_id"],
                TIPO_CONSULTA_DO_DIA,
                titulo,
                mensagem,
                PRIORIDADE_ALTA,
            ):
                criadas += 1

    return {"notificacoes_criadas": criadas}
