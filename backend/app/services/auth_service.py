from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Tuple

import jwt
from psycopg2.extras import RealDictCursor
from werkzeug.security import check_password_hash, generate_password_hash

from ..db import get_connection
from ..errors import AuthError, NotFoundError, ValidationError
from ..utils.serializers import serialize_record

# Tamanho mínimo exigido para a nova senha.
SENHA_MIN_CARACTERES = 8


def login_user(
    dsn: str, email: str, password: str, jwt_secret: str
) -> Tuple[str, dict[str, Any]]:
    """Authenticate a user and return JWT plus user info."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            "SELECT id, nome, email, tipo_usuario, senha_hash FROM usuarios WHERE email = %s AND ativo = TRUE",
            (email,),
        )
        usuario = cur.fetchone()

        if not usuario:
            raise AuthError("Usuário não encontrado")

        if not check_password_hash(usuario["senha_hash"], password):
            raise AuthError("Senha incorreta")

        token = jwt.encode(
            {
                "usuario_id": usuario["id"],
                "tipo_usuario": usuario["tipo_usuario"],
                "exp": datetime.utcnow() + timedelta(hours=24),
            },
            jwt_secret,
            algorithm="HS256",
        )

        usuario_dict = {
            "id": usuario["id"],
            "nome": usuario["nome"],
            "email": usuario["email"],
            "tipo_usuario": usuario["tipo_usuario"],
        }

        return token, serialize_record(usuario_dict)


def alterar_senha(
    dsn: str, usuario_id: int | None, senha_atual: str, nova_senha: str
) -> dict[str, Any]:
    """Troca a senha do usuário autenticado.

    Exige a senha atual para que um token vazado não baste para sequestrar a
    conta.
    """
    if not usuario_id:
        raise AuthError("Usuário não identificado")

    if not senha_atual or not nova_senha:
        raise ValidationError("Informe a senha atual e a nova senha")

    if len(nova_senha) < SENHA_MIN_CARACTERES:
        raise ValidationError(
            f"A nova senha deve ter pelo menos {SENHA_MIN_CARACTERES} caracteres"
        )

    if senha_atual == nova_senha:
        raise ValidationError("A nova senha deve ser diferente da atual")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            "SELECT id, senha_hash FROM usuarios WHERE id = %s AND ativo = TRUE",
            (usuario_id,),
        )
        usuario = cur.fetchone()
        if not usuario:
            raise NotFoundError("Usuário não encontrado")

        if not check_password_hash(usuario["senha_hash"], senha_atual):
            raise AuthError("Senha atual incorreta")

        cur.execute(
            """
            UPDATE usuarios
            SET senha_hash = %s, data_atualizacao = CURRENT_TIMESTAMP
            WHERE id = %s
            """,
            (generate_password_hash(nova_senha), usuario_id),
        )

    return {"mensagem": "Senha alterada com sucesso"}
