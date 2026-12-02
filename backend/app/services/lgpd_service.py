"""Direitos do titular (LGPD, art. 18) e registro de consentimento.

- Consentimento: por finalidade, com histórico (quem registrou, quando, versão
  do termo). O tratamento dos dados de saúde para o atendimento em si não
  depende de consentimento — a base legal é a tutela da saúde (art. 11, II,
  f) —, então as finalidades aqui são as acessórias.
- Portabilidade/acesso (art. 18, II e V): exportação de tudo o que o sistema
  guarda sobre o paciente, em JSON. Toda exportação é auditada.
- Eliminação (art. 18, VI): anonimização dos dados identificadores. O
  prontuário tem guarda obrigatória de 20 anos (Lei 13.787/2018, art. 6º) e o
  art. 16, I, da LGPD autoriza mantê-lo; por isso a anonimização é recusada
  quando o paciente tem prontuário ou pendência financeira.
"""

from __future__ import annotations

import json
from typing import Any, Dict, Optional

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import ConflictError, NotFoundError, ValidationError
from ..utils.serializers import serialize_record

VERSAO_TERMO = "2026.1"

FINALIDADES = {
    "comunicacao": "Receber lembretes de consulta e de cobrança por WhatsApp, e-mail ou telefone",
    "uso_imagem": "Uso de fotos do tratamento em material de divulgação da clínica",
    "pesquisa": "Uso dos dados, anonimizados, em estudos e indicadores",
}


def _log(cur, usuario_id: Optional[int], paciente_id: int, tipo: str,
         descricao: str, dados: Optional[Dict[str, Any]] = None,
         endereco_ip: Optional[str] = None) -> None:
    """Registro explícito em log_atividades, para operações sem trigger."""
    cur.execute(
        """
        INSERT INTO log_atividades (usuario_id, tabela_afetada, registro_id,
                                    tipo_operacao, dados_novos, descricao, endereco_ip)
        VALUES (%s, 'pacientes', %s, %s, %s, %s, %s)
        """,
        (usuario_id, paciente_id, tipo, json.dumps(dados) if dados else None,
         descricao, endereco_ip),
    )


def _paciente(cur, paciente_id: int) -> Dict[str, Any]:
    cur.execute("SELECT * FROM pacientes WHERE id = %s", (paciente_id,))
    paciente = cur.fetchone()
    if not paciente:
        raise NotFoundError("Paciente não encontrado")
    return paciente


# ── Consentimento ─────────────────────────────────────────────────────────────


def _estado_consentimentos(cur, paciente_id: int) -> Dict[str, Any]:
    cur.execute(
        """
        SELECT DISTINCT ON (c.finalidade)
               c.finalidade, c.concedido, c.versao_termo, c.data_registro,
               u.nome AS registrado_por_nome
        FROM consentimentos_lgpd c
        LEFT JOIN usuarios u ON u.id = c.registrado_por
        WHERE c.paciente_id = %s
        ORDER BY c.finalidade, c.data_registro DESC, c.id DESC
        """,
        (paciente_id,),
    )
    atuais = {linha["finalidade"]: linha for linha in cur.fetchall()}
    return {
        finalidade: {
            "descricao": descricao,
            "concedido": bool(atuais.get(finalidade, {}).get("concedido", False)),
            "registrado": finalidade in atuais,
            "data_registro": atuais.get(finalidade, {}).get("data_registro"),
            "versao_termo": atuais.get(finalidade, {}).get("versao_termo"),
            "registrado_por_nome": atuais.get(finalidade, {}).get("registrado_por_nome"),
        }
        for finalidade, descricao in FINALIDADES.items()
    }


def consentimento_concedido(cur, paciente_id: int, finalidade: str) -> bool:
    """Estado atual de uma finalidade (False se nunca registrado)."""
    cur.execute(
        """
        SELECT concedido FROM consentimentos_lgpd
        WHERE paciente_id = %s AND finalidade = %s
        ORDER BY data_registro DESC, id DESC LIMIT 1
        """,
        (paciente_id, finalidade),
    )
    linha = cur.fetchone()
    if not linha:
        return False
    return bool(linha["concedido"] if isinstance(linha, dict) else linha[0])


