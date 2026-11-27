"""Gestão de cobrança — lembretes para pacientes inadimplentes (Fig. 1 do TCC).

O lembrete é um texto pronto para o paciente, montado com o que ele deve
(débitos e parcelas vencidos, mais o que vence nos próximos dias) e os dados
da clínica do `config.py`. O sistema não envia nada para fora: a equipe copia
o texto ou abre o link do WhatsApp, e registra o envio. O registro vai para
`log_atividades` (histórico de cobrança do paciente) e vira notificação
interna para a equipe financeira.
"""

from __future__ import annotations

import json
import re
from decimal import Decimal
from typing import Any, Dict, List, Mapping, Optional
from urllib.parse import quote

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import NotFoundError, ValidationError
from ..utils.formatacao import formatar_data, formatar_moeda
from ..utils.serializers import serialize_record
from . import lgpd_service, notificacoes_service

TIPO_LOG_LEMBRETE = "LEMBRETE_COBRANCA"
CANAIS = ("whatsapp", "telefone", "presencial", "email", "outro")
DIAS_A_VENCER = 7


def _itens_em_aberto(cur, paciente_id: int) -> List[Dict[str, Any]]:
    """Débitos com saldo e parcelas em aberto do paciente, por vencimento."""
    cur.execute(
        """
        SELECT 'debito' AS origem, d.id, d.descricao, d.saldo_devedor AS valor,
               d.data_vencimento,
               NULL::int AS numero_parcela, NULL::int AS quantidade_parcelas,
               NULL::int AS parcelamento_id
        FROM debitos d
        WHERE d.paciente_id = %(p)s
          AND d.status IN ('aberto', 'parcialmente_pago', 'vencido')
          AND d.saldo_devedor > 0
          AND d.data_vencimento <= CURRENT_DATE + %(dias)s
        UNION ALL
        SELECT 'parcela', pa.id, NULL, pa.valor, pa.data_vencimento,
               pa.numero_parcela, pm.quantidade_parcelas, pm.id
        FROM parcelas pa
        JOIN parcelamentos pm ON pm.id = pa.parcelamento_id
        WHERE pm.paciente_id = %(p)s
          AND pm.status IN ('ativo', 'inadimplente')
          AND pa.status IN ('pendente', 'vencido')
          AND pa.data_vencimento <= CURRENT_DATE + %(dias)s
        ORDER BY data_vencimento
        """,
        {"p": paciente_id, "dias": DIAS_A_VENCER},
    )
    return cur.fetchall()


def _descricao_item(item: Dict[str, Any]) -> str:
    if item["origem"] == "parcela":
        return (
            f"Parcela {item['numero_parcela']}/{item['quantidade_parcelas']} "
            f"do acordo nº {item['parcelamento_id']}"
        )
    return item["descricao"] or "Tratamento odontológico"


def link_whatsapp(telefone: Optional[str], texto: str) -> Optional[str]:
    """Link wa.me com o texto preenchido; None se o telefone não serve."""
    digitos = re.sub(r"\D", "", telefone or "")
    if len(digitos) in (10, 11):
        digitos = "55" + digitos
    if len(digitos) not in (12, 13):
        return None
    return f"https://wa.me/{digitos}?text={quote(texto)}"


def montar_texto(
    paciente_nome: str,
    vencidos: List[Dict[str, Any]],
    a_vencer: List[Dict[str, Any]],
    clinica: Mapping[str, str],
) -> str:
    """Texto do lembrete. Tom cordial: é um aviso, não uma notificação extrajudicial."""
    primeiro_nome = paciente_nome.split()[0] if paciente_nome else "paciente"
    nome_clinica = clinica.get("nome") or "a clínica"
    linhas = [f"Olá, {primeiro_nome}! Aqui é da {nome_clinica}."]

    if vencidos:
        total = sum(Decimal(str(i["valor"])) for i in vencidos)
        linhas.append("")
        linhas.append(
            "Identificamos em nosso sistema o(s) seguinte(s) valor(es) em aberto:"
        )
        for item in vencidos:
            linhas.append(
                f"• {_descricao_item(item)} — {formatar_moeda(item['valor'])}, "
                f"vencido em {formatar_data(item['data_vencimento'])}"
            )
        linhas.append(f"Total em atraso: {formatar_moeda(total)}.")

    if a_vencer:
        linhas.append("")
        linhas.append("Lembramos também do(s) próximo(s) vencimento(s):")
        for item in a_vencer:
            linhas.append(
                f"• {_descricao_item(item)} — {formatar_moeda(item['valor'])}, "
                f"vence em {formatar_data(item['data_vencimento'])}"
            )

    linhas.append("")
    linhas.append(
        "Se o pagamento já foi feito, por favor desconsidere esta mensagem. "
        "Caso precise combinar outra forma ou data, estamos à disposição"
        + (f" pelo telefone {clinica['telefone']}." if clinica.get("telefone") else ".")
    )
    linhas.append("")
    linhas.append(f"Atenciosamente, {clinica.get('responsavel') or nome_clinica}")
    return "\n".join(linhas)


