from __future__ import annotations

import logging
from contextlib import contextmanager
from typing import Iterator

import psycopg2
from psycopg2.extensions import connection as PGConnection

from .errors import DatabaseError

logger = logging.getLogger(__name__)


@contextmanager
def get_connection(dsn: str) -> Iterator[PGConnection]:
    """Yield a PostgreSQL connection with basic error handling."""
    try:
        conn = psycopg2.connect(dsn)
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
