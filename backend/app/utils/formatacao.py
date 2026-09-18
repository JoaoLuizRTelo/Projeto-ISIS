from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any


def formatar_moeda(valor: Any) -> str:
    """R$ 1.234,56 — formatação pt-BR sem depender de locale do sistema."""
    if valor is None:
        return "R$ 0,00"
    texto = f"{Decimal(str(valor)):,.2f}"
    # en-US -> pt-BR: troca separadores em uma passada.
    texto = texto.replace(",", "\x00").replace(".", ",").replace("\x00", ".")
    return f"R$ {texto}"


def formatar_data(valor: Any) -> str:
    """dd/mm/aaaa, aceitando date/datetime ou string ISO."""
    if valor is None:
        return "—"
    if isinstance(valor, str):
        try:
            valor = date.fromisoformat(valor[:10])
        except ValueError:
            return valor
    return valor.strftime("%d/%m/%Y")


def formatar_percentual(valor: Any, casas: int = 2) -> str:
    """2,50% — separador decimal pt-BR."""
    if valor is None:
        return "0%"
    texto = f"{Decimal(str(valor)):.{casas}f}".replace(".", ",")
    return f"{texto}%"
