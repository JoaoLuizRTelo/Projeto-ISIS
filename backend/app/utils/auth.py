from __future__ import annotations

import functools
from typing import Any, Callable, TypeVar

import jwt
from flask import current_app, request

from ..errors import AuthError

F = TypeVar("F", bound=Callable[..., Any])


def require_token(func: F) -> F:
    """Decorator to enforce JWT authentication."""

    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any):
        auth_header = request.headers.get("Authorization")
        if not auth_header:
            raise AuthError("Token ausente")

        try:
            scheme, token = auth_header.split()
            if scheme.lower() != "bearer":
                raise ValueError("Formato de token inválido")
        except ValueError as exc:
            raise AuthError("Cabeçalho Authorization inválido") from exc

        try:
            payload = jwt.decode(
                token,
                current_app.config["JWT_SECRET_KEY"],
                algorithms=["HS256"],
            )
        except Exception as exc:
            raise AuthError("Token inválido ou expirado") from exc

        request.usuario_id = payload.get("usuario_id")
        request.tipo_usuario = payload.get("tipo_usuario")
        return func(*args, **kwargs)

    return wrapper  # type: ignore[return-value]
