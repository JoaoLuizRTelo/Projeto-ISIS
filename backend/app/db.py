from __future__ import annotations

import logging
from contextlib import contextmanager
from typing import Iterator

import psycopg2
from psycopg2.extensions import connection as PGConnection

from .config import BaseConfig
from .errors import DatabaseError

logger = logging.getLogger(__name__)

# Parâmetros aplicados a toda conexão. O fuso é fixado aqui (e não no banco)
# porque o Neon é gerenciado e roda em GMT.
CONNECT_KWARGS = {
    "options": f"-c timezone={BaseConfig.DB_TIMEZONE}",
    "connect_timeout": 10,
    "keepalives": 1,
    "keepalives_idle": 30,
    "keepalives_interval": 10,
    "keepalives_count": 3,
}


@contextmanager
def get_connection(dsn: str) -> Iterator[PGConnection]:
    """Yield a PostgreSQL connection with basic error handling."""
    try:
        conn = psycopg2.connect(dsn, **CONNECT_KWARGS)
    except (
        Exception
    ) as exc:  # pragma: no cover - connection issues are runtime concerns
        logger.exception("Erro ao conectar ao banco")
        raise DatabaseError("Erro ao conectar ao banco") from exc

    try:
        yield conn
    except Exception:
        conn.rollback()
        raise
    else:
        conn.commit()
    finally:
        try:
            conn.close()
        except Exception:
            logger.warning("Erro ao fechar conexão", exc_info=True)
