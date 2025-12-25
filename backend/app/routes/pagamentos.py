from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import pagamentos_service
from ..utils.auth import require_token

bp = Blueprint("pagamentos", __name__, url_prefix="/api/pagamentos")


@bp.route("", methods=["POST"])
@require_token
def registrar_pagamento():
    dados = request.get_json() or {}
    resultado = pagamentos_service.registrar_pagamento(
        current_app.config["DATABASE_URL"],
        dados,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 201
