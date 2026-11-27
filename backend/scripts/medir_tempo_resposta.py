"""Tempo de resposta por rota, a partir do log que o backend já grava.

Cada requisição gera em logs/app.log uma linha como
    2026-09-26 17:29:16 [INFO] app.request - POST /api/agendamentos -> 201 (1228.3ms)
(ver `_register_request_logging` em app/__init__.py). Este script agrega essas
linhas por rota — ids viram `<id>` — e mostra contagem, mediana, p95, máximo
e a fração abaixo do limite (padrão: 2 s).

Uso:
    cd backend
    venv\\Scripts\\python.exe scripts\\medir_tempo_resposta.py [--desde 2026-09-26] [--limite-ms 2000] [--log logs/app.log]
"""

from __future__ import annotations

import argparse
import re
import statistics
from collections import defaultdict
from pathlib import Path

LINHA = re.compile(
    r"^(?P<data>\d{4}-\d{2}-\d{2}) (?P<hora>[\d:]+) \[INFO\] app\.request - "
    r"(?P<metodo>[A-Z]+) (?P<rota>\S+) -> (?P<status>\d{3}) \((?P<ms>[\d.]+)ms\)"
)
ID = re.compile(r"/\d+(?=/|$)")


def percentil(valores: list[float], p: float) -> float:
    ordenados = sorted(valores)
    indice = max(int(round(p / 100 * len(ordenados))) - 1, 0)
    return ordenados[indice]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--log", default=str(Path(__file__).resolve().parent.parent / "logs" / "app.log"))
    parser.add_argument("--desde", help="AAAA-MM-DD — ignora linhas anteriores")
    parser.add_argument("--limite-ms", type=float, default=2000.0)
    parser.add_argument("--min", type=int, default=1, help="só rotas com pelo menos N chamadas")
    args = parser.parse_args()

    tempos: dict[str, list[float]] = defaultdict(list)
    with open(args.log, encoding="utf-8", errors="replace") as arquivo:
        for linha in arquivo:
            m = LINHA.match(linha)
            if not m or (args.desde and m["data"] < args.desde):
                continue
            if m["metodo"] == "OPTIONS":
                continue  # preflight do CORS, não chega ao banco
            rota = f"{m['metodo']} {ID.sub('/<id>', m['rota'])}"
            tempos[rota].append(float(m["ms"]))

    if not tempos:
        print("Nenhuma requisição encontrada no log.")
        return 1

    todos = [t for lista in tempos.values() for t in lista]
    print(f"{'Rota':<55} {'n':>5} {'mediana':>9} {'p95':>9} {'máx':>9} {'<limite':>8}")
    for rota, lista in sorted(tempos.items(), key=lambda kv: -statistics.median(kv[1])):
        if len(lista) < args.min:
            continue
        dentro = sum(t < args.limite_ms for t in lista) / len(lista)
        print(
            f"{rota:<55} {len(lista):>5} {statistics.median(lista):>8.0f}ms "
            f"{percentil(lista, 95):>8.0f}ms {max(lista):>8.0f}ms {dentro:>7.1%}"
        )
    dentro = sum(t < args.limite_ms for t in todos) / len(todos)
    print(
        f"\nTotal: {len(todos)} requisições · mediana {statistics.median(todos):.0f} ms · "
        f"p95 {percentil(todos, 95):.0f} ms · {dentro:.1%} abaixo de {args.limite_ms:.0f} ms"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
