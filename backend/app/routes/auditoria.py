from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import auditoria_service
from ..utils.auth import require_role

bp = Blueprint("auditoria", __name__, url_prefix="/api/auditoria")


@bp.route("", methods=["GET"])
@require_role("admin")
def listar():
    """Trilha de auditoria — quem fez o quê, quando e de onde (LGPD, art. 37)."""
    resultado = auditoria_service.listar(
        current_app.config["DATABASE_URL"], request.args.to_dict()
    )
    return jsonify(resultado), 200
