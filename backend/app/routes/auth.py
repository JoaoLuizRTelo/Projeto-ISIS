from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services.auth_service import alterar_senha as alterar_senha_service
from ..services.auth_service import login_user
from ..utils.auth import require_token

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


@bp.route("/login", methods=["POST"])
def login():
    dados = request.get_json() or {}
    email = dados.get("email")
    senha = dados.get("senha")

    if not email or not senha:
        return jsonify({"erro": "Email e senha obrigatórios"}), 400

    token, usuario = login_user(
        current_app.config["DATABASE_URL"],
        email,
        senha,
        current_app.config["JWT_SECRET_KEY"],
    )

    return jsonify({"token": token, "usuario": usuario}), 200


@bp.route("/alterar-senha", methods=["POST"])
@require_token
def alterar_senha():
    dados = request.get_json() or {}
    resultado = alterar_senha_service(
        current_app.config["DATABASE_URL"],
        getattr(request, "usuario_id", None),
        str(dados.get("senha_atual", "")),
        str(dados.get("nova_senha", "")),
    )
    return jsonify(resultado), 200
