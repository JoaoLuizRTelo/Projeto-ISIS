from __future__ import annotations

import os
import logging
import time
from flask import Flask, g, request
from flask_cors import CORS

from .config import get_config
from .errors import register_error_handlers
from .logging_config import configure_logging
from .routes import register_blueprints
from .utils.json_encoder import CustomJSONEncoder


def create_app(env_name: str | None = None) -> Flask:
    """Application factory."""
    app = Flask(__name__)
    config_obj = get_config(env_name)
    app.config.from_object(config_obj)

    # Registra o JSON encoder customizado para Decimal, date e time
    app.json_encoder = CustomJSONEncoder

    CORS(
        app,
        origins=["http://localhost:3000"],
        supports_credentials=True,
        allow_headers=["Content-Type", "Authorization"],
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        # Sem isto o navegador esconde o nome do arquivo dos downloads
        # (contrato em PDF, exportação de dados).
        expose_headers=["Content-Disposition"],
    )
    configure_logging(app)
    _register_request_logging(app)
    register_blueprints(app)
    register_error_handlers(app)

    return app


def _register_request_logging(app: Flask) -> None:
    """Log cada requisição com método, path, status e duração."""
    logger = logging.getLogger("app.request")

    @app.before_request
    def _start_timer():
        g._start_time = time.perf_counter()

    @app.after_request
    def _log_request(response):
        start = getattr(g, "_start_time", None)
        duration_ms = (time.perf_counter() - start) * 1000 if start else 0
        logger.info(
            "%s %s -> %s (%.1fms)",
            request.method,
            request.path,
            response.status_code,
            duration_ms,
        )
        return response


def get_env_name() -> str:
    """Return the environment name to configure Flask."""
    return os.getenv("FLASK_ENV", "development")
