from __future__ import annotations

import functools
import logging
from typing import Any, Callable, TypeVar

import jwt
from flask import current_app, request

from ..errors import AuthError, ForbiddenError

logger = logging.getLogger(__name__)
security_logger = logging.getLogger("app.security")

F = TypeVar("F", bound=Callable[..., Any])

# Perfis existentes no enum `tipo_usuario` do banco.
PERFIS = ("admin", "dentista", "secretaria", "paciente")

# Atalhos usados nas rotas.
PERFIS_CLINICA = ("admin", "dentista", "secretaria")
PERFIS_FINANCEIRO = ("admin", "secretaria")
# Prontuário (histórico clínico): leitura e escrita só para a equipe clínica.
PERFIS_PRONTUARIO = ("admin", "dentista")


def _autenticar() -> None:
    """Valida o Bearer token e publica o usuário em `request`.

    Levanta AuthError quando o cabeçalho está ausente, malformado ou o token
    é inválido/expirado.
    """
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


def require_token(func: F) -> F:
    """Decorator to enforce JWT authentication."""

    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any):
        _autenticar()
        return func(*args, **kwargs)

    return wrapper  # type: ignore[return-value]


def require_role(*roles: str) -> Callable[[F], F]:
    """Autentica e exige que `tipo_usuario` esteja entre `roles`.

    Substitui `require_token` nas rotas sensíveis — não empilhe os dois.
    Toda negativa é registrada em `app.security` (caso de teste CT-004).
    """
    perfis_invalidos = set(roles) - set(PERFIS)
    if perfis_invalidos:
        raise ValueError(f"Perfis desconhecidos: {sorted(perfis_invalidos)}")

    def decorator(func: F) -> F:
        @functools.wraps(func)
        def wrapper(*args: Any, **kwargs: Any):
            _autenticar()
            tipo_usuario = getattr(request, "tipo_usuario", None)
            if tipo_usuario not in roles:
                security_logger.warning(
                    "ACESSO_NEGADO usuario_id=%s tipo_usuario=%s %s %s ip=%s perfis_exigidos=%s",
                    getattr(request, "usuario_id", None),
                    tipo_usuario,
                    request.method,
                    request.path,
                    request.remote_addr,
                    ",".join(roles),
                )
                raise ForbiddenError(
                    "Seu perfil não tem permissão para executar esta ação"
                )
            return func(*args, **kwargs)

        return wrapper  # type: ignore[return-value]

    return decorator