def gerar_lembrete(
    dsn: str, paciente_id: int, clinica: Mapping[str, str]
) -> Dict[str, Any]:
    """Lembrete de cobrança de um paciente, com o texto e o link do WhatsApp."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            "SELECT id, nome, telefone, email FROM pacientes WHERE id = %s",
            (paciente_id,),
        )
        paciente = cur.fetchone()
        if not paciente:
            raise NotFoundError("Paciente não encontrado")

        cur.execute("SELECT CURRENT_DATE AS hoje")
        hoje = cur.fetchone()["hoje"]
        itens = _itens_em_aberto(cur, paciente_id)

        cur.execute(
            """
            SELECT l.data_criacao, l.dados_novos, u.nome AS usuario_nome
            FROM log_atividades l
            LEFT JOIN usuarios u ON u.id = l.usuario_id
            WHERE l.tabela_afetada = 'pacientes' AND l.registro_id = %s
              AND l.tipo_operacao = %s
            ORDER BY l.data_criacao DESC
            LIMIT 5
            """,
            (paciente_id, TIPO_LOG_LEMBRETE),
        )
        historico = cur.fetchall()
        # Não bloqueia: o lembrete de dívida tem base no contrato (art. 7º, V),
        # mas a equipe precisa saber se o paciente aceitou receber mensagens.
        consentimento = lgpd_service.consentimento_concedido(cur, paciente_id, "comunicacao")

    vencidos = [i for i in itens if i["data_vencimento"] < hoje]
    a_vencer = [i for i in itens if i["data_vencimento"] >= hoje]
    if not itens:
        raise ValidationError(
            "Este paciente não tem valores vencidos nem a vencer nos próximos "
            f"{DIAS_A_VENCER} dias"
        )

    texto = montar_texto(paciente["nome"], vencidos, a_vencer, clinica)
    return serialize_record(
        {
            "paciente": paciente,
            "texto": texto,
            "whatsapp_url": link_whatsapp(paciente["telefone"], texto),
            "total_vencido": sum(Decimal(str(i["valor"])) for i in vencidos),
            "total_a_vencer": sum(Decimal(str(i["valor"])) for i in a_vencer),
            "itens": itens,
            "lembretes_anteriores": historico,
            "consentimento_comunicacao": consentimento,
        }
    )


def registrar_envio(
    dsn: str,
    paciente_id: int,
    dados: Dict[str, Any],
    usuario_id: Optional[int],
    endereco_ip: Optional[str] = None,
) -> Dict[str, Any]:
    """Registra que o lembrete foi enviado ao paciente, e por qual canal."""
    canal = (dados.get("canal") or "").strip().lower()
    if canal not in CANAIS:
        raise ValidationError(f"Canal inválido. Use: {', '.join(CANAIS)}")

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("SELECT id, nome FROM pacientes WHERE id = %s", (paciente_id,))
        paciente = cur.fetchone()
        if not paciente:
            raise NotFoundError("Paciente não encontrado")

        cur.execute(
            """
            SELECT COALESCE(SUM(total_vencido), 0) AS total_vencido
            FROM vw_pendencias_por_paciente WHERE id = %s
            """,
            (paciente_id,),
        )
        total_vencido = cur.fetchone()["total_vencido"]

        detalhes = {"canal": canal, "total_vencido": str(total_vencido)}
        cur.execute(
            """
            INSERT INTO log_atividades (usuario_id, tabela_afetada, registro_id,
                                        tipo_operacao, dados_novos, descricao,
                                        endereco_ip)
            VALUES (%s, 'pacientes', %s, %s, %s, %s, %s)
            RETURNING id, data_criacao
            """,
            (
                usuario_id,
                paciente_id,
                TIPO_LOG_LEMBRETE,
                json.dumps(detalhes),
                f"Lembrete de cobrança enviado por {canal}",
                endereco_ip,
            ),
        )
        registro = cur.fetchone()

        notificacoes_service.criar_notificacao_para_perfis(
            cur,
            notificacoes_service.PERFIS_FINANCEIRO,
            notificacoes_service.TIPO_COBRANCA,
            f"Lembrete de cobrança enviado — {paciente['nome']}",
            f"Enviado por {canal}. Em atraso no momento: "
            f"{formatar_moeda(total_vencido)}.",
            notificacoes_service.PRIORIDADE_NORMAL,
            excluir_usuario_id=usuario_id,
        )

    return {
        "mensagem": "Envio do lembrete registrado",
        "registro": serialize_record(registro),
    }


def listar_inadimplentes(dsn: str) -> Dict[str, Any]:
    """Pacientes com valor vencido, com a data do último lembrete enviado."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            """
            SELECT v.id, v.nome, v.telefone, v.email, v.total_devido,
                   v.total_vencido, v.debitos_vencidos,
                   (SELECT MAX(l.data_criacao) FROM log_atividades l
                     WHERE l.tabela_afetada = 'pacientes' AND l.registro_id = v.id
                       AND l.tipo_operacao = %s) AS ultimo_lembrete,
                   (SELECT MIN(x.venc) FROM (
                        SELECT d.data_vencimento AS venc FROM debitos d
                         WHERE d.paciente_id = v.id AND d.saldo_devedor > 0
                           AND d.status IN ('aberto', 'parcialmente_pago', 'vencido')
                        UNION ALL
                        SELECT pa.data_vencimento FROM parcelas pa
                          JOIN parcelamentos pm ON pm.id = pa.parcelamento_id
                         WHERE pm.paciente_id = v.id
                           AND pm.status IN ('ativo', 'inadimplente')
                           AND pa.status IN ('pendente', 'vencido')
                    ) x) AS vencimento_mais_antigo
            FROM vw_pendencias_por_paciente v
            WHERE v.total_vencido > 0
            ORDER BY v.total_vencido DESC, v.nome
            """,
            (TIPO_LOG_LEMBRETE,),
        )
        pacientes = cur.fetchall()
    return serialize_record({"pacientes": pacientes})
