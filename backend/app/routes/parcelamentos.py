from __future__ import annotations

from io import BytesIO

from flask import Blueprint, current_app, jsonify, request, send_file

from ..services import contratos_service, parcelamentos_service
from ..utils.auth import PERFIS_FINANCEIRO, require_role, require_token

bp = Blueprint("parcelamentos", __name__, url_prefix="/api/parcelamentos")


@bp.route("", methods=["GET"])
@require_token
def listar_parcelamentos():
    """Lista todos os parcelamentos com filtros opcionais."""
    status = request.args.get("status")
    paciente_id = request.args.get("paciente_id", type=int)

    resultado = parcelamentos_service.listar_parcelamentos(
        current_app.config["DATABASE_URL"],
        status=status,
        paciente_id=paciente_id,
    )
    return jsonify(resultado), 200


@bp.route("/<int:parcelamento_id>", methods=["GET"])
@require_token
def buscar_parcelamento(parcelamento_id: int):
    """Busca um parcelamento específico com suas parcelas."""
    resultado = parcelamentos_service.buscar_parcelamento(
        current_app.config["DATABASE_URL"],
        parcelamento_id,
    )
    return jsonify(resultado), 200


@bp.route("/<int:parcelamento_id>/contrato", methods=["GET"])
@require_role(*PERFIS_FINANCEIRO)
def gerar_contrato(parcelamento_id: int):
    """Contrato do acordo em PDF — gerador de contratos (objetivo 1.2.2)."""
    pdf, nome_arquivo = contratos_service.gerar_contrato_parcelamento(
        current_app.config["DATABASE_URL"],
        parcelamento_id,
        contratos_service.dados_clinica(current_app.config),
    )
    return send_file(
        BytesIO(pdf),
        mimetype="application/pdf",
        as_attachment=False,
        download_name=nome_arquivo,
    )


@bp.route("", methods=["POST"])
@require_role(*PERFIS_FINANCEIRO)
def criar_parcelamento():
    """Cria um novo parcelamento."""
    dados = request.get_json() or {}
    resultado = parcelamentos_service.criar_parcelamento(
        current_app.config["DATABASE_URL"],
        dados,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 201


@bp.route("/<int:parcelamento_id>", methods=["PUT"])
@require_role(*PERFIS_FINANCEIRO)
def atualizar_parcelamento(parcelamento_id: int):
    """Atualiza dados de um parcelamento."""
    dados = request.get_json() or {}
    resultado = parcelamentos_service.atualizar_parcelamento(
        current_app.config["DATABASE_URL"],
        parcelamento_id,
        dados,
    )
    return jsonify(resultado), 200


@bp.route("/<int:parcelamento_id>/quitar", methods=["POST"])
@require_role(*PERFIS_FINANCEIRO)
def quitar_parcelamento(parcelamento_id: int):
    """Quita todas as parcelas pendentes de um parcelamento."""
    dados = request.get_json() or {}
    resultado = parcelamentos_service.quitar_parcelamento(
        current_app.config["DATABASE_URL"],
        parcelamento_id,
        dados,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 200


@bp.route("/<int:parcelamento_id>/cancelar", methods=["POST"])
@require_role(*PERFIS_FINANCEIRO)
def cancelar_parcelamento(parcelamento_id: int):
    """Cancela um parcelamento."""
    resultado = parcelamentos_service.cancelar_parcelamento(
        current_app.config["DATABASE_URL"],
        parcelamento_id,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 200


@bp.route("/parcela/<int:parcela_id>/pagar", methods=["POST"])
@require_role(*PERFIS_FINANCEIRO)
def pagar_parcela(parcela_id: int):
    """Registra o pagamento de uma parcela."""
    dados = request.get_json() or {}
    resultado = parcelamentos_service.pagar_parcela(
        current_app.config["DATABASE_URL"],
        parcela_id,
        dados,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 200


@bp.route("/proximas", methods=["GET"])
@require_token
def listar_parcelas_proximas():
    """Lista parcelas com vencimento nos próximos dias."""
    dias = request.args.get("dias", 7, type=int)
    resultado = parcelamentos_service.listar_parcelas_proximas(
        current_app.config["DATABASE_URL"],
        dias=dias,
    )
    return jsonify(resultado), 200


@bp.route("/atualizar-vencidas", methods=["POST"])
@require_role(*PERFIS_FINANCEIRO)
def atualizar_parcelas_vencidas():
    """Atualiza o status de parcelas vencidas."""
    resultado = parcelamentos_service.atualizar_parcelas_vencidas(
        current_app.config["DATABASE_URL"]
    )
    return jsonify(resultado), 200
