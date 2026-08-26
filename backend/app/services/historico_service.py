from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from psycopg2.extras import RealDictCursor

from ..db import get_connection
from ..errors import NotFoundError, ValidationError
from ..utils.serializers import serialize_record

# Campos clínicos livres da tabela `historico_clinico`. `odontograma` entra
# aqui: a coluna já existia e nunca era preenchida (Fig. 4 do TCC).
CAMPOS_CLINICOS = (
    "queixa_principal",
    "diagnostico",
    "odontograma",
    "tratamento_realizado",
    "medicacoes",
    "observacoes",
)


def _texto_ou_nulo(valor: Any) -> Optional[str]:
    if valor is None:
        return None
    texto = str(valor).strip()
    return texto or None


def _data_ou_nulo(valor: Any, campo: str) -> Optional[date]:
    if valor is None or valor == "":
        return None
    if isinstance(valor, date):
        return valor
    try:
        return date.fromisoformat(str(valor)[:10])
    except ValueError as exc:
        raise ValidationError(f"{campo} inválida — use o formato AAAA-MM-DD") from exc


def _consultar(cur, historico_id: int) -> Optional[dict]:
    cur.execute(
        """
        SELECT h.*, u.nome AS dentista_nome, p.nome AS paciente_nome
        FROM historico_clinico h
        JOIN usuarios u ON u.id = h.dentista_id
        JOIN pacientes p ON p.id = h.paciente_id
        WHERE h.id = %s
        """,
        (historico_id,),
    )
    return cur.fetchone()


def listar_por_paciente(dsn: str, paciente_id: int) -> Dict[str, List[dict]]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("SELECT id FROM pacientes WHERE id = %s", (paciente_id,))
        if not cur.fetchone():
            raise NotFoundError("Paciente não encontrado")

        cur.execute(
            """
            SELECT h.*, u.nome AS dentista_nome
            FROM historico_clinico h
            JOIN usuarios u ON u.id = h.dentista_id
            WHERE h.paciente_id = %s
            ORDER BY h.data_consulta DESC, h.id DESC
            """,
            (paciente_id,),
        )
        historico = cur.fetchall()

    return serialize_record({"historico": historico})


def obter(dsn: str, historico_id: int) -> Dict[str, Any]:
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        registro = _consultar(cur, historico_id)
        if not registro:
            raise NotFoundError("Registro de histórico não encontrado")

    return serialize_record({"historico": registro})


def criar(
    dsn: str, paciente_id: int, dados: Dict[str, Any], usuario_id: Optional[int]
) -> Dict[str, Any]:
    """Método `adicionar` da classe HistoricoClinico (Fig. 4 do TCC)."""
    data_consulta = _data_ou_nulo(dados.get("data_consulta"), "Data da consulta")
    if data_consulta is None:
        raise ValidationError("A data da consulta é obrigatória")

    proxima_consulta = _data_ou_nulo(
        dados.get("proxima_consulta"), "Data da próxima consulta"
    )
    if proxima_consulta and proxima_consulta < data_consulta:
        raise ValidationError(
            "A próxima consulta não pode ser anterior à data da consulta"
        )

    # Sem dentista informado, assume quem está logado — o caso comum é o
    # próprio dentista registrando o atendimento que acabou de fazer.
    dentista_id = dados.get("dentista_id") or usuario_id
    if not dentista_id:
        raise ValidationError("Informe o dentista responsável")

    valores_clinicos = {c: _texto_ou_nulo(dados.get(c)) for c in CAMPOS_CLINICOS}
    if not any(valores_clinicos.values()):
        raise ValidationError(
            "Preencha ao menos um campo clínico (queixa, diagnóstico, "
            "odontograma, tratamento, medicações ou observações)"
        )

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute("SELECT id FROM pacientes WHERE id = %s", (paciente_id,))
        if not cur.fetchone():
            raise NotFoundError("Paciente não encontrado")

        cur.execute(
            "SELECT id, tipo_usuario FROM usuarios WHERE id = %s AND ativo = TRUE",
            (dentista_id,),
        )
        dentista = cur.fetchone()
        if not dentista:
            raise ValidationError("Dentista responsável não encontrado")
        if dentista["tipo_usuario"] not in ("dentista", "admin"):
            raise ValidationError(
                "O responsável pelo registro clínico deve ser um dentista"
            )

        cur.execute(
            f"""
            INSERT INTO historico_clinico
                (paciente_id, data_consulta, dentista_id, proxima_consulta,
                 {', '.join(CAMPOS_CLINICOS)})
            VALUES (%s, %s, %s, %s, {', '.join(['%s'] * len(CAMPOS_CLINICOS))})
            RETURNING id
            """,
            [paciente_id, data_consulta, dentista_id, proxima_consulta]
            + [valores_clinicos[c] for c in CAMPOS_CLINICOS],
        )
        novo_id = cur.fetchone()["id"]
        registro = _consultar(cur, novo_id)

    return serialize_record(
        {"mensagem": "Registro clínico criado com sucesso", "historico": registro}
    )


def atualizar(dsn: str, historico_id: int, dados: Dict[str, Any]) -> Dict[str, Any]:
    """Método `atualizar` da classe HistoricoClinico (Fig. 4 do TCC)."""
    campos: List[str] = []
    valores: List[Any] = []

    if "data_consulta" in dados:
        data_consulta = _data_ou_nulo(dados["data_consulta"], "Data da consulta")
        if data_consulta is None:
            raise ValidationError("A data da consulta é obrigatória")
        campos.append("data_consulta = %s")
        valores.append(data_consulta)

    if "proxima_consulta" in dados:
        campos.append("proxima_consulta = %s")
        valores.append(
            _data_ou_nulo(dados["proxima_consulta"], "Data da próxima consulta")
        )

    if "dentista_id" in dados and dados["dentista_id"]:
        campos.append("dentista_id = %s")
        valores.append(int(dados["dentista_id"]))

    for campo in CAMPOS_CLINICOS:
        if campo in dados:
            campos.append(f"{campo} = %s")
            valores.append(_texto_ou_nulo(dados[campo]))

    if not campos:
        raise ValidationError("Nenhum campo válido para atualizar")

    valores.append(historico_id)

    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        if "dentista_id" in dados and dados["dentista_id"]:
            cur.execute(
                "SELECT tipo_usuario FROM usuarios WHERE id = %s AND ativo = TRUE",
                (int(dados["dentista_id"]),),
            )
            dentista = cur.fetchone()
            if not dentista:
                raise ValidationError("Dentista responsável não encontrado")
            if dentista["tipo_usuario"] not in ("dentista", "admin"):
                raise ValidationError(
                    "O responsável pelo registro clínico deve ser um dentista"
                )

        cur.execute(
            f"""
            UPDATE historico_clinico
            SET {', '.join(campos)}, data_atualizacao = CURRENT_TIMESTAMP
            WHERE id = %s
            RETURNING id, paciente_id, data_consulta, proxima_consulta
            """,
            valores,
        )
        atualizado = cur.fetchone()
        if not atualizado:
            raise NotFoundError("Registro de histórico não encontrado")

        # A validação cruzada precisa do estado final: o pedido pode ter mudado
        # só uma das duas datas.
        if (
            atualizado["proxima_consulta"]
            and atualizado["proxima_consulta"] < atualizado["data_consulta"]
        ):
            raise ValidationError(
                "A próxima consulta não pode ser anterior à data da consulta"
            )

        registro = _consultar(cur, historico_id)

    return serialize_record(
        {"mensagem": "Registro clínico atualizado com sucesso", "historico": registro}
    )
