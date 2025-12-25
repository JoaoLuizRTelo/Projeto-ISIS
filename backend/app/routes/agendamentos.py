from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import agendamentos_service
from ..utils.auth import require_token

bp = Blueprint("agendamentos", __name__, url_prefix="/api/agendamentos")


@bp.route("", methods=["GET"])
@require_token
def listar_agendamentos():
    filtros = {
        "data": request.args.get("data"),
        "dentista_id": request.args.get("dentista_id"),
        "status": request.args.get("status"),
    }
    resultado = agendamentos_service.list_agendamentos(
        current_app.config["DATABASE_URL"], filtros
    )
    return jsonify(resultado), 200


@bp.route("", methods=["POST"])
@require_token
def criar_agendamento():
    dados = request.get_json() or {}
    resultado = agendamentos_service.create_agendamento(
        current_app.config["DATABASE_URL"], dados
    )
    return jsonify(resultado), 201
