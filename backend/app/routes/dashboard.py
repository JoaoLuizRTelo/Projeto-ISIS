from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import dashboard_service
from ..utils.auth import require_role, require_token

bp = Blueprint("dashboard", __name__, url_prefix="/api/dashboard")


@bp.route("/hoje", methods=["GET"])
@require_token
def dashboard_hoje():
    resultado = dashboard_service.indicadores_hoje(current_app.config["DATABASE_URL"])
    return jsonify(resultado), 200


@bp.route("/painel", methods=["GET"])
@require_token
def painel():
    """Indicadores de desempenho e meta × realizado (objetivo 1.2.3)."""
    resultado = dashboard_service.painel(
        current_app.config["DATABASE_URL"],
        current_app.config,
        meses=request.args.get("meses", 6, type=int),
    )
    return jsonify(resultado), 200


@bp.route("/metas", methods=["GET"])
@require_token
def listar_metas():
    resultado = dashboard_service.listar_metas(
        current_app.config["DATABASE_URL"], ano=request.args.get("ano", type=int)
    )
    return jsonify(resultado), 200


# Meta é decisão de gestão: só o administrador define.
@bp.route("/metas/<mes>", methods=["PUT"])
@require_role("admin")
def definir_meta(mes: str):
    resultado = dashboard_service.definir_meta(
        current_app.config["DATABASE_URL"],
        mes,
        request.get_json() or {},
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 200


@bp.route("/metas/<mes>", methods=["DELETE"])
@require_role("admin")
def remover_meta(mes: str):
    resultado = dashboard_service.remover_meta(current_app.config["DATABASE_URL"], mes)
    return jsonify(resultado), 200
