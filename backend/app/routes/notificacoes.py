from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import notificacoes_service
from ..utils.auth import require_token

bp = Blueprint("notificacoes", __name__, url_prefix="/api/notificacoes")


@bp.route("", methods=["GET"])
@require_token
def listar_notificacoes():
    apenas_nao_lidas = request.args.get("nao_lidas", "false").lower() == "true"
    resultado = notificacoes_service.listar_notificacoes(
        current_app.config["DATABASE_URL"],
        getattr(request, "usuario_id", None),
        apenas_nao_lidas,
    )
    return jsonify(resultado), 200
