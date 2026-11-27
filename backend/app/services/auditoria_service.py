"""Consulta da trilha de auditoria (`log_atividades`) — tela do administrador.

A trilha é gravada pelo trigger `registrar_log_auditoria` (com autoria e IP
publicados por app/db.py) e pelos registros explícitos de exportação,
consentimento, anonimização e lembrete de cobrança.
"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ValidationError
from ..utils.serializers import serialize_record

LIMITE_MAXIMO = 200


def _data(valor: Any, campo: str) -> date | None:
    if valor in (None, ""):
        return None
    try:
        return date.fromisoformat(str(valor)[:10])
    except ValueError as exc:
        raise ValidationError(f"Data inválida em {campo}") from exc


def _inteiro(valor: Any, campo: str) -> int | None:
    if valor in (None, ""):
        return None
    try:
        return int(valor)
    except (TypeError, ValueError) as exc:
        raise ValidationError(f"Filtro inválido: {campo}") from exc


def listar(dsn: str, filtros: Dict[str, Any]) -> Dict[str, Any]:
    """Filtros: tabela, tipo, usuario_id, registro_id, paciente_id, inicio, fim, pagina, limite.

    `paciente_id` junta tudo o que tocou o paciente: o cadastro e as linhas de
    outras tabelas cujo `paciente_id` é ele (débitos, agenda, prontuário...).
    """
    pagina = max(_inteiro(filtros.get("pagina"), "pagina") or 1, 1)
    limite = min(max(_inteiro(filtros.get("limite"), "limite") or 50, 1), LIMITE_MAXIMO)
    paciente_id = _inteiro(filtros.get("paciente_id"), "paciente")

    condicoes: List[str] = []
    params: List[Any] = []
    if filtros.get("tabela"):
        condicoes.append("l.tabela_afetada = %s")
        params.append(filtros["tabela"])
    if filtros.get("tipo"):
        condicoes.append("l.tipo_operacao = %s")
        params.append(filtros["tipo"])
    usuario_id = _inteiro(filtros.get("usuario_id"), "usuario")
    if usuario_id:
        condicoes.append("l.usuario_id = %s")
        params.append(usuario_id)
    registro_id = _inteiro(filtros.get("registro_id"), "registro")
    if registro_id:
        condicoes.append("l.registro_id = %s")
        params.append(registro_id)
    if paciente_id:
        condicoes.append(
            """(
                (l.tabela_afetada = 'pacientes' AND l.registro_id = %s)
                OR (l.dados_novos ->> 'paciente_id')::int = %s
                OR (l.dados_anteriores ->> 'paciente_id')::int = %s
            )"""
        )
        params += [paciente_id] * 3
    inicio = _data(filtros.get("inicio"), "inicio")
    if inicio:
        condicoes.append("l.data_criacao >= %s")
        params.append(inicio)
    fim = _data(filtros.get("fim"), "fim")
    if fim:
        condicoes.append("l.data_criacao < %s::date + 1")
        params.append(fim)

    where = f"WHERE {' AND '.join(condicoes)}" if condicoes else ""

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(f"SELECT COUNT(*) AS total FROM log_atividades l {where}", params)
        total = cur.fetchone()["total"]
        cur.execute(
            f"""
            SELECT l.id, l.data_criacao, l.tabela_afetada, l.registro_id,
                   l.tipo_operacao, l.descricao, l.endereco_ip, l.usuario_id,
                   u.nome AS usuario_nome, u.tipo_usuario::text AS usuario_perfil,
                   l.dados_anteriores, l.dados_novos
            FROM log_atividades l
            LEFT JOIN usuarios u ON u.id = l.usuario_id
            {where}
            ORDER BY l.data_criacao DESC, l.id DESC
            LIMIT %s OFFSET %s
            """,
            params + [limite, (pagina - 1) * limite],
        )
        registros = cur.fetchall()

        cur.execute(
            "SELECT DISTINCT tabela_afetada FROM log_atividades ORDER BY 1"
        )
        tabelas = [linha["tabela_afetada"] for linha in cur.fetchall()]
        cur.execute("SELECT DISTINCT tipo_operacao FROM log_atividades ORDER BY 1")
        tipos = [linha["tipo_operacao"] for linha in cur.fetchall()]

    for registro in registros:
        registro["campos_alterados"] = _campos_alterados(
            registro["dados_anteriores"], registro["dados_novos"]
        )

    return serialize_record(
        {
            "registros": registros,
            "total": total,
            "pagina": pagina,
            "limite": limite,
            "tabelas": tabelas,
            "tipos": tipos,
        }
    )


IGNORADOS = {"data_atualizacao", "updated_at"}


def _campos_alterados(antes: Any, depois: Any) -> List[str]:
    if not isinstance(antes, dict) or not isinstance(depois, dict):
        return []
    return sorted(
        chave
        for chave in set(antes) | set(depois)
        if chave not in IGNORADOS and antes.get(chave) != depois.get(chave)
    )
