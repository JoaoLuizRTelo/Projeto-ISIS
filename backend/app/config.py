from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"
load_dotenv(ENV_PATH)


class BaseConfig:
    SECRET_KEY: str = os.getenv("SECRET_KEY", "change-me")
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "change-me-jwt")
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        "postgresql://user:password@localhost/dental_clinic_db",
    )
    JSON_SORT_KEYS: bool = False
    DEBUG: bool = True
    LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")

    # O Neon roda em GMT: sem fixar o fuso na conexão, CURRENT_DATE vira o
    # dia seguinte a partir das 20h (UTC−4) e bagunça "receita do dia",
    # vencimentos e consultas do dia.
    DB_TIMEZONE: str = os.getenv("DB_TIMEZONE", "America/Cuiaba")

    # Dados da clínica — usados no contrato de parcelamento e nos lembretes.
    CLINICA_NOME: str = os.getenv("CLINICA_NOME", "Clínica Odontológica")
    CLINICA_CNPJ: str = os.getenv("CLINICA_CNPJ", "")
    CLINICA_ENDERECO: str = os.getenv("CLINICA_ENDERECO", "")
    CLINICA_CIDADE: str = os.getenv("CLINICA_CIDADE", "")
    CLINICA_UF: str = os.getenv("CLINICA_UF", "")
    CLINICA_TELEFONE: str = os.getenv("CLINICA_TELEFONE", "")
    CLINICA_RESPONSAVEL: str = os.getenv("CLINICA_RESPONSAVEL", "")


class DevelopmentConfig(BaseConfig):
    DEBUG: bool = True


class ProductionConfig(BaseConfig):
    DEBUG: bool = False


CONFIG_BY_NAME: dict[str, type[BaseConfig]] = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
    "default": DevelopmentConfig,
}


def get_config(env_name: str | None = None) -> type[BaseConfig]:
    name = env_name or os.getenv("FLASK_ENV", "development")
    return CONFIG_BY_NAME.get(name, DevelopmentConfig)
