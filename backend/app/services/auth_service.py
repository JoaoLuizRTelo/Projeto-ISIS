from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Tuple

import jwt
from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import AuthError
from ..utils.serializers import serialize_record


def login_user(
    dsn: str, email: str, password: str, jwt_secret: str
) -> Tuple[str, dict[str, Any]]:
    """Authenticate a user and return JWT plus user info."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            "SELECT id, nome, email, tipo_usuario FROM usuarios WHERE email = %s AND ativo = TRUE",
            (email,),
        )
        usuario = cur.fetchone()

        if not usuario:
            raise AuthError("Usuário não encontrado")

        # WARNING: replace with hashed password check in production
        if password != "admin123":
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
