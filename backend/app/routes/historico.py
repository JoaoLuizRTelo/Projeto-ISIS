from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import historico_service
from ..utils.auth import PERFIS_PRONTUARIO, require_role

bp = Blueprint("historico", __name__, url_prefix="/api")

# O prontuário é dado de saúde (LGPD, art. 11): só admin e dentista leem ou
# escrevem. A secretária não tem acesso, nem de leitura.


@bp.route("/pacientes/<int:paciente_id>/historico", methods=["GET"])
@require_role(*PERFIS_PRONTUARIO)
def listar_historico(paciente_id: int):
    resultado = historico_service.listar_por_paciente(
        current_app.config["DATABASE_URL"], paciente_id
    )
    return jsonify(resultado), 200


@bp.route("/pacientes/<int:paciente_id>/historico", methods=["POST"])
@require_role(*PERFIS_PRONTUARIO)
def criar_historico(paciente_id: int):
    dados = request.get_json() or {}
    resultado = historico_service.criar(
        current_app.config["DATABASE_URL"],
        paciente_id,
        dados,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 201


@bp.route("/historico/<int:historico_id>", methods=["GET"])
@require_role(*PERFIS_PRONTUARIO)
def obter_historico(historico_id: int):
    resultado = historico_service.obter(
        current_app.config["DATABASE_URL"], historico_id
    )
    return jsonify(resultado), 200


@bp.route("/historico/<int:historico_id>", methods=["PUT"])
@require_role(*PERFIS_PRONTUARIO)
def atualizar_historico(historico_id: int):
    dados = request.get_json() or {}
    resultado = historico_service.atualizar(
        current_app.config["DATABASE_URL"], historico_id, dados
    )
    return jsonify(resultado), 200
