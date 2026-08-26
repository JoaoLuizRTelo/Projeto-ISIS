from __future__ import annotations

from typing import Any, Dict, List

import psycopg2.errors
from psycopg2.extras import RealDictCursor
from werkzeug.security import generate_password_hash

from ..db import get_connection
from ..errors import ConflictError, NotFoundError, ValidationError
from ..utils.auth import PERFIS
from ..utils.serializers import serialize_record

SENHA_MIN_CARACTERES = 8

# `senha_hash` nunca sai do serviço.
CAMPOS_PUBLICOS = "id, nome, email, tipo_usuario, ativo, data_criacao, data_atualizacao"


def listar_usuarios(dsn: str, incluir_inativos: bool = False) -> Dict[str, List[dict]]:
    query = f"SELECT {CAMPOS_PUBLICOS} FROM usuarios"
    if not incluir_inativos:
        query += " WHERE ativo = TRUE"
    query += " ORDER BY nome"

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(query)
        usuarios = cur.fetchall()

    return serialize_record({"usuarios": usuarios})


def listar_dentistas(dsn: str) -> Dict[str, List[dict]]:
    """Usado pelo formulário de agendamento para escolher o profissional."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            """
            SELECT id, nome, email FROM usuarios
            WHERE ativo = TRUE AND tipo_usuario = 'dentista'
            ORDER BY nome
            """
        )
        dentistas = cur.fetchall()

    return serialize_record({"dentistas": dentistas})


def obter_usuario(dsn: str, usuario_id: int) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            f"SELECT {CAMPOS_PUBLICOS} FROM usuarios WHERE id = %s", (usuario_id,)
        )
        usuario = cur.fetchone()
        if not usuario:
            raise NotFoundError("Usuário não encontrado")

    return serialize_record({"usuario": usuario})


def criar_usuario(dsn: str, dados: Dict[str, Any]) -> Dict[str, Any]:
    nome = str(dados.get("nome", "")).strip()
    email = str(dados.get("email", "")).strip().lower()
    senha = str(dados.get("senha", ""))
    tipo_usuario = str(dados.get("tipo_usuario", "secretaria")).strip()

    if not nome or not email or not senha:
        raise ValidationError("Nome, e-mail e senha são obrigatórios")

    if len(senha) < SENHA_MIN_CARACTERES:
        raise ValidationError(
            f"A senha deve ter pelo menos {SENHA_MIN_CARACTERES} caracteres"
        )

    if tipo_usuario not in PERFIS:
        raise ValidationError(f"Perfil inválido. Use um de: {', '.join(PERFIS)}")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        try:
            cur.execute(
                f"""
                INSERT INTO usuarios (nome, email, senha_hash, tipo_usuario)
                VALUES (%s, %s, %s, %s)
                RETURNING {CAMPOS_PUBLICOS}
                """,
                (nome, email, generate_password_hash(senha), tipo_usuario),
            )
            usuario = cur.fetchone()
        except psycopg2.errors.UniqueViolation as exc:
            raise ConflictError("Já existe um usuário com esse e-mail") from exc

    return serialize_record(
        {"mensagem": "Usuário criado com sucesso", "usuario": usuario}
    )


def atualizar_usuario(
    dsn: str, usuario_id: int, dados: Dict[str, Any], usuario_logado_id: int | None
) -> Dict[str, Any]:
    """Atualiza nome, e-mail, perfil, status e (opcionalmente) a senha.

    Um admin não pode rebaixar o próprio perfil nem se desativar — sem isso a
    clínica pode ficar sem nenhum administrador.
    """
    campos: List[str] = []
    valores: List[Any] = []

    if "nome" in dados:
        nome = str(dados["nome"]).strip()
        if not nome:
            raise ValidationError("O nome não pode ficar vazio")
        campos.append("nome = %s")
        valores.append(nome)

    if "email" in dados:
        email = str(dados["email"]).strip().lower()
        if not email:
            raise ValidationError("O e-mail não pode ficar vazio")
        campos.append("email = %s")
        valores.append(email)

    if "tipo_usuario" in dados:
        tipo_usuario = str(dados["tipo_usuario"]).strip()
        if tipo_usuario not in PERFIS:
            raise ValidationError(f"Perfil inválido. Use um de: {', '.join(PERFIS)}")
        if usuario_id == usuario_logado_id and tipo_usuario != "admin":
            raise ValidationError("Você não pode alterar o seu próprio perfil")
        campos.append("tipo_usuario = %s")
        valores.append(tipo_usuario)

    if "ativo" in dados:
        ativo = bool(dados["ativo"])
        if usuario_id == usuario_logado_id and not ativo:
            raise ValidationError("Você não pode desativar a sua própria conta")
        campos.append("ativo = %s")
        valores.append(ativo)

    if dados.get("senha"):
        senha = str(dados["senha"])
        if len(senha) < SENHA_MIN_CARACTERES:
            raise ValidationError(
                f"A senha deve ter pelo menos {SENHA_MIN_CARACTERES} caracteres"
            )
        campos.append("senha_hash = %s")
        valores.append(generate_password_hash(senha))

    if not campos:
        raise ValidationError("Nenhum campo válido para atualizar")

    campos.append("data_atualizacao = CURRENT_TIMESTAMP")
    valores.append(usuario_id)

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        try:
            cur.execute(
                f"""
                UPDATE usuarios SET {', '.join(campos)}
                WHERE id = %s
                RETURNING {CAMPOS_PUBLICOS}
                """,
                valores,
            )
            usuario = cur.fetchone()
        except psycopg2.errors.UniqueViolation as exc:
            raise ConflictError("Já existe um usuário com esse e-mail") from exc

        if not usuario:
            raise NotFoundError("Usuário não encontrado")

    return serialize_record(
        {"mensagem": "Usuário atualizado com sucesso", "usuario": usuario}
    )


def desativar_usuario(
    dsn: str, usuario_id: int, usuario_logado_id: int | None
) -> Dict[str, Any]:
    """Inativa em vez de excluir: `usuarios` é referenciado por agendamentos,
    débitos, pagamentos e log de auditoria — apagar quebraria o histórico.
    """
    if usuario_id == usuario_logado_id:
        raise ValidationError("Você não pode desativar a sua própria conta")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            f"""
            UPDATE usuarios
            SET ativo = FALSE, data_atualizacao = CURRENT_TIMESTAMP
            WHERE id = %s
            RETURNING {CAMPOS_PUBLICOS}
            """,
            (usuario_id,),
        )
        usuario = cur.fetchone()
        if not usuario:
            raise NotFoundError("Usuário não encontrado")

    return serialize_record(
        {"mensagem": "Usuário desativado com sucesso", "usuario": usuario}
    )
