from __future__ import annotations

from typing import Any, Dict

from ..db import get_connection
from ..errors import ValidationError
from ..utils.serializers import serialize_record


def registrar_pagamento(
    dsn: str, dados: Dict[str, Any], usuario_id: int | None
) -> Dict[str, Any]:
    required = ["paciente_id", "valor_pagamento", "tipo_pagamento"]
    if not all(field in dados for field in required):
        raise ValidationError("Campos obrigatórios faltando")

    is_permuta = bool(dados.get("is_permuta", False))
    descricao_permuta = str(dados.get("descricao_permuta", "")).strip()

    if is_permuta and not descricao_permuta:
        raise ValidationError("Informe a descrição da permuta")

    with get_connection(dsn) as conn:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO pagamentos
                (debito_id, paciente_id, valor_pagamento, tipo_pagamento,
                 data_pagamento, recebido_por, numero_comprovante,
                 is_permuta, descricao_permuta)
            VALUES (%s, %s, %s, %s, CURRENT_DATE, %s, %s, %s, %s)
            RETURNING id, valor_pagamento, data_pagamento
            """,
            (
                dados.get("debito_id"),
                dados["paciente_id"],
                dados["valor_pagamento"],
                dados["tipo_pagamento"],
                usuario_id,
                dados.get("numero_comprovante", ""),
                is_permuta,
                descricao_permuta if is_permuta else None,
            ),
        )
        pagamento = cur.fetchone()

    return {
        "mensagem": "Pagamento registrado com sucesso",
        "pagamento": serialize_record(
            {
                "id": pagamento[0],
                "valor": pagamento[1],
                "data": pagamento[2],
            }
        ),
    }
