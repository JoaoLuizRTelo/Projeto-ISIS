from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import usuarios_service
from ..utils.auth import require_role, require_token

bp = Blueprint("usuarios", __name__, url_prefix="/api/usuarios")


@bp.route("/dentistas", methods=["GET"])
@require_token
def listar_dentistas():
    """Aberta a qualquer usuário autenticado: alimenta o seletor de dentista
    no formulário de agendamento."""
    resultado = usuarios_service.listar_dentistas(current_app.config["DATABASE_URL"])
    return jsonify(resultado), 200


@bp.route("", methods=["GET"])
@require_role("admin")
def listar_usuarios():
    incluir_inativos = request.args.get("incluir_inativos", "false").lower() == "true"
    resultado = usuarios_service.listar_usuarios(
        current_app.config["DATABASE_URL"], incluir_inativos
    )
    return jsonify(resultado), 200


@bp.route("/<int:usuario_id>", methods=["GET"])
@require_role("admin")
def obter_usuario(usuario_id: int):
    resultado = usuarios_service.obter_usuario(
        current_app.config["DATABASE_URL"], usuario_id
    )
    return jsonify(resultado), 200


@bp.route("", methods=["POST"])
@require_role("admin")
def criar_usuario():
    dados = request.get_json() or {}
    resultado = usuarios_service.criar_usuario(
        current_app.config["DATABASE_URL"], dados
    )
    return jsonify(resultado), 201


@bp.route("/<int:usuario_id>", methods=["PUT"])
@require_role("admin")
def atualizar_usuario(usuario_id: int):
    dados = request.get_json() or {}
    resultado = usuarios_service.atualizar_usuario(
        current_app.config["DATABASE_URL"],
        usuario_id,
        dados,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 200


@bp.route("/<int:usuario_id>", methods=["DELETE"])
@require_role("admin")
def desativar_usuario(usuario_id: int):
    resultado = usuarios_service.desativar_usuario(
        current_app.config["DATABASE_URL"],
        usuario_id,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 200
