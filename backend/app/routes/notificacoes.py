from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import notificacoes_service
from ..utils.auth import PERFIS_CLINICA, require_role, require_token

bp = Blueprint("notificacoes", __name__, url_prefix="/api/notificacoes")


@bp.route("", methods=["GET"])
@require_token
def listar_notificacoes():
    apenas_nao_lidas = request.args.get("nao_lidas", "false").lower() == "true"
    limit = request.args.get("limit", 20, type=int)
    resultado = notificacoes_service.listar_notificacoes(
        current_app.config["DATABASE_URL"],
        getattr(request, "usuario_id", None),
        apenas_nao_lidas,
        limit=limit,
    )
    return jsonify(resultado), 200


@bp.route("/contagem", methods=["GET"])
@require_token
def contar_nao_lidas():
    """Usado pelo sino da Navbar — resposta enxuta para poder ser chamada em polling."""
    resultado = notificacoes_service.contar_nao_lidas(
        current_app.config["DATABASE_URL"],
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 200


@bp.route("/<int:notificacao_id>/lida", methods=["PATCH"])
@require_token
def marcar_como_lida(notificacao_id: int):
    resultado = notificacoes_service.marcar_como_lida(
        current_app.config["DATABASE_URL"],
        notificacao_id,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 200


@bp.route("/lidas", methods=["PATCH"])
@require_token
def marcar_todas_como_lidas():
    resultado = notificacoes_service.marcar_todas_como_lidas(
        current_app.config["DATABASE_URL"],
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 200


@bp.route("/rotina-diaria", methods=["POST"])
@require_role(*PERFIS_CLINICA)
def gerar_notificacoes_do_dia():
    """Gera as notificações de consultas do dia. Idempotente por dia."""
    resultado = notificacoes_service.gerar_notificacoes_do_dia(
        current_app.config["DATABASE_URL"]
    )
    return jsonify(resultado), 200
