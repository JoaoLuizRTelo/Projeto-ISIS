"""Teste de carga: N usuários simultâneos usando as telas mais acessadas.

Cada usuário virtual faz login e, até o tempo acabar, repete o roteiro de
leitura de uma secretária: painel do dia, agenda, lista de pacientes, débitos,
parcelamentos e notificações. Só GETs — não altera dados — mas aponte para um
backend ligado ao banco de TESTE mesmo assim.

Uso (com o backend rodando):
    cd backend
    venv\\Scripts\\python.exe scripts\\teste_carga.py --email admin@... --senha ... \\
        [--url http://localhost:5000] [--usuarios 20] [--duracao 60] [--limite-ms 2000]

Saída: requisições/s, taxa de erro, mediana, p95 e p99 por rota e no total.
"""

from __future__ import annotations

import argparse
import statistics
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

import requests

ROTEIRO = [
    "/api/dashboard/hoje",
    "/api/agendamentos",
    "/api/pacientes?pagina=1&limit=10",
    "/api/debitos?pagina=1&limit=10",
    "/api/parcelamentos",
    "/api/notificacoes/contagem",
]


def percentil(valores: list[float], p: float) -> float:
    ordenados = sorted(valores)
    return ordenados[max(int(round(p / 100 * len(ordenados))) - 1, 0)]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--url", default="http://localhost:5000")
    parser.add_argument("--email", required=True)
    parser.add_argument("--senha", required=True)
    parser.add_argument("--usuarios", type=int, default=20)
    parser.add_argument("--duracao", type=int, default=60, help="segundos")
    parser.add_argument("--limite-ms", type=float, default=2000.0)
    args = parser.parse_args()

    login = requests.post(
        f"{args.url}/api/auth/login",
        json={"email": args.email, "senha": args.senha},
        timeout=30,
    )
    login.raise_for_status()
    cabecalho = {"Authorization": f"Bearer {login.json()['token']}"}

    tempos: dict[str, list[float]] = defaultdict(list)
    erros: dict[str, int] = defaultdict(int)
    trava = threading.Lock()
    fim = time.monotonic() + args.duracao

    def usuario_virtual(_: int) -> None:
        sessao = requests.Session()
        sessao.headers.update(cabecalho)
        while time.monotonic() < fim:
            for rota in ROTEIRO:
                if time.monotonic() >= fim:
                    return
                inicio = time.perf_counter()
                try:
                    resposta = sessao.get(f"{args.url}{rota}", timeout=30)
                    ok = resposta.status_code < 400
                except requests.RequestException:
                    ok = False
                ms = (time.perf_counter() - inicio) * 1000
                chave = rota.split("?")[0]
                with trava:
                    tempos[chave].append(ms)
                    if not ok:
                        erros[chave] += 1

    print(
        f"{args.usuarios} usuários simultâneos por {args.duracao}s contra {args.url} ..."
    )
    inicio_teste = time.monotonic()
    with ThreadPoolExecutor(max_workers=args.usuarios) as executor:
        list(executor.map(usuario_virtual, range(args.usuarios)))
    decorrido = time.monotonic() - inicio_teste

    todos = [t for lista in tempos.values() for t in lista]
    total_erros = sum(erros.values())
    print(f"\n{'Rota':<32} {'n':>6} {'erros':>6} {'mediana':>9} {'p95':>9} {'p99':>9}")
    for rota in ROTEIRO:
        chave = rota.split("?")[0]
        lista = tempos.get(chave, [])
        if not lista:
            continue
        print(
            f"{chave:<32} {len(lista):>6} {erros[chave]:>6} "
            f"{statistics.median(lista):>8.0f}ms {percentil(lista, 95):>8.0f}ms "
            f"{percentil(lista, 99):>8.0f}ms"
        )
    dentro = sum(t < args.limite_ms for t in todos) / len(todos)
    print(
        f"\nTotal: {len(todos)} requisições em {decorrido:.0f}s "
        f"({len(todos) / decorrido:.1f} req/s) · erros {total_erros} "
        f"({total_erros / len(todos):.2%}) · mediana {statistics.median(todos):.0f} ms · "
        f"p95 {percentil(todos, 95):.0f} ms · p99 {percentil(todos, 99):.0f} ms · "
        f"{dentro:.1%} abaixo de {args.limite_ms:.0f} ms"
    )
    return 0 if total_erros == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
