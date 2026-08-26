from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import pacientes_service
from ..utils.auth import PERFIS_CLINICA, require_role, require_token

bp = Blueprint("pacientes", __name__, url_prefix="/api/pacientes")


@bp.route("", methods=["GET"])
@require_token
def listar_pacientes():
    pagina = request.args.get("pagina", 1, type=int)
    limit = request.args.get("limit", 10, type=int)
    paciente_id = request.args.get("id", type=int)
    nome = request.args.get("nome", type=str)
    cpf = request.args.get("cpf", type=str)

    resultado = pacientes_service.list_pacientes(
        current_app.config["DATABASE_URL"], pagina, limit, paciente_id, nome, cpf
    )
    return jsonify(resultado), 200


@bp.route("/<int:paciente_id>", methods=["GET"])
@require_token
def obter_paciente(paciente_id: int):
    resultado = pacientes_service.get_paciente(
        current_app.config["DATABASE_URL"], paciente_id
    )
    return jsonify(resultado), 200


@bp.route("", methods=["POST"])
@require_role(*PERFIS_CLINICA)
def criar_paciente():
    dados = request.get_json() or {}
    resultado = pacientes_service.create_paciente(
        current_app.config["DATABASE_URL"], dados
    )
    return jsonify(resultado), 201


@bp.route("/<int:paciente_id>", methods=["PUT"])
@require_role(*PERFIS_CLINICA)
def atualizar_paciente(paciente_id: int):
    dados = request.get_json() or {}
    resultado = pacientes_service.update_paciente(
        current_app.config["DATABASE_URL"], paciente_id, dados
    )
    return jsonify(resultado), 200
