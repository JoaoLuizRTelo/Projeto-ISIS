from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import cobrancas_service, contratos_service
from ..utils.auth import PERFIS_FINANCEIRO, require_role

bp = Blueprint("cobrancas", __name__, url_prefix="/api/cobrancas")


@bp.route("/inadimplentes", methods=["GET"])
@require_role(*PERFIS_FINANCEIRO)
def listar_inadimplentes():
    resultado = cobrancas_service.listar_inadimplentes(current_app.config["DATABASE_URL"])
    return jsonify(resultado), 200


@bp.route("/lembrete/<int:paciente_id>", methods=["GET"])
@require_role(*PERFIS_FINANCEIRO)
def gerar_lembrete(paciente_id: int):
    """Texto do lembrete de cobrança (caso de uso da Fig. 1)."""
    resultado = cobrancas_service.gerar_lembrete(
        current_app.config["DATABASE_URL"],
        paciente_id,
        contratos_service.dados_clinica(current_app.config),
    )
    return jsonify(resultado), 200


@bp.route("/lembrete/<int:paciente_id>/envio", methods=["POST"])
@require_role(*PERFIS_FINANCEIRO)
def registrar_envio(paciente_id: int):
    resultado = cobrancas_service.registrar_envio(
        current_app.config["DATABASE_URL"],
        paciente_id,
        request.get_json() or {},
        getattr(request, "usuario_id", None),
        request.remote_addr,
    )
    return jsonify(resultado), 201