def listar_consentimentos(dsn: str, paciente_id: int) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        _paciente(cur, paciente_id)
        estado = _estado_consentimentos(cur, paciente_id)
        cur.execute(
            """
            SELECT c.id, c.finalidade, c.concedido, c.versao_termo, c.observacao,
                   c.data_registro, u.nome AS registrado_por_nome
            FROM consentimentos_lgpd c
            LEFT JOIN usuarios u ON u.id = c.registrado_por
            WHERE c.paciente_id = %s
            ORDER BY c.data_registro DESC, c.id DESC
            """,
            (paciente_id,),
        )
        historico = cur.fetchall()
    return serialize_record(
        {"versao_termo": VERSAO_TERMO, "finalidades": estado, "historico": historico}
    )


def registrar_consentimento(
    dsn: str,
    paciente_id: int,
    dados: Dict[str, Any],
    usuario_id: Optional[int],
    endereco_ip: Optional[str] = None,
) -> Dict[str, Any]:
    finalidade = dados.get("finalidade")
    if finalidade not in FINALIDADES:
        raise ValidationError(f"Finalidade inválida. Use: {', '.join(FINALIDADES)}")
    if not isinstance(dados.get("concedido"), bool):
        raise ValidationError("Informe se o consentimento foi concedido (true/false)")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        paciente = _paciente(cur, paciente_id)
        if paciente["data_anonimizacao"]:
            raise ConflictError("Paciente anonimizado")
        cur.execute(
            """
            INSERT INTO consentimentos_lgpd (paciente_id, finalidade, concedido,
                                             versao_termo, observacao,
                                             registrado_por, endereco_ip)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING id, finalidade, concedido, versao_termo, data_registro
            """,
            (paciente_id, finalidade, dados["concedido"], VERSAO_TERMO,
             dados.get("observacao"), usuario_id, endereco_ip),
        )
        registro = cur.fetchone()
        _log(
            cur, usuario_id, paciente_id,
            "CONSENTIMENTO" if dados["concedido"] else "REVOGACAO",
            f"{'Concedeu' if dados['concedido'] else 'Revogou'} consentimento: {finalidade}",
            {"finalidade": finalidade, "versao_termo": VERSAO_TERMO},
            endereco_ip,
        )
    return {"mensagem": "Consentimento registrado", "consentimento": serialize_record(registro)}


# ── Acesso e portabilidade ────────────────────────────────────────────────────


def exportar_dados(
    dsn: str,
    paciente_id: int,
    usuario_id: Optional[int],
    endereco_ip: Optional[str] = None,
) -> Dict[str, Any]:
    """Tudo o que o sistema guarda sobre o paciente (art. 18, II e V)."""
    consultas = {
        "historico_clinico": """
            SELECT h.*, u.nome AS dentista_nome FROM historico_clinico h
            LEFT JOIN usuarios u ON u.id = h.dentista_id
            WHERE h.paciente_id = %s ORDER BY h.data_consulta""",
        "agendamentos": """
            SELECT a.*, u.nome AS dentista_nome FROM agendamentos a
            LEFT JOIN usuarios u ON u.id = a.dentista_id
            WHERE a.paciente_id = %s ORDER BY a.data_agendamento, a.hora_agendamento""",
        "debitos": """
            SELECT d.*, p.nome AS procedimento_nome FROM debitos d
            LEFT JOIN procedimentos p ON p.id = d.procedimento_id
            WHERE d.paciente_id = %s ORDER BY d.data_criacao""",
        "pagamentos": """
            SELECT pg.id, pg.data_pagamento, pg.valor_pagamento, pg.tipo_pagamento,
                   pg.is_permuta, pg.descricao_permuta, pg.observacoes,
                   pg.debito_id, pg.parcelamento_id, pg.parcela_id
            FROM pagamentos pg WHERE pg.paciente_id = %s ORDER BY pg.data_pagamento""",
        "parcelamentos": """
            SELECT pm.*, COALESCE(json_agg(pa.* ORDER BY pa.numero_parcela)
                   FILTER (WHERE pa.id IS NOT NULL), '[]') AS parcelas
            FROM parcelamentos pm LEFT JOIN parcelas pa ON pa.parcelamento_id = pm.id
            WHERE pm.paciente_id = %s GROUP BY pm.id ORDER BY pm.created_at""",
        "consentimentos": """
            SELECT finalidade, concedido, versao_termo, observacao, data_registro
            FROM consentimentos_lgpd WHERE paciente_id = %s ORDER BY data_registro""",
    }

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        paciente = _paciente(cur, paciente_id)
        cur.execute("SELECT CURRENT_TIMESTAMP AS agora")
        agora = cur.fetchone()["agora"]
        secoes = {}
        for nome, sql in consultas.items():
            cur.execute(sql, (paciente_id,))
            secoes[nome] = cur.fetchall()
        _log(cur, usuario_id, paciente_id, "EXPORTACAO",
             "Exportação dos dados do paciente (LGPD, art. 18)", None, endereco_ip)

    return serialize_record(
        {
            "gerado_em": agora,
            "base_legal": (
                "Dados de saúde tratados para tutela da saúde (LGPD, art. 11, II, f); "
                "dados financeiros para execução de contrato (art. 7º, V)."
            ),
            "paciente": paciente,
            **secoes,
        }
    )


