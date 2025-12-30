# 🎯 EXEMPLOS ANTES E DEPOIS - SERIALIZAÇÃO NUMERIC(10,2)

## 📌 Visão Geral

Este documento mostra exemplos práticos do comportamento antes e depois da implementação da serialização.

---

## 1️⃣ EXEMPLO: Listar Débitos de um Paciente

### ❌ ANTES (Problema)

**Código:**
```python
# app/services/debitos_service.py
def list_debitos_por_paciente(dsn: str, paciente_id: int):
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("""
            SELECT d.*, u.nome as criado_por_nome
            FROM debitos d
            LEFT JOIN usuarios u ON u.id = d.criado_por
            WHERE d.paciente_id = %s
            ORDER BY d.data_vencimento DESC
        """, (paciente_id,))
        debitos = cur.fetchall()

    return {"debitos": debitos}  # ❌ Sem serialização
```

**Response HTTP (JSON):**
```json
{
  "debitos": [
    {
      "id": 1,
      "paciente_id": 1,
      "descricao": "Limpeza e polimento",
      "valor_total": {
        "__class__": "Decimal",
        "decimal": "150.25"
      },
      "saldo_devedor": {
        "__class__": "Decimal",
        "decimal": "75.50"
      },
      "data_vencimento": "2025-02-15",
      "status": "aberto"
    }
  ]
}
```

**Problema:** 🔴 `Decimal` não é JSON-serializable!
- Pode causar `TypeError: Object of type Decimal is not JSON serializable`
- Cliente recebe estrutura inválida

---

### ✅ DEPOIS (Solução)

**Código:**
```python
# app/services/debitos_service.py
from ..utils.serializers import serialize_record  # ← Import

def list_debitos_por_paciente(dsn: str, paciente_id: int):
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("""
            SELECT d.*, u.nome as criado_por_nome
            FROM debitos d
            LEFT JOIN usuarios u ON u.id = d.criado_por
            WHERE d.paciente_id = %s
            ORDER BY d.data_vencimento DESC
        """, (paciente_id,))
        debitos = cur.fetchall()

    return serialize_record({"debitos": debitos})  # ✅ Serializado
```

**Response HTTP (JSON):**
```json
{
  "debitos": [
    {
      "id": 1,
      "paciente_id": 1,
      "descricao": "Limpeza e polimento",
      "valor_total": 150.25,
      "saldo_devedor": 75.50,
      "data_vencimento": "2025-02-15",
      "status": "aberto"
    }
  ]
}
```

**Vantagem:** 🟢 JSON válido, tipos corretos!
- `valor_total`: `150.25` (float, não Decimal)
- `data_vencimento`: `"2025-02-15"` (string ISO, não datetime.date)
- Cliente recebe JSON limpo e padrão

---

## 2️⃣ EXEMPLO: Criar Novo Débito

### ❌ ANTES

**Código:**
```python
def create_debito(dsn: str, dados: Dict[str, Any], usuario_id: int | None):
    # ...
    cur.execute("""
        INSERT INTO debitos (paciente_id, descricao, valor_total, saldo_devedor, data_vencimento, criado_por)
        VALUES (%s, %s, %s, %s, %s, %s)
        RETURNING id, valor_total, data_vencimento
    """, (
        dados["paciente_id"],
        dados["descricao"],
        dados["valor_total"],
        dados["valor_total"],
        dados["data_vencimento"],
        usuario_id,
    ))
    debito = cur.fetchone()

    return {
        "mensagem": "Débito criado com sucesso",
        "debito": {
            "id": debito[0],
            "valor": float(debito[1]),  # Conversão manual e imprecisa
            "data_vencimento": debito[2],  # datetime.date, não string
        },
    }
```

**Response HTTP:**
```json
{
  "mensagem": "Débito criado com sucesso",
  "debito": {
    "id": 1,
    "valor": 150.25,
    "data_vencimento": "2025-02-15"
  }
}
```

