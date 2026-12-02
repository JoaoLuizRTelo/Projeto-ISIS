from __future__ import annotations

import logging
import os
import threading
import time
from contextlib import contextmanager
from typing import Dict, Iterator, List, Tuple

import psycopg2
from flask import has_request_context, request
from psycopg2 import extensions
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

# ── Pool de conexões ──────────────────────────────────────────────────────────
#
# Abrir uma conexão TLS com o Neon custa ~600 ms; uma consulta, ~100 ms. Sem
# pool, toda requisição pagava a abertura. O pool guarda até DB_POOL_OCIOSAS
# conexões livres por DSN e as reutiliza (LIFO: a mais recente está mais
# provavelmente viva). Não limita a concorrência — se não houver conexão
# livre, abre outra; o excedente é fechado na devolução.
#
# Não usamos psycopg2.pool: ele só mantém ociosas até `minconn` e abre todas
# as `minconn` de uma vez na criação.

POOL_ATIVO = os.getenv("DB_POOL", "1") != "0"
POOL_OCIOSAS = int(os.getenv("DB_POOL_OCIOSAS", "10"))
# Conexão parada há mais que isto é testada antes do uso (o Neon derruba
# conexões quando o compute hiberna).
VALIDAR_APOS_S = 30.0

ERROS_DE_CONEXAO = (psycopg2.OperationalError, psycopg2.InterfaceError)


class _Pool:
    def __init__(self, dsn: str, max_ociosas: int) -> None:
        self.dsn = dsn
        self.max_ociosas = max_ociosas
        self._ociosas: List[Tuple[PGConnection, float]] = []
        self._lock = threading.Lock()

    def obter(self) -> Tuple[PGConnection, float]:
        """Devolve (conexão, segundos ociosa). 0 = conexão nova."""
        with self._lock:
            while self._ociosas:
                conn, desde = self._ociosas.pop()
                if not conn.closed:
                    return conn, time.monotonic() - desde
        return psycopg2.connect(self.dsn, **CONNECT_KWARGS), 0.0

    def devolver(self, conn: PGConnection, descartar: bool = False) -> None:
        reutilizavel = (
            not descartar
            and not conn.closed
            and conn.info.transaction_status == extensions.TRANSACTION_STATUS_IDLE
        )
        if reutilizavel:
            with self._lock:
                if len(self._ociosas) < self.max_ociosas:
                    self._ociosas.append((conn, time.monotonic()))
                    return
        _fechar(conn)

    def fechar_todas(self) -> None:
        with self._lock:
            ociosas, self._ociosas = self._ociosas, []
        for conn, _ in ociosas:
            _fechar(conn)


_pools: Dict[str, _Pool] = {}
_pools_lock = threading.Lock()


def _pool(dsn: str) -> _Pool:
    with _pools_lock:
        if dsn not in _pools:
            _pools[dsn] = _Pool(dsn, POOL_OCIOSAS)
        return _pools[dsn]


def fechar_pools() -> None:
    """Fecha as conexões ociosas (fim dos testes, desligamento)."""
    with _pools_lock:
        pools = list(_pools.values())
    for pool in pools:
        pool.fechar_todas()


def _fechar(conn: PGConnection) -> None:
    try:
        conn.close()
    except Exception:
        logger.warning("Erro ao fechar conexão", exc_info=True)


# ── Autoria para a auditoria ──────────────────────────────────────────────────


def _autoria_da_requisicao() -> tuple[str, str] | None:
    """Usuário autenticado e IP da requisição corrente, se houver uma."""
    if not has_request_context():
        return None
    usuario_id = getattr(request, "usuario_id", None)
    return (str(usuario_id) if usuario_id else "", request.remote_addr or "")


def _preparar(conn: PGConnection, ociosa_s: float) -> None:
    """Publica a autoria para o trigger de auditoria e, de quebra, testa a conexão.

    `set_config(..., true)` vale só para a transação corrente — e cada bloco
    `get_connection` é uma transação —, então a autoria não vaza para a
    próxima requisição que pegar a mesma conexão do pool. Fora de requisição
    (scripts, rotina diária) só há teste se a conexão ficou muito tempo parada.
    """
    autoria = _autoria_da_requisicao()
    with conn.cursor() as cur:
        if autoria is not None:
            cur.execute(
                "SELECT set_config('app.usuario_id', %s, true), "
                "set_config('app.endereco_ip', %s, true)",
                autoria,
            )
        elif ociosa_s > VALIDAR_APOS_S:
            cur.execute("SELECT 1")


def _abrir(dsn: str) -> Tuple[PGConnection, bool]:
    """Conexão pronta para uso, e se ela veio do pool."""
    if not POOL_ATIVO:
        conn = psycopg2.connect(dsn, **CONNECT_KWARGS)
        _preparar(conn, 0.0)
        return conn, False

    pool = _pool(dsn)
    # Uma conexão do pool pode ter morrido enquanto estava parada: descarta e
    # tenta de novo. A segunda tentativa, se também falhar, já é conexão nova.
    for tentativa in range(3):
        conn, ociosa_s = pool.obter()
        try:
            _preparar(conn, ociosa_s)
            return conn, True
        except ERROS_DE_CONEXAO:
            pool.devolver(conn, descartar=True)
            if ociosa_s == 0.0 or tentativa == 2:
                raise
            logger.info("Conexão do pool estava morta; abrindo outra")
    raise AssertionError("inalcançável")


@contextmanager
def get_connection(dsn: str) -> Iterator[PGConnection]:
    """Conexão transacional: commit ao sair do bloco, rollback se houver erro."""
    try:
        conn, do_pool = _abrir(dsn)
    except Exception as exc:  # pragma: no cover - problemas de rede
        logger.exception("Erro ao conectar ao banco")
        raise DatabaseError("Erro ao conectar ao banco") from exc

    descartar = False
    try:
        yield conn
    except Exception as exc:
        descartar = isinstance(exc, ERROS_DE_CONEXAO)
        try:
            conn.rollback()
        except Exception:
            descartar = True
        raise
    else:
        try:
            conn.commit()
        except Exception:
            descartar = True
            raise
    finally:
        if do_pool:
            _pool(dsn).devolver(conn, descartar)
        else:
            _fechar(conn)
