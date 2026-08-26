from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import agendamentos_service
from ..utils.auth import PERFIS_CLINICA, require_role, require_token

bp = Blueprint("agendamentos", __name__, url_prefix="/api/agendamentos")


@bp.route("", methods=["GET"])
@require_token
def listar_agendamentos():
    filtros = {
        "data": request.args.get("data"),
        "data_inicio": request.args.get("data_inicio"),
        "data_fim": request.args.get("data_fim"),
        "dentista_id": request.args.get("dentista_id"),
        "status": request.args.get("status"),
    }
    resultado = agendamentos_service.list_agendamentos(
        current_app.config["DATABASE_URL"], filtros
    )
    return jsonify(resultado), 200


@bp.route("", methods=["POST"])
@require_role(*PERFIS_CLINICA)
def criar_agendamento():
    dados = request.get_json() or {}
    resultado = agendamentos_service.create_agendamento(
        current_app.config["DATABASE_URL"],
        dados,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 201


@bp.route("/<int:agendamento_id>", methods=["PUT"])
@require_role(*PERFIS_CLINICA)
def atualizar_agendamento(agendamento_id: int):
    dados = request.get_json() or {}
    resultado = agendamentos_service.update_agendamento(
        current_app.config["DATABASE_URL"], agendamento_id, dados
    )
    return jsonify(resultado), 200


@bp.route("/<int:agendamento_id>/cancelar", methods=["POST"])
@require_role(*PERFIS_CLINICA)
def cancelar_agendamento(agendamento_id: int):
    dados = request.get_json() or {}
    motivo_cancelamento = str(dados.get("motivo_cancelamento", "")).strip()
    resultado = agendamentos_service.cancel_agendamento(
        current_app.config["DATABASE_URL"],
        agendamento_id,
        motivo_cancelamento,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 200


@bp.route("/<int:agendamento_id>/confirmar", methods=["POST"])
@require_role(*PERFIS_CLINICA)
def confirmar_agendamento(agendamento_id: int):
    resultado = agendamentos_service.confirm_agendamento(
        current_app.config["DATABASE_URL"], agendamento_id
    )
    return jsonify(resultado), 200


@bp.route("/<int:agendamento_id>/realizar", methods=["POST"])
@require_role(*PERFIS_CLINICA)
def realizar_agendamento(agendamento_id: int):
    resultado = agendamentos_service.complete_agendamento(
        current_app.config["DATABASE_URL"], agendamento_id
    )
    return jsonify(resultado), 200
