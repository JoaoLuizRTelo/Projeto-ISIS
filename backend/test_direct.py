"""
Script de teste DIRETO para validar a serialização.
Importa apenas app/utils/serializers.py e app/utils/json_encoder.py
"""

import json
import sys
import os
from decimal import Decimal
from datetime import date, time, datetime

# Adiciona ao path
sys.path.insert(0, r"c:\Users\joaol\Downloads\Estudos\Facul_25.1\Projeto-ISIS\backend")

# Importa diretamente o código sem passar pelo __init__.py
import importlib.util

# Carrega serializers.py diretamente
spec = importlib.util.spec_from_file_location(
    "serializers",
    r"c:\Users\joaol\Downloads\Estudos\Facul_25.1\Projeto-ISIS\backend\app\utils\serializers.py",
)
serializers = importlib.util.module_from_spec(spec)
spec.loader.exec_module(serializers)

# Carrega json_encoder.py diretamente
spec2 = importlib.util.spec_from_file_location(
    "json_encoder",
    r"c:\Users\joaol\Downloads\Estudos\Facul_25.1\Projeto-ISIS\backend\app\utils\json_encoder.py",
)
json_encoder = importlib.util.module_from_spec(spec2)
spec2.loader.exec_module(json_encoder)

serialize_record = serializers.serialize_record
CustomJSONEncoder = json_encoder.CustomJSONEncoder


def test_monetary_serialization():
    """Testa serialização de Decimal para float."""
    print("=" * 60)
    print("TESTE 1: Serialização de Campos Monetários (Decimal → float)")
    print("=" * 60)

    data = {
        "paciente_id": 1,
        "nome": "João Silva",
        "valor_total": Decimal("150.25"),
        "saldo_devedor": Decimal("50.75"),
    }

    serialized = serialize_record(data)
    print(f"\nDados originais:\n{data}")
    print(f"\nDados serializados:\n{serialized}")
    print(f"\nTipo de 'valor_total': {type(serialized['valor_total'])}")
    print(f"Valor: {serialized['valor_total']}")

    # Testa JSON encoding
    json_str = json.dumps(serialized, cls=CustomJSONEncoder)
    print(f"\nJSON encodificado:\n{json_str}")
    assert isinstance(serialized["valor_total"], float), "valor_total deve ser float"
    print("✅ PASSOU: Decimal convertido para float corretamente")


def test_datetime_serialization():
    """Testa serialização de date e time para string."""
    print("\n" + "=" * 60)
    print("TESTE 2: Serialização de Data/Hora (date/time → string)")
    print("=" * 60)

    data = {
        "agendamento_id": 1,
        "data_agendamento": date(2025, 1, 15),
        "hora_agendamento": time(14, 30, 0),
        "data_criacao": datetime(2025, 1, 10, 10, 30, 45),
    }

    serialized = serialize_record(data)
    print(f"\nDados originais:\n{data}")
    print(f"\nDados serializados:\n{serialized}")
    print(f"Tipo de 'data_agendamento': {type(serialized['data_agendamento'])}")
    print(f"Tipo de 'hora_agendamento': {type(serialized['hora_agendamento'])}")
    print(f"Tipo de 'data_criacao': {type(serialized['data_criacao'])}")

    # Testa JSON encoding
    json_str = json.dumps(serialized, cls=CustomJSONEncoder)
    print(f"\nJSON encodificado:\n{json_str}")

    assert isinstance(
        serialized["data_agendamento"], str
    ), "data_agendamento deve ser string"
    assert isinstance(
        serialized["hora_agendamento"], str
    ), "hora_agendamento deve ser string"
    assert (
        serialized["data_agendamento"] == "2025-01-15"
    ), "data deve estar em ISO format"
    assert serialized["hora_agendamento"] == "14:30:00", "hora deve estar em HH:MM:SS"
    print("✅ PASSOU: Date/time convertidos para string corretamente")


