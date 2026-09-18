"""Gerador de contratos — formalização de acordos verbais (objetivo 1.2.2 do TCC).

Emite, em PDF, o instrumento particular de confissão de dívida e acordo de
parcelamento a partir de um parcelamento registrado. Com as assinaturas do
devedor e de duas testemunhas, o documento é título executivo extrajudicial
(CPC, art. 784, III).

`montar_pdf` é pura (recebe dicionários, devolve bytes) para poder ser testada
sem banco; `gerar_contrato_parcelamento` só busca os dados.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import date, datetime
from decimal import Decimal
from io import BytesIO
from typing import Any, Dict, List, Mapping, Optional, Tuple
from xml.sax.saxutils import escape

from psycopg2.extras import RealDictCursor
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from ..db import get_connection
from ..errors import NotFoundError, ValidationError
from ..utils.formatacao import formatar_data, formatar_moeda, formatar_percentual

MESES = (
    "janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
)

CHAVES_CLINICA = {
    "nome": "CLINICA_NOME",
    "cnpj": "CLINICA_CNPJ",
    "endereco": "CLINICA_ENDERECO",
    "cidade": "CLINICA_CIDADE",
    "uf": "CLINICA_UF",
    "telefone": "CLINICA_TELEFONE",
    "responsavel": "CLINICA_RESPONSAVEL",
}


def dados_clinica(config: Mapping[str, Any]) -> Dict[str, str]:
    """Lê os CLINICA_* da configuração do Flask."""
    return {chave: str(config.get(var) or "").strip() for chave, var in CHAVES_CLINICA.items()}


# ── Estilos ───────────────────────────────────────────────────────────────────

_CORPO = ParagraphStyle(
    "Corpo", fontName="Helvetica", fontSize=10, leading=14.5, alignment=TA_JUSTIFY,
    spaceAfter=6,
)
_CLAUSULA = ParagraphStyle(
    "Clausula", parent=_CORPO, fontName="Helvetica-Bold", spaceBefore=6, spaceAfter=3,
    alignment=0, keepWithNext=1,
)
_TITULO = ParagraphStyle(
    "Titulo", fontName="Helvetica-Bold", fontSize=12.5, leading=16, alignment=TA_CENTER,
    spaceAfter=2,
)
_SUBTITULO = ParagraphStyle(
    "Subtitulo", fontName="Helvetica", fontSize=9, leading=12, alignment=TA_CENTER,
    textColor=colors.HexColor("#475569"), spaceAfter=12,
)
_CABECALHO = ParagraphStyle(
    "Cabecalho", fontName="Helvetica", fontSize=8.5, leading=11, alignment=TA_CENTER,
    textColor=colors.HexColor("#334155"),
)
_ASSINATURA = ParagraphStyle(
    "Assinatura", fontName="Helvetica", fontSize=9, leading=12, alignment=TA_CENTER,
)


def _t(valor: Any) -> str:
    """Texto seguro para Paragraph (que interpreta um mini-HTML)."""
    return escape(str(valor)) if valor not in (None, "") else ""


def _moeda(valor: Any) -> str:
    """Valor em reais para Paragraph: "R$" nunca se separa do número."""
    return formatar_moeda(valor).replace(" ", "&nbsp;")


def _data_por_extenso(valor: date) -> str:
    return f"{valor.day} de {MESES[valor.month - 1]} de {valor.year}"


def _juntar(*partes: Optional[str], sep: str = ", ") -> str:
    return sep.join(p for p in partes if p)


def _slug(texto: str) -> str:
    base = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-zA-Z0-9]+", "_", base).strip("_").lower() or "paciente"


# ── Montagem ──────────────────────────────────────────────────────────────────


def _qualificacao_partes(clinica: Dict[str, str], paciente: Dict[str, Any]) -> str:
    local_clinica = _juntar(
        clinica.get("endereco"),
        "/".join(p for p in (clinica.get("cidade"), clinica.get("uf")) if p),
    )
    credora = f"<b>{_t(clinica.get('nome') or 'a clínica')}</b>"
    if clinica.get("cnpj"):
        credora += f", inscrita no CNPJ sob o nº {_t(clinica['cnpj'])}"
    if local_clinica:
        credora += f", com sede em {_t(local_clinica)}"
    credora += ", doravante denominada <b>CREDORA</b>"
    if clinica.get("responsavel"):
        credora += f", neste ato representada por {_t(clinica['responsavel'])}"

    local_paciente = _juntar(
        paciente.get("endereco"),
        "/".join(p for p in (paciente.get("cidade"), paciente.get("estado")) if p),
        f"CEP {paciente['cep']}" if paciente.get("cep") else None,
    )
    devedor = f"<b>{_t(paciente['nome'])}</b>, inscrito(a) no CPF sob o nº {_t(paciente['cpf'])}"
    if paciente.get("rg"):
        devedor += f", portador(a) do RG nº {_t(paciente['rg'])}"
    if local_paciente:
        devedor += f", residente em {_t(local_paciente)}"
    devedor += ", doravante denominado(a) <b>DEVEDOR(A)</b>"

    return (
        f"Pelo presente instrumento particular, de um lado, {credora}; e, de outro "
        f"lado, {devedor}, têm entre si justo e acordado o que segue."
    )


def _tabela_parcelas(parcelas: List[Dict[str, Any]], total: Decimal) -> Table:
    linhas = [["Parcela", "Vencimento", "Valor"]]
    for parcela in parcelas:
        linhas.append(
            [
                f"{parcela['numero_parcela']}/{len(parcelas)}",
                formatar_data(parcela["data_vencimento"]),
                formatar_moeda(parcela["valor"]),
            ]
        )
    linhas.append(["Total", "", formatar_moeda(total)])

    tabela = Table(linhas, colWidths=[3 * cm, 5 * cm, 5 * cm], hAlign="CENTER", repeatRows=1)
    tabela.setStyle(
        TableStyle(
            [
                ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 9.5),
                ("FONT", (0, 1), (-1, -1), "Helvetica", 9.5),
                ("FONT", (0, -1), (-1, -1), "Helvetica-Bold", 9.5),
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e2e8f0")),
                ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#f1f5f9")),
                ("ALIGN", (0, 0), (1, -1), "CENTER"),
                ("ALIGN", (2, 0), (2, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#94a3b8")),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    return tabela


def _bloco_assinaturas(clinica: Dict[str, str], paciente: Dict[str, Any]) -> Table:
    linha = "_" * 38

    def celula(*textos: str) -> List[Paragraph]:
        return [Paragraph(t, _ASSINATURA) for t in textos]

    credora = celula(
        linha,
        f"<b>CREDORA</b> — {_t(clinica.get('nome') or 'Clínica')}",
        _t(clinica.get("responsavel")) or "&nbsp;",
    )
    devedor = celula(
        linha,
        f"<b>DEVEDOR(A)</b> — {_t(paciente['nome'])}",
        f"CPF {_t(paciente['cpf'])}",
    )
    testemunha_1 = celula(linha, "<b>Testemunha 1</b>", "Nome: ______________ CPF: ______________")
    testemunha_2 = celula(linha, "<b>Testemunha 2</b>", "Nome: ______________ CPF: ______________")

    tabela = Table(
        [[credora, devedor], [testemunha_1, testemunha_2]],
        colWidths=[8.3 * cm, 8.3 * cm],
        rowHeights=[2.6 * cm, 2.6 * cm],
    )
    tabela.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "BOTTOM")]))
    return tabela


def montar_pdf(dados: Dict[str, Any], clinica: Dict[str, str]) -> bytes:
    """Gera o PDF do contrato.

    `dados` = {"parcelamento", "paciente", "parcelas", "debito" (ou None),
    "forma_pagamento_nome" (ou None)}.
    """
    parcelamento = dados["parcelamento"]
    paciente = dados["paciente"]
    parcelas = dados["parcelas"]
    debito = dados.get("debito")
    forma = dados.get("forma_pagamento_nome")

    valor_total = Decimal(str(parcelamento["valor_total"]))
    entrada = Decimal(str(parcelamento.get("valor_entrada") or 0))
    financiado = valor_total - entrada
    total_com_juros = Decimal(str(parcelamento["valor_total_com_juros"]))
    juros = Decimal(str(parcelamento.get("taxa_juros") or 0))
    quantidade = len(parcelas)

    criado_em = parcelamento.get("created_at")
    data_acordo = criado_em.date() if isinstance(criado_em, datetime) else (
        criado_em if isinstance(criado_em, date) else date.today()
    )
    emitido_em = dados.get("emitido_em") or datetime.now()
    numero = f"{parcelamento['id']:06d}"

    if debito:
        objeto = _t(debito["descricao"])
        procedimento = debito.get("procedimento_nome")
        if procedimento and procedimento.strip().lower() != str(debito["descricao"]).strip().lower():
            objeto += f" (procedimento: {_t(procedimento)})"
    else:
        objeto = "serviços odontológicos prestados pela CREDORA"

    meio = f"por meio de <b>{_t(forma)}</b>" if forma else "em forma a ser combinada entre as partes"

    historia: List[Any] = []

    # Cabeçalho com a identificação da clínica.
    historia.append(Paragraph(f"<b>{_t(clinica.get('nome') or 'Clínica Odontológica')}</b>", _CABECALHO))
    linha_2 = _juntar(
        f"CNPJ {clinica['cnpj']}" if clinica.get("cnpj") else None,
        clinica.get("telefone"),
        sep=" · ",
    )
    linha_1 = _juntar(
        clinica.get("endereco"),
        "/".join(p for p in (clinica.get("cidade"), clinica.get("uf")) if p),
    )
    for linha in (linha_1, linha_2):
        if linha:
            historia.append(Paragraph(_t(linha), _CABECALHO))
    historia.append(Spacer(1, 6))
    historia.append(HRFlowable(width="100%", thickness=0.6, color=colors.HexColor("#94a3b8")))
    historia.append(Spacer(1, 12))

    historia.append(
        Paragraph("INSTRUMENTO PARTICULAR DE CONFISSÃO DE DÍVIDA<br/>E ACORDO DE PARCELAMENTO", _TITULO)
    )
    historia.append(Paragraph(f"Acordo nº {numero}", _SUBTITULO))

    historia.append(Paragraph(_qualificacao_partes(clinica, paciente), _CORPO))

    historia.append(Paragraph("CLÁUSULA 1ª — DO OBJETO", _CLAUSULA))
    historia.append(
        Paragraph(
            "O(A) DEVEDOR(A) reconhece e confessa dever à CREDORA a quantia líquida, "
            f"certa e exigível de <b>{_moeda(valor_total)}</b>, referente a {objeto}.",
            _CORPO,
        )
    )

    historia.append(Paragraph("CLÁUSULA 2ª — DAS CONDIÇÕES DE PAGAMENTO", _CLAUSULA))
    condicoes = ""
    if entrada > 0:
        condicoes += (
            f"O(A) DEVEDOR(A) paga, neste ato, a título de entrada, o valor de "
            f"<b>{_moeda(entrada)}</b>. "
        )
        saldo_txt = f"O saldo de <b>{_moeda(financiado)}</b>"
    else:
        saldo_txt = f"O valor de <b>{_moeda(financiado)}</b>"
    plural = "parcelas mensais e sucessivas" if quantidade > 1 else "parcela única"
    condicoes += f"{saldo_txt} será pago em <b>{quantidade}</b> {plural}"
    if juros > 0:
        condicoes += (
            f", acrescido de juros de {formatar_percentual(juros)} sobre o saldo "
            f"financiado, totalizando <b>{_moeda(total_com_juros)}</b>"
        )
    else:
        condicoes += ", sem incidência de juros"
    condicoes += ", com os vencimentos abaixo:"
    historia.append(Paragraph(condicoes, _CORPO))
    historia.append(Spacer(1, 4))
    historia.append(_tabela_parcelas(parcelas, total_com_juros))
    historia.append(Spacer(1, 8))
    historia.append(
        Paragraph(
            f"<b>Parágrafo único.</b> Os pagamentos serão efetuados {meio}, "
            "mediante recibo emitido pela CREDORA.",
            _CORPO,
        )
    )

    historia.append(Paragraph("CLÁUSULA 3ª — DO ATRASO", _CLAUSULA))
    historia.append(
        Paragraph(
            "O não pagamento de qualquer parcela na data de vencimento sujeitará o(a) "
            "DEVEDOR(A) à cobrança do valor em aberto, acrescido dos encargos legais, "
            "podendo a CREDORA considerar antecipadamente vencidas as parcelas restantes.",
            _CORPO,
        )
    )

    historia.append(Paragraph("CLÁUSULA 4ª — DA QUITAÇÃO", _CLAUSULA))
    historia.append(
        Paragraph(
            "O(A) DEVEDOR(A) poderá antecipar o pagamento das parcelas em aberto, nas "
            "condições acordadas com a CREDORA. A quitação total da dívida se dará com "
            "o pagamento da última parcela.",
            _CORPO,
        )
    )

    historia.append(Paragraph("CLÁUSULA 5ª — DA PROTEÇÃO DE DADOS PESSOAIS", _CLAUSULA))
    historia.append(
        Paragraph(
            "Os dados pessoais do(a) DEVEDOR(A) serão tratados pela CREDORA "
            "exclusivamente para a execução deste contrato e o cumprimento de "
            "obrigações legais, nos termos do art. 7º, incisos II e V, da Lei nº "
            "13.709/2018 (Lei Geral de Proteção de Dados Pessoais).",
            _CORPO,
        )
    )

    historia.append(Paragraph("CLÁUSULA 6ª — DO FORO", _CLAUSULA))
    comarca = "/".join(p for p in (clinica.get("cidade"), clinica.get("uf")) if p)
    foro = (
        f"Fica eleito o foro da comarca de {_t(comarca)}"
        if comarca
        else "Fica eleito o foro do domicílio do(a) DEVEDOR(A)"
    )
    historia.append(
        Paragraph(f"{foro} para dirimir quaisquer questões oriundas deste contrato.", _CORPO)
    )

    fechamento = [
        Spacer(1, 4),
        Paragraph(
            "E, por estarem assim justas e acordadas, as partes assinam o presente "
            "instrumento em 2 (duas) vias de igual teor e forma, na presença das "
            "testemunhas abaixo.",
            _CORPO,
        ),
        Spacer(1, 6),
        Paragraph(
            f"{_t(clinica.get('cidade')) + ', ' if clinica.get('cidade') else ''}"
            f"{_data_por_extenso(data_acordo)}.",
            ParagraphStyle("Local", parent=_CORPO, alignment=2),
        ),
        Spacer(1, 6),
        _bloco_assinaturas(clinica, paciente),
    ]
    # Assinaturas nunca ficam sozinhas no topo de uma página nova.
    historia.append(KeepTogether(fechamento))

    rodape = (
        f"Acordo nº {numero} · gerado pelo OdontoLedger em "
        f"{emitido_em.strftime('%d/%m/%Y às %H:%M')}"
    )

    def _desenhar_rodape(canvas, doc) -> None:
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(colors.HexColor("#64748b"))
        canvas.drawString(2 * cm, 1.2 * cm, rodape)
        canvas.drawRightString(A4[0] - 2 * cm, 1.2 * cm, f"Página {doc.page}")
        canvas.restoreState()

    buffer = BytesIO()
    documento = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=2.2 * cm,
        rightMargin=2.2 * cm,
        topMargin=1.8 * cm,
        bottomMargin=2 * cm,
        title=f"Contrato de parcelamento nº {numero}",
        author=clinica.get("nome") or "OdontoLedger",
        subject="Instrumento particular de confissão de dívida e acordo de parcelamento",
    )
    documento.build(historia, onFirstPage=_desenhar_rodape, onLaterPages=_desenhar_rodape)
    return buffer.getvalue()


# ── Banco ─────────────────────────────────────────────────────────────────────


def gerar_contrato_parcelamento(
    dsn: str, parcelamento_id: int, clinica: Dict[str, str]
) -> Tuple[bytes, str]:
    """Busca o parcelamento e devolve (pdf, nome_do_arquivo)."""
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute(
            """
            SELECT p.*, fp.nome AS forma_pagamento_nome
            FROM parcelamentos p
            LEFT JOIN FormasPagamentos fp ON fp.id = p.forma_pagamento_id
            WHERE p.id = %s
            """,
            (parcelamento_id,),
        )
        parcelamento = cur.fetchone()
        if not parcelamento:
            raise NotFoundError("Parcelamento não encontrado")
        if parcelamento["status"] == "cancelado":
            raise ValidationError("Parcelamento cancelado não gera contrato")

        cur.execute(
            """
            SELECT nome, cpf, rg, endereco, cidade, estado, cep
            FROM pacientes WHERE id = %s
            """,
            (parcelamento["paciente_id"],),
        )
        paciente = cur.fetchone()
        if not paciente:
            raise NotFoundError("Paciente não encontrado")

        cur.execute(
            """
            SELECT numero_parcela, valor, data_vencimento
            FROM parcelas
            WHERE parcelamento_id = %s
            ORDER BY numero_parcela
            """,
            (parcelamento_id,),
        )
        parcelas = cur.fetchall()

        debito = None
        if parcelamento["debito_id"]:
            cur.execute(
                """
                SELECT d.descricao, proc.nome AS procedimento_nome
                FROM debitos d
                LEFT JOIN procedimentos proc ON proc.id = d.procedimento_id
                WHERE d.id = %s
                """,
                (parcelamento["debito_id"],),
            )
            debito = cur.fetchone()

    pdf = montar_pdf(
        {
            "parcelamento": parcelamento,
            "paciente": paciente,
            "parcelas": parcelas,
            "debito": debito,
            "forma_pagamento_nome": parcelamento["forma_pagamento_nome"],
        },
        clinica,
    )
    nome_arquivo = f"contrato_parcelamento_{parcelamento_id}_{_slug(paciente['nome'])}.pdf"
    return pdf, nome_arquivo
