from __future__ import annotations

from typing import Dict

from ..db import get_connection


def health_status(dsn: str) -> Dict[str, str]:
    with get_connection(dsn) as conn:
        # Simply open and close the connection to validate connectivity
        conn.cursor().execute("SELECT 1")
    return {"status": "ok", "mensagem": "API funcionando normalmente"}
