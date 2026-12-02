from __future__ import annotations

import json

from flask import Blueprint, Response, current_app, jsonify, request

from ..services import lgpd_service, pacientes_service
from ..utils.auth import PERFIS_CLINICA, PERFIS_PRONTUARIO, require_role, require_token
from ..utils.json_encoder import CustomJSONEncoder

bp = Blueprint("pacientes", __name__, url_prefix="/api/pacientes")


@bp.route("", methods=["GET"])
@require_token
def listar_pacientes():
    pagina = request.args.get("pagina", 1, type=int)
    limit = request.args.get("limit", 10, type=int)
    paciente_id = request.args.get("id", type=int)
    nome = request.args.get("nome", type=str)
    cpf = request.args.get("cpf", type=str)
    situacao = request.args.get("situacao", "ativos", type=str)

    resultado = pacientes_service.list_pacientes(
        current_app.config["DATABASE_URL"], pagina, limit, paciente_id, nome, cpf, situacao
    )
    return jsonify(resultado), 200


@bp.route("/<int:paciente_id>", methods=["GET"])
@require_token
def obter_paciente(paciente_id: int):
    # A ficha é da recepção também, mas o prontuário embutido nela não.
    resultado = pacientes_service.get_paciente(
        current_app.config["DATABASE_URL"],
        paciente_id,
        incluir_historico=getattr(request, "tipo_usuario", None) in PERFIS_PRONTUARIO,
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


# ── Inativação ────────────────────────────────────────────────────────────────


@bp.route("/<int:paciente_id>/inativar", methods=["POST"])
@require_role(*PERFIS_CLINICA)
def inativar_paciente(paciente_id: int):
    resultado = pacientes_service.inativar_paciente(
        current_app.config["DATABASE_URL"], paciente_id, request.get_json() or {}
    )
    return jsonify(resultado), 200


@bp.route("/<int:paciente_id>/reativar", methods=["POST"])
@require_role(*PERFIS_CLINICA)
def reativar_paciente(paciente_id: int):
    resultado = pacientes_service.reativar_paciente(
        current_app.config["DATABASE_URL"], paciente_id
    )
    return jsonify(resultado), 200


# ── LGPD ──────────────────────────────────────────────────────────────────────


@bp.route("/<int:paciente_id>/consentimentos", methods=["GET"])
@require_role(*PERFIS_CLINICA)
def listar_consentimentos(paciente_id: int):
    resultado = lgpd_service.listar_consentimentos(
        current_app.config["DATABASE_URL"], paciente_id
    )
    return jsonify(resultado), 200


@bp.route("/<int:paciente_id>/consentimentos", methods=["POST"])
@require_role(*PERFIS_CLINICA)
def registrar_consentimento(paciente_id: int):
    resultado = lgpd_service.registrar_consentimento(
        current_app.config["DATABASE_URL"],
        paciente_id,
        request.get_json() or {},
        getattr(request, "usuario_id", None),
        request.remote_addr,
    )
    return jsonify(resultado), 201


# A exportação leva o prontuário: só quem escreve no prontuário.
@bp.route("/<int:paciente_id>/exportar", methods=["GET"])
@require_role(*PERFIS_PRONTUARIO)
def exportar_dados(paciente_id: int):
    dados = lgpd_service.exportar_dados(
        current_app.config["DATABASE_URL"],
        paciente_id,
        getattr(request, "usuario_id", None),
        request.remote_addr,
    )
    corpo = json.dumps(dados, cls=CustomJSONEncoder, ensure_ascii=False, indent=2)
    return Response(
        corpo,
        mimetype="application/json",
        headers={
            "Content-Disposition": (
                f'attachment; filename="dados_paciente_{paciente_id}.json"'
            )
        },
    )


@bp.route("/<int:paciente_id>/anonimizar", methods=["POST"])
@require_role("admin")
def anonimizar_paciente(paciente_id: int):
    resultado = lgpd_service.anonimizar_paciente(
        current_app.config["DATABASE_URL"],
        paciente_id,
        getattr(request, "usuario_id", None),
        request.remote_addr,
    )
    return jsonify(resultado), 200
