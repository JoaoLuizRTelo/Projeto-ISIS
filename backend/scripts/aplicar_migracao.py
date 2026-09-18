"""Aplica um ou mais arquivos de migração SQL, cada um em uma transação.

Uso:
    cd backend
    python scripts/aplicar_migracao.py migrations/<arquivo>.sql [...] [--teste] [--sim]

--teste  usa DATABASE_URL_TEST (branch de teste do Neon) em vez de DATABASE_URL.
--sim    pula a confirmação interativa.

Regra do projeto: toda migração roda primeiro com --teste e só depois vai
para o banco principal.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv

from app.db import get_connection

load_dotenv(Path(__file__).resolve().parent.parent / ".env")


def _host_mascarado(dsn: str) -> str:
    """Mostra só host e banco — nunca usuário ou senha."""
    url = urlparse(dsn)
    return f"{url.hostname}{url.path}"


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    usar_teste = "--teste" in sys.argv
    confirmado = "--sim" in sys.argv

    if not args:
        print(__doc__)
        return 1

    variavel = "DATABASE_URL_TEST" if usar_teste else "DATABASE_URL"
    dsn = os.getenv(variavel, "").strip()
    if not dsn:
        print(f"[ERRO] {variavel} não está definida no backend/.env")
        return 1
    if usar_teste and dsn == os.getenv("DATABASE_URL", "").strip():
        print("[ERRO] DATABASE_URL_TEST é igual à DATABASE_URL — recusado.")
        return 1

    arquivos = [Path(a) for a in args]
    faltando = [str(a) for a in arquivos if not a.is_file()]
    if faltando:
        print(f"[ERRO] Arquivo(s) não encontrado(s): {', '.join(faltando)}")
        return 1

    alvo = "TESTE" if usar_teste else "PRINCIPAL (produção)"
    print(f"Banco {alvo}: {_host_mascarado(dsn)}")
    for arquivo in arquivos:
        print(f"  - {arquivo}")

    if not confirmado:
        resposta = input("Aplicar? [s/N] ").strip().lower()
        if resposta != "s":
            print("Cancelado.")
            return 1

    for arquivo in arquivos:
        sql = arquivo.read_text(encoding="utf-8")
        # Uma transação por arquivo: se falhar, nada daquele arquivo fica.
        with get_connection(dsn) as conn:
            conn.cursor().execute(sql)
        print(f"[OK] {arquivo.name}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