# ── Eliminação ────────────────────────────────────────────────────────────────


def anonimizar_paciente(
    dsn: str,
    paciente_id: int,
    usuario_id: Optional[int],
    endereco_ip: Optional[str] = None,
) -> Dict[str, Any]:
    """Apaga os dados identificadores, mantendo os registros financeiros."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("SELECT * FROM pacientes WHERE id = %s FOR UPDATE", (paciente_id,))
        paciente = cur.fetchone()
        if not paciente:
            raise NotFoundError("Paciente não encontrado")
        if paciente["data_anonimizacao"]:
            raise ConflictError("Este paciente já foi anonimizado")

        cur.execute(
            "SELECT COUNT(*) AS n FROM historico_clinico WHERE paciente_id = %s",
            (paciente_id,),
        )
        if cur.fetchone()["n"]:
            raise ConflictError(
                "O paciente tem prontuário, que deve ser guardado por 20 anos "
                "(Lei 13.787/2018, art. 6º; LGPD, art. 16, I). Inative o cadastro."
            )

        cur.execute(
            "SELECT total_devido FROM vw_pendencias_por_paciente WHERE id = %s",
            (paciente_id,),
        )
        if (cur.fetchone() or {}).get("total_devido"):
            raise ConflictError(
                "O paciente tem débitos ou parcelas em aberto. Quite ou cancele "
                "antes de anonimizar."
            )

        cur.execute(
            """
            SELECT COUNT(*) AS n FROM agendamentos
            WHERE paciente_id = %s AND data_agendamento >= CURRENT_DATE
              AND status IN ('pendente', 'confirmado')
            """,
            (paciente_id,),
        )
        if cur.fetchone()["n"]:
            raise ConflictError("Cancele os agendamentos futuros antes de anonimizar.")

        cur.execute(
            """
            UPDATE pacientes SET
                nome = 'Paciente anonimizado #' || id,
                cpf = 'ANON-' || lpad(id::text, 6, '0'),
                data_nascimento = date_trunc('year', data_nascimento)::date,
                genero = NULL, email = NULL, telefone = NULL, endereco = NULL,
                cep = NULL, rg = NULL, profissao = NULL,
                ativo = FALSE,
                data_inativacao = COALESCE(data_inativacao, CURRENT_TIMESTAMP),
                motivo_inativacao = 'Anonimizado a pedido do titular',
                data_anonimizacao = CURRENT_TIMESTAMP
            WHERE id = %s
            RETURNING id, nome, data_anonimizacao
            """,
            (paciente_id,),
        )
        resultado = cur.fetchone()
        # Consentimentos e o texto dos lembretes mencionavam o paciente.
        cur.execute("DELETE FROM consentimentos_lgpd WHERE paciente_id = %s", (paciente_id,))
        # O log do UPDATE acima guardou o "antes" com os dados pessoais — é
        # justamente o que o titular pediu para apagar. Fica só o registro de
        # que a anonimização aconteceu.
        cur.execute(
            """
            UPDATE log_atividades
            SET dados_anteriores = NULL, dados_novos = NULL
            WHERE tabela_afetada = 'pacientes' AND registro_id = %s
            """,
            (paciente_id,),
        )
        _log(cur, usuario_id, paciente_id, "ANONIMIZACAO",
             "Dados identificadores apagados a pedido do titular (LGPD, art. 18, VI)",
             None, endereco_ip)

    return {"mensagem": "Paciente anonimizado", "paciente": serialize_record(resultado)}
