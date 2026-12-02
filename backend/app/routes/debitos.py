from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..services import debitos_service
from ..utils.auth import PERFIS_FINANCEIRO, require_role, require_token

bp = Blueprint("debitos", __name__, url_prefix="/api/debitos")


@bp.route("", methods=["GET"])
@require_token
def listar_todos_debitos():
    pagina = request.args.get("pagina", 1, type=int)
    limit = request.args.get("limit", 50, type=int)
    resultado = debitos_service.list_all_debitos(
        current_app.config["DATABASE_URL"], pagina, limit
    )
    return jsonify(resultado), 200


@bp.route("/paciente/<int:paciente_id>", methods=["GET"])
@require_token
def listar_debitos_paciente(paciente_id: int):
    resultado = debitos_service.list_debitos_por_paciente(
        current_app.config["DATABASE_URL"], paciente_id
    )
    return jsonify(resultado), 200


@bp.route("/paciente/<int:paciente_id>/total", methods=["GET"])
@require_token
def total_debito_paciente(paciente_id: int):
    """`valorTotalDebito` do Paciente (Fig. 4) — derivado, não armazenado."""
    resultado = debitos_service.obter_valor_total_debito(
        current_app.config["DATABASE_URL"], paciente_id
    )
    return jsonify(resultado), 200


@bp.route("", methods=["POST"])
@require_role(*PERFIS_FINANCEIRO)
def criar_debito():
    dados = request.get_json() or {}
    resultado = debitos_service.create_debito(
        current_app.config["DATABASE_URL"],
        dados,
        getattr(request, "usuario_id", None),
    )
    return jsonify(resultado), 201


@bp.route("/<int:debito_id>", methods=["PUT"])
@require_role(*PERFIS_FINANCEIRO)
def atualizar_debito(debito_id: int):
    dados = request.get_json() or {}
    resultado = debitos_service.update_debito(
        current_app.config["DATABASE_URL"], debito_id, dados
    )
    return jsonify(resultado), 200


@bp.route("/<int:debito_id>/pagamento", methods=["POST"])
@require_role(*PERFIS_FINANCEIRO)
def registrar_pagamento(debito_id: int):
    dados = request.get_json() or {}
    valor_pago = dados.get("valor_pago")
    forma_pagamento_id = dados.get("forma_pagamento_id")
    if valor_pago is None:
        return jsonify({"erro": "Campo 'valor_pago' é obrigatório"}), 400
    is_permuta = bool(dados.get("is_permuta", False))
    descricao_permuta = str(dados.get("descricao_permuta", "")).strip()
    resultado = debitos_service.registrar_pagamento(
        current_app.config["DATABASE_URL"],
        debito_id,
        float(valor_pago),
        usuario_id=getattr(request, "usuario_id", None),
        is_permuta=is_permuta,
        descricao_permuta=descricao_permuta,
        forma_pagamento_id=forma_pagamento_id,
    )
    return jsonify(resultado), 200
