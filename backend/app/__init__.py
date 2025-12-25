from __future__ import annotations

import os
from flask import Flask
from flask_cors import CORS

from .config import get_config
from .errors import register_error_handlers
from .logging_config import configure_logging
from .routes import register_blueprints


def create_app(env_name: str | None = None) -> Flask:
    """Application factory."""
    app = Flask(__name__)
    config_obj = get_config(env_name)
    app.config.from_object(config_obj)

    CORS(app)
    configure_logging(app)
    register_blueprints(app)
    register_error_handlers(app)

    return app


def get_env_name() -> str:
    """Return the environment name to configure Flask."""
    return os.getenv("FLASK_ENV", "development")