**Problema:** 🟡 Conversão manual incompleta
- Desenvolvedor precisa lembrar de converter CADA valor
- Fácil esquecer conversões
- Não funciona para estruturas aninhadas

---

### ✅ DEPOIS

**Código:**
```python
from ..utils.serializers import serialize_record

def create_debito(dsn: str, dados: Dict[str, Any], usuario_id: int | None):
    # ...
    cur.execute("""
        INSERT INTO debitos (paciente_id, descricao, valor_total, saldo_devedor, data_vencimento, criado_por)
        VALUES (%s, %s, %s, %s, %s, %s)
        RETURNING id, valor_total, data_vencimento
    """, (
        dados["paciente_id"],
        dados["descricao"],
        dados["valor_total"],
        dados["valor_total"],
        dados["data_vencimento"],
        usuario_id,
    ))
    debito = cur.fetchone()

    return {
        "mensagem": "Débito criado com sucesso",
        "debito": serialize_record({  # ✅ Uma linha resolve
            "id": debito[0],
            "valor": debito[1],  # Decimal (será convertido)
            "data_vencimento": debito[2],  # date (será convertida)
        }),
    }
```

**Response HTTP:**
```json
{
  "mensagem": "Débito criado com sucesso",
  "debito": {
    "id": 1,
    "valor": 150.25,
    "data_vencimento": "2025-02-15"
  }
}
```

**Vantagem:** 🟢 Simples, consistente, sem erro!
- Sem conversão manual
- Funciona automaticamente
- Uma solução para todo tipo de dado

---

## 3️⃣ EXEMPLO: Listar Agendamentos com Datas e Horários

### ❌ ANTES

**Código:**
```python
def list_agendamentos(dsn: str, filtros: Dict[str, Any]):
    # ... query ...
    agendamentos = cur.fetchall()

    # Serializa cada agendamento para evitar erro JSON
    agendamentos_serializados = []
    for ag in agendamentos:
        serialized = {}
        for key, value in ag.items():
            if isinstance(value, (date, time)):
                serialized[key] = str(value)  # str() não é ISO format!
            else:
                serialized[key] = value
        agendamentos_serializados.append(serialized)

    return {"agendamentos": agendamentos_serializados}
```

**Problema:**
- `str(date(2025, 1, 15))` = `"2025-01-15"` ✓ OK
- `str(time(14, 30))` = `"14:30:00"` ✓ OK (por acaso)
- Mas `str(datetime(...))` = `"2025-01-15 14:30:00"` ❌ Não é ISO format padrão
- Código verboso e repetido

---

### ✅ DEPOIS

**Código:**
```python
from ..utils.serializers import serialize_record

def list_agendamentos(dsn: str, filtros: Dict[str, Any]):
    # ... query ...
    agendamentos = cur.fetchall()

    # Uma linha, sem lógica manual!
    return serialize_record({"agendamentos": agendamentos})
```

**Response HTTP:**
```json
{
  "agendamentos": [
    {
      "id": 1,
      "paciente_id": 1,
      "dentista_id": 2,
      "data_agendamento": "2025-01-20",
      "hora_agendamento": "14:30:00",
      "data_criacao": "2025-01-15T10:30:45",
      "status": "confirmado"
    }
  ]
}
```

**Vantagem:** 🟢 ISO format correto + código limpo!
- `date` → ISO format (`YYYY-MM-DD`)
- `time` → HH:MM:SS
- `datetime` → ISO format (`YYYY-MM-DDTHH:MM:SS`)

---

## 4️⃣ EXEMPLO: Resposta Complexa com Dados Aninhados

### ✅ Funciona Automaticamente!

**Código:**
```python
def get_paciente_completo(dsn: str, paciente_id: int):
    paciente = fetch_paciente(paciente_id)
    historico = fetch_historico(paciente_id)
    debitos = fetch_debitos(paciente_id)
    agendamentos = fetch_agendamentos(paciente_id)
    
    # Retorna estrutura complexa
    return serialize_record({
        "paciente": paciente,  # Contém datas
        "historico": historico,  # Contém datas e valores
        "debitos": debitos,  # Contém Decimals e datas
        "agendamentos": agendamentos,  # Contém datas e horas
    })
```

