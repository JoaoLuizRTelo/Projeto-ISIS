from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import relatorios_service
from ..utils.auth import PERFIS_FINANCEIRO, require_role

bp = Blueprint("relatorios", __name__, url_prefix="/api/relatorios")


@bp.route("/recebimentos", methods=["GET"])
@require_role(*PERFIS_FINANCEIRO)
def recebimentos():
    """Filtros: inicio, fim, forma_pagamento_id, procedimento_id, origem."""
    resultado = relatorios_service.relatorio_recebimentos(
        current_app.config["DATABASE_URL"], request.args.to_dict()
    )
    return jsonify(resultado), 200


@bp.route("/debitos", methods=["GET"])
@require_role(*PERFIS_FINANCEIRO)
def debitos():
    """Filtros: inicio, fim (data de criação), status, procedimento_id."""
    resultado = relatorios_service.relatorio_debitos(
        current_app.config["DATABASE_URL"], request.args.to_dict()
    )
    return jsonify(resultado), 200
