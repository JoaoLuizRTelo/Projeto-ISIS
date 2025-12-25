from __future__ import annotations

from flask import Blueprint, current_app, jsonify

from ..services import dashboard_service
from ..utils.auth import require_token

bp = Blueprint("dashboard", __name__, url_prefix="/api/dashboard")


@bp.route("/hoje", methods=["GET"])
@require_token
def dashboard_hoje():
    resultado = dashboard_service.indicadores_hoje(current_app.config["DATABASE_URL"])
    return jsonify(resultado), 200
