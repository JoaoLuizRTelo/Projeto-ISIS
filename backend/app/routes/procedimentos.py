from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import procedimentos_service
from ..utils.auth import (
    PERFIS_CLINICA,
    PERFIS_FINANCEIRO,
    require_role,
    require_token,
)

bp = Blueprint("procedimentos", __name__, url_prefix="/api")


# ── Catálogo ──────────────────────────────────────────────────────────────────
#
# Leitura livre para qualquer autenticado (alimenta os formulários de
# agendamento e de débito). Escrita só para admin/secretaria: o catálogo é
# tabela de preços.


@bp.route("/procedimentos", methods=["GET"])
@require_token
def listar_procedimentos():
    incluir_inativos = request.args.get("incluir_inativos", "false").lower() == "true"
    resultado = procedimentos_service.listar_procedimentos(
        current_app.config["DATABASE_URL"], incluir_inativos
    )
    return jsonify(resultado), 200


@bp.route("/procedimentos/<int:procedimento_id>", methods=["GET"])
@require_token
def obter_procedimento(procedimento_id: int):
    resultado = procedimentos_service.obter_procedimento(
        current_app.config["DATABASE_URL"], procedimento_id
    )
    return jsonify(resultado), 200


@bp.route("/procedimentos", methods=["POST"])
@require_role(*PERFIS_FINANCEIRO)
def criar_procedimento():
    dados = request.get_json() or {}
    resultado = procedimentos_service.criar_procedimento(
        current_app.config["DATABASE_URL"], dados
    )
    return jsonify(resultado), 201


@bp.route("/procedimentos/<int:procedimento_id>", methods=["PUT"])
@require_role(*PERFIS_FINANCEIRO)
def atualizar_procedimento(procedimento_id: int):
    dados = request.get_json() or {}
    resultado = procedimentos_service.atualizar_procedimento(
        current_app.config["DATABASE_URL"], procedimento_id, dados
    )
    return jsonify(resultado), 200


@bp.route("/procedimentos/<int:procedimento_id>", methods=["DELETE"])
@require_role(*PERFIS_FINANCEIRO)
def desativar_procedimento(procedimento_id: int):
    resultado = procedimentos_service.desativar_procedimento(
        current_app.config["DATABASE_URL"], procedimento_id
    )
    return jsonify(resultado), 200


# ── Procedimentos de um agendamento ───────────────────────────────────────────


@bp.route("/agendamentos/<int:agendamento_id>/procedimentos", methods=["GET"])
@require_token
def listar_do_agendamento(agendamento_id: int):
    resultado = procedimentos_service.listar_do_agendamento(
        current_app.config["DATABASE_URL"], agendamento_id
    )
    return jsonify(resultado), 200


@bp.route("/agendamentos/<int:agendamento_id>/procedimentos", methods=["PUT"])
@require_role(*PERFIS_CLINICA)
def definir_do_agendamento(agendamento_id: int):
    """Recebe o conjunto final de procedimentos da consulta e o substitui."""
    dados = request.get_json() or {}
    resultado = procedimentos_service.definir_do_agendamento(
        current_app.config["DATABASE_URL"],
        agendamento_id,
        dados.get("procedimentos", []),
    )
    return jsonify(resultado), 200


@bp.route("/agendamentos/procedimento/<int:vinculo_id>/realizado", methods=["PATCH"])
@require_role(*PERFIS_CLINICA)
def marcar_realizado(vinculo_id: int):
    dados = request.get_json() or {}
    resultado = procedimentos_service.marcar_realizado(
        current_app.config["DATABASE_URL"],
        vinculo_id,
        bool(dados.get("realizado", True)),
    )
    return jsonify(resultado), 200