**Response HTTP (parte):**
```json
{
  "paciente": {
    "id": 1,
    "nome": "João Silva",
    "data_nascimento": "1985-06-15",
    "data_primeiro_atendimento": "2020-01-10"
  },
  "historico": [
    {
      "id": 1,
      "data_consulta": "2025-01-15",
      "anotacoes": "Limpeza realizada",
      "preco": 150.00
    }
  ],
  "debitos": [
    {
      "id": 1,
      "valor_total": 500.00,
      "saldo_devedor": 250.50,
      "data_vencimento": "2025-02-15"
    }
  ],
  "agendamentos": [
    {
      "id": 1,
      "data_agendamento": "2025-01-20",
      "hora_agendamento": "14:30:00",
      "status": "confirmado"
    }
  ]
}
```

**Nota:** 🟢 Todos os Decimals, dates e times foram automaticamente convertidos!
- Sem processar cada nível manualmente
- Funciona com estruturas arbitrariamente profundas

---

## 5️⃣ TABELA COMPARATIVA: CONVERSÃO DE TIPOS

| Tipo no Banco | Tipo Python (psycopg2) | ANTES (❌) | DEPOIS (✅) |
|--------------|------------------------|-----------|----------|
| `NUMERIC(10,2)` | `Decimal('150.25')` | `"Decimal('150.25')"` (string!) | `150.25` (float) |
| `DATE` | `date(2025, 1, 15)` | `"2025-01-15"` (luck) | `"2025-01-15"` (ISO) |
| `TIME` | `time(14, 30, 0)` | `"14:30:00"` (luck) | `"14:30:00"` (ISO) |
| `TIMESTAMP` | `datetime(2025, 1, 15, ...)` | `"2025-01-15 ..."` (not ISO) | `"2025-01-15T..."` (ISO) |
| `INTEGER` | `int` | ✅ Funciona | ✅ Funciona |
| `VARCHAR` | `str` | ✅ Funciona | ✅ Funciona |
| `BOOLEAN` | `bool` | ✅ Funciona | ✅ Funciona |

---

## 6️⃣ CÓDIGO RESUMO: PADRÃO DE USO

### Aplicar em Qualquer Serviço

**Template:**
```python
from ..utils.serializers import serialize_record

def meu_servico(dsn: str, param1: str, param2: int):
    """Descrição da função."""
    
    # Buscar dados do banco
    with get_connection(dsn) as conn:
        cur = conn.cursor(cursor_factory=RealDictCursor)
        cur.execute("SELECT ... FROM ... WHERE ...", params)
        resultado = cur.fetchall()
    
    # SEM conversão manual!
    # Apenas envolver com serialize_record()
    return serialize_record({
        "dados": resultado,
        "total": len(resultado),
        "sucesso": True,
    })
    
    # Pronto! JSON limpo e válido na saída
```

---

## 🎓 Resumo das Mudanças

| Aspecto | Antes | Depois |
|---------|-------|--------|
| **Conversão Manual** | ✓ Necessária | ✗ Automática |
| **Estruturas Aninhadas** | ✗ Difícil | ✓ Fácil |
| **ISO Format** | ✗ Inconsistente | ✓ Padrão |
| **Decimal Handling** | ✗ Quebra JSON | ✓ Converte float |
| **Linhas de Código** | 10-15 por função | 1 por função |
| **Erro Likelihood** | Alto | Baixo |

---

## ✨ Conclusão

A serialização centralizada em `serialize_record()` transforma:
- ❌ Conversões manuais, inconsistentes e proensas a erros
- ✅ Solução elegante, reutilizável e confiável

**Resultado:** JSON válido, cliente feliz, desenvolvedor mais produtivo! 🚀
