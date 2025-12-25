from __future__ import annotations

from flask import Blueprint, current_app, jsonify

from ..services import health_service

bp = Blueprint("health", __name__, url_prefix="/api/health")


@bp.route("", methods=["GET"])
def health_check():
    resultado = health_service.health_status(current_app.config["DATABASE_URL"])
    return jsonify(resultado), 200
