from __future__ import annotations

from flask import Flask

from . import (
    agendamentos,
    auth,
    dashboard,
    debitos,
    health,
    notificacoes,
    pagamentos,
    pacientes,
    parcelamentos,
)


BLUEPRINTS = [
    auth.bp,
    pacientes.bp,
    agendamentos.bp,
    debitos.bp,
    pagamentos.bp,
    parcelamentos.bp,
    dashboard.bp,
    notificacoes.bp,
    health.bp,
]


def register_blueprints(app: Flask) -> None:
    for bp in BLUEPRINTS:
        app.register_blueprint(bp)
