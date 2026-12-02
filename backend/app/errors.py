from __future__ import annotations

import logging
from typing import Any

from flask import Flask, jsonify
from werkzeug.exceptions import HTTPException

logger = logging.getLogger(__name__)


class APIError(Exception):
    status_code: int = 400
    error_code: str = "api_error"

    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        error_code: str | None = None,
        detalhes: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        if status_code is not None:
            self.status_code = status_code
        if error_code is not None:
            self.error_code = error_code
        self.message = message
        # Dados extras para o frontend decidir o que fazer (ex.: a lista de
        # débitos pendentes quando o cadastro de débito devolve 409).
        self.detalhes = detalhes

    def to_dict(self) -> dict[str, Any]:
        resposta: dict[str, Any] = {"erro": self.message, "codigo": self.error_code}
        if self.detalhes is not None:
            resposta["detalhes"] = self.detalhes
        return resposta


class ValidationError(APIError):
    status_code = 400
    error_code = "validation_error"


class AuthError(APIError):
    status_code = 401
    error_code = "auth_error"


class ForbiddenError(APIError):
    status_code = 403
    error_code = "forbidden"


class NotFoundError(APIError):
    status_code = 404
    error_code = "not_found"


class ConflictError(APIError):
    status_code = 409
    error_code = "conflict"


class DatabaseError(APIError):
    status_code = 500
    error_code = "database_error"


class ServiceUnavailableError(APIError):
    status_code = 503
    error_code = "service_unavailable"


def register_error_handlers(app: Flask) -> None:
    """Register global error handlers."""

    @app.errorhandler(APIError)
    def handle_api_error(error: APIError):  # type: ignore[override]
        logger.warning("APIError: %s", error)
        response = jsonify(error.to_dict())
        response.status_code = error.status_code
        return response

    @app.errorhandler(HTTPException)
    def handle_http_exception(error: HTTPException):
        logger.warning("HTTPException: %s", error)
        response = jsonify({"erro": error.description, "codigo": "http_error"})
        response.status_code = error.code or 500
        return response

    @app.errorhandler(Exception)
    def handle_generic_exception(error: Exception):  # type: ignore[override]
        logger.exception("Unhandled exception")
        response = jsonify(
            {"erro": "Erro interno do servidor", "codigo": "internal_error"}
        )
        response.status_code = 500
        return response
