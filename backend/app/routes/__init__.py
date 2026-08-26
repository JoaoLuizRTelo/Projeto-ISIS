from __future__ import annotations

from flask import Flask

from . import (
    agendamentos,
    auth,
    dashboard,
    debitos,
    health,
    historico,
    notificacoes,
    pagamentos,
    pacientes,
    parcelamentos,
    procedimentos,
    usuarios,
)


BLUEPRINTS = [
    auth.bp,
    usuarios.bp,
    pacientes.bp,
    agendamentos.bp,
    debitos.bp,
    pagamentos.bp,
    parcelamentos.bp,
    procedimentos.bp,
    historico.bp,
    dashboard.bp,
    notificacoes.bp,
    health.bp,
]


def register_blueprints(app: Flask) -> None:
    for bp in BLUEPRINTS:
        app.register_blueprint(bp)
