from __future__ import annotations

import logging
import sys
from logging import Logger
from pathlib import Path
from typing import Any

from flask import Flask


def configure_logging(app: Flask) -> None:
    """Configure basic logging for the application."""
    log_level = app.config.get("LOG_LEVEL", "INFO").upper()
    log_dir = Path(app.root_path).parent / "logs"
    log_dir.mkdir(exist_ok=True)

    formatter = logging.Formatter(
        "%(asctime)s [%(levelname)s] %(name)s - %(message)s", "%Y-%m-%d %H:%M:%S"
    )

    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setLevel(log_level)
    console_handler.setFormatter(formatter)

    file_handler = logging.FileHandler(log_dir / "app.log")
    file_handler.setLevel(log_level)
    file_handler.setFormatter(formatter)

    root_logger: Logger = logging.getLogger()
    root_logger.setLevel(log_level)
    root_logger.handlers.clear()
    root_logger.addHandler(console_handler)
    root_logger.addHandler(file_handler)

    for logger_name in ("werkzeug", "urllib3"):
        logging.getLogger(logger_name).setLevel(logging.WARNING)
