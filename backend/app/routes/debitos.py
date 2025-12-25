from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import debitos_service
from ..utils.auth import require_token

bp = Blueprint("debitos", __name__, url_prefix="/api/debitos")


@bp.route("/paciente/<int:paciente_id>", methods=["GET"])
@require_token
def listar_debitos_paciente(paciente_id: int):
    resultado = debitos_service.list_debitos_por_paciente(
        current_app.config["DATABASE_URL"], paciente_id
    )
    return jsonify(resultado), 200


@bp.route("", methods=["POST"])
@require_token
def criar_debito():
    dados = request.get_json() or {}
    resultado = debitos_service.create_debito(
        current_app.config["DATABASE_URL"],
        dados,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 201
