from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import pagamentos_service
from ..utils.auth import PERFIS_FINANCEIRO, require_role, require_token

bp = Blueprint("pagamentos", __name__, url_prefix="/api/pagamentos")


@bp.route("/formas", methods=["GET"])
@require_token
def listar_formas_pagamento():
    """Lista todas as formas de pagamento disponíveis."""
    formas = pagamentos_service.listar_formas_pagamento(
        current_app.config["DATABASE_URL"]
    )
    return jsonify(formas), 200


@bp.route("", methods=["POST"])
@require_role(*PERFIS_FINANCEIRO)
def registrar_pagamento():
    dados = request.get_json() or {}
    resultado = pagamentos_service.registrar_pagamento(
        current_app.config["DATABASE_URL"],
        dados,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 201
