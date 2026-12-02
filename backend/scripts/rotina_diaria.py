"""Rotina diária do OdontoLedger. Idempotente — pode rodar várias vezes no dia.

- Marca parcelas vencidas e gera os avisos de parcela a vencer/vencida.
- Gera a notificação de "consultas do dia" para cada dentista.
- Grava a fotografia do dia em `indicadores_desempenho` (histórico do painel).

Uso:
    cd backend
    venv\\Scripts\\python.exe scripts\\rotina_diaria.py

Agendamento no Windows (uma vez, num terminal do usuário):
    schtasks /Create /SC DAILY /ST 07:00 /TN "OdontoLedger - rotina diaria" ^
      /TR "\"<caminho>\\backend\\venv\\Scripts\\python.exe\" \"<caminho>\\backend\\scripts\\rotina_diaria.py\""

O start-sistema.bat também a executa ao subir o sistema.
"""

from __future__ import annotations

import logging
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app, get_env_name
from app.services import dashboard_service, notificacoes_service, parcelamentos_service

logger = logging.getLogger("app.rotina_diaria")


def main() -> int:
    app = create_app(get_env_name())
    dsn = app.config["DATABASE_URL"]

    etapas = [
        ("parcelas", lambda: parcelamentos_service.atualizar_parcelas_vencidas(dsn)),
        ("consultas do dia", lambda: notificacoes_service.gerar_notificacoes_do_dia(dsn)),
        # Por último: a fotografia já pega as parcelas que acabaram de vencer.
        (
            "indicadores do dia",
            lambda: dashboard_service.registrar_indicadores_do_dia(dsn, app.config),
        ),
    ]

    falhas = 0
    with app.app_context():
        for nome, etapa in etapas:
            # Uma etapa que falha não impede as outras.
            try:
                resultado = etapa()
                logger.info("Rotina diária — %s: %s", nome, resultado)
            except Exception:
                falhas += 1
                logger.exception("Rotina diária — falha na etapa %s", nome)

    return 1 if falhas else 0


if __name__ == "__main__":
    sys.exit(main())
