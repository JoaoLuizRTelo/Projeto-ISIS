from __future__ import annotations

from datetime import date, datetime, time
from decimal import Decimal
from typing import Any, Dict, List


def serialize_monetary_fields(data: Any) -> Any:
    """
    Converte Decimal para float recursivamente.

    Args:
        data: Valor a ser serializado (dict, list, Decimal, ou outro tipo)

    Returns:
        Dados com Decimals convertidos para float
    """
    if isinstance(data, dict):
        return {key: serialize_monetary_fields(value) for key, value in data.items()}
    elif isinstance(data, list):
        return [serialize_monetary_fields(item) for item in data]
    elif isinstance(data, Decimal):
        return float(data)
    else:
        return data


def serialize_datetime_fields(data: Any) -> Any:
    """
    Converte date e time para string recursivamente.

    Args:
        data: Valor a ser serializado (dict, list, date/time, ou outro tipo)

    Returns:
        Dados com dates/times convertidos para strings
    """
    if isinstance(data, dict):
        return {key: serialize_datetime_fields(value) for key, value in data.items()}
    elif isinstance(data, list):
        return [serialize_datetime_fields(item) for item in data]
    elif isinstance(data, datetime):
        return data.isoformat()
    elif isinstance(data, date):
        return data.isoformat()
    elif isinstance(data, time):
        return data.strftime("%H:%M:%S")
    else:
        return data


def serialize_record(data: Any) -> Any:
    """
    Aplica todos os serializadores.
    Converte Decimals → floats e dates/times → strings.

    Args:
        data: Dados a serem serializados

    Returns:
        Dados completamente serializados para JSON
    """
    # Primeiro serializa campos monetários
    data = serialize_monetary_fields(data)
    # Depois serializa campos de data/hora
    data = serialize_datetime_fields(data)
    return data