def test_mixed_serialization():
    """Testa serialização com dados mistos (Decimal, date, time, strings)."""
    print("\n" + "=" * 60)
    print("TESTE 3: Serialização Completa (Dados Mistos)")
    print("=" * 60)

    data = {
        "debito": {
            "id": 1,
            "paciente_id": 2,
            "descricao": "Tratamento dentário",
            "valor_total": Decimal("500.00"),
            "saldo_devedor": Decimal("250.50"),
            "data_vencimento": date(2025, 2, 15),
            "data_criacao": datetime(2025, 1, 15, 10, 30, 0),
        },
        "pagamentos": [
            {
                "id": 1,
                "valor": Decimal("100.00"),
                "data": date(2025, 1, 20),
                "hora": time(14, 0, 0),
            },
            {
                "id": 2,
                "valor": Decimal("150.50"),
                "data": date(2025, 1, 25),
                "hora": time(15, 30, 0),
            },
        ],
    }

    serialized = serialize_record(data)
    print(f"\nDados originais (resumido):")
    print(f"  valor_total (Decimal): {data['debito']['valor_total']}")
    print(f"  data_vencimento (date): {data['debito']['data_vencimento']}")

    print(f"\nDados serializados (resumido):")
    print(f"  valor_total (float): {serialized['debito']['valor_total']}")
    print(f"  data_vencimento (string): {serialized['debito']['data_vencimento']}")

    # Testa JSON encoding
    json_str = json.dumps(serialized, cls=CustomJSONEncoder)
    print(f"\nJSON encodificado (primeiros 300 caracteres):")
    print(json_str[:300] + "...")

    assert isinstance(serialized["debito"]["valor_total"], float)
    assert isinstance(serialized["debito"]["saldo_devedor"], float)
    assert isinstance(serialized["debito"]["data_vencimento"], str)
    assert isinstance(serialized["pagamentos"][0]["valor"], float)
    assert isinstance(serialized["pagamentos"][0]["data"], str)
    assert isinstance(serialized["pagamentos"][0]["hora"], str)

    print("\n✅ PASSOU: Serialização completa com dados mistos funcionando")


def test_json_encoder():
    """Testa o CustomJSONEncoder diretamente."""
    print("\n" + "=" * 60)
    print("TESTE 4: CustomJSONEncoder (Encoder JSON Customizado)")
    print("=" * 60)

    data = {
        "valor": Decimal("99.99"),
        "data": date(2025, 1, 15),
        "hora": time(10, 30, 45),
    }

    json_str = json.dumps(data, cls=CustomJSONEncoder)
    print(f"\nJSON gerado pelo CustomJSONEncoder:\n{json_str}")

    parsed = json.loads(json_str)
    assert isinstance(parsed["valor"], float)
    assert isinstance(parsed["data"], str)
    assert isinstance(parsed["hora"], str)
    print("✅ PASSOU: CustomJSONEncoder funcionando corretamente")


def test_nested_lists():
    """Testa serialização recursiva com listas aninhadas."""
    print("\n" + "=" * 60)
    print("TESTE 5: Serialização Recursiva (Listas Aninhadas)")
    print("=" * 60)

    data = {
        "pacientes": [
            {
                "id": 1,
                "nome": "João",
                "debitos": [
                    {"valor": Decimal("100.00"), "data": date(2025, 1, 15)},
                    {"valor": Decimal("50.75"), "data": date(2025, 2, 15)},
                ],
            },
            {
                "id": 2,
                "nome": "Maria",
                "debitos": [
                    {"valor": Decimal("200.00"), "data": date(2025, 1, 20)},
                ],
            },
        ],
    }

    serialized = serialize_record(data)

    # Verifica se a serialização foi recursiva
    assert isinstance(serialized["pacientes"][0]["debitos"][0]["valor"], float)
    assert isinstance(serialized["pacientes"][0]["debitos"][0]["data"], str)
    assert isinstance(serialized["pacientes"][1]["debitos"][0]["valor"], float)

    json_str = json.dumps(serialized, cls=CustomJSONEncoder)
    print(f"\nJSON com listas aninhadas gerado com sucesso")
    print(f"Tamanho: {len(json_str)} bytes")
    print("✅ PASSOU: Serialização recursiva funcionando")


if __name__ == "__main__":
    print("\n" + "🧪 SUITE DE TESTES - SERIALIZAÇÃO MONETÁRIA E DATETIME\n")

    try:
        test_monetary_serialization()
        test_datetime_serialization()
        test_mixed_serialization()
        test_json_encoder()
        test_nested_lists()

        print("\n" + "=" * 60)
        print("✅ TODOS OS TESTES PASSARAM!")
        print("=" * 60)
        print("\n✨ A serialização está funcionando corretamente:")
        print("  • Decimal → float ✓")
        print("  • date → ISO string ✓")
        print("  • time → HH:MM:SS string ✓")
        print("  • Recursivo (listas/dicts) ✓")
        print("  • JSON encoder customizado ✓")

    except AssertionError as e:
        print(f"\n❌ TESTE FALHOU: {e}")
        import traceback

        traceback.print_exc()
        sys.exit(1)
    except Exception as e:
        print(f"\n❌ ERRO INESPERADO: {e}")
        import traceback

        traceback.print_exc()
        sys.exit(1)
