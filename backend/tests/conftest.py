"""Fixtures dos testes de integração do OdontoLedger.

A suíte roda contra o **banco de teste** (`DATABASE_URL_TEST` no `.env`) e
nunca contra o de produção: sem a variável, tudo é pulado; se ela apontar
para o mesmo DSN de `DATABASE_URL`, a suíte aborta.

Isolamento: não dá para envolver os testes numa transação, porque cada
serviço abre a própria conexão e dá commit (`app/db.py`). Em vez disso, cada
teste registra o que criou na `fabrica` e a limpeza roda no teardown, mesmo
quando o teste falha. As linhas que os serviços geram por tabela (`pagamentos`,
`parcelas`) morrem por CASCADE; as de efeito colateral (`notificacoes`,
`log_atividades`) são apagadas por marca d'água no fim da sessão.
"""

from __future__ import annotations

import os
import random
from typing import Any, Dict, List

import psycopg2
import pytest
from dotenv import load_dotenv
from psycopg2.extras import RealDictCursor
from werkzeug.security import generate_password_hash

from app import create_app

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
load_dotenv(os.path.join(BASE_DIR, ".env"))

SENHA_PADRAO = "senha-de-teste-123"


# ── Conexão ───────────────────────────────────────────────────────────────────


@pytest.fixture(scope="session")
def dsn() -> str:
    url_teste = os.getenv("DATABASE_URL_TEST")
    if not url_teste:
        pytest.skip("DATABASE_URL_TEST não configurada no .env")
    if url_teste == os.getenv("DATABASE_URL"):
        pytest.fail(
            "DATABASE_URL_TEST é igual a DATABASE_URL — a suíte apagaria dados "
            "do banco de produção. Aponte DATABASE_URL_TEST para o banco de teste."
        )
    return url_teste


@pytest.fixture(scope="session")
def conectar(dsn: str):
    """Fábrica de conexões cruas, para montar cenário e conferir o resultado."""

    def _conectar():
        return psycopg2.connect(dsn, connect_timeout=15)

    return _conectar


@pytest.fixture
def consultar(conectar):
    """Executa um SELECT e devolve a primeira linha como dict (ou None)."""

    def _consultar(sql: str, params: tuple = ()) -> Dict[str, Any] | None:
        with conectar() as conn:
            cur = conn.cursor(cursor_factory=RealDictCursor)
            cur.execute(sql, params)
            linha = cur.fetchone()
            return dict(linha) if linha else None

    return _consultar


@pytest.fixture
def consultar_todos(conectar):
    """Executa um SELECT e devolve todas as linhas como lista de dicts."""

    def _consultar_todos(sql: str, params: tuple = ()) -> List[Dict[str, Any]]:
        with conectar() as conn:
            cur = conn.cursor(cursor_factory=RealDictCursor)
            cur.execute(sql, params)
            return [dict(linha) for linha in cur.fetchall()]

    return _consultar_todos


# ── Aplicação ─────────────────────────────────────────────────────────────────


@pytest.fixture(scope="session")
def app(dsn: str):
    """App real, com o DSN trocado para o banco de teste.

    A troca é feita aqui e não em `config.py` de propósito: o código de
    produção não sabe que existe uma suíte de testes.
    """
    aplicacao = create_app()
    aplicacao.config["DATABASE_URL"] = dsn
    aplicacao.config["TESTING"] = True
    return aplicacao


@pytest.fixture
def client(app):
    return app.test_client()


# ── Dados de teste ────────────────────────────────────────────────────────────


def _sufixo() -> str:
    """Sufixo aleatório para e-mail e CPF, que são únicos no banco."""
    return str(random.randint(10**9, 10**10 - 1))


class Fabrica:
    """Cria registros descartáveis e guarda os ids para a limpeza."""

    def __init__(self, conectar):
        self._conectar = conectar
        self.usuarios: List[int] = []
        self.pacientes: List[int] = []
        self.procedimentos: List[int] = []

    def _inserir(self, sql: str, params: tuple) -> Dict[str, Any]:
        with self._conectar() as conn:
            cur = conn.cursor(cursor_factory=RealDictCursor)
            cur.execute(sql, params)
            return dict(cur.fetchone())

    def usuario(
        self, tipo_usuario: str = "admin", senha: str = SENHA_PADRAO, ativo: bool = True
    ) -> Dict[str, Any]:
        sufixo = _sufixo()
        linha = self._inserir(
            """
            INSERT INTO usuarios (nome, email, senha_hash, tipo_usuario, ativo)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING id, nome, email, tipo_usuario
            """,
            (
                f"Teste {tipo_usuario} {sufixo}",
                f"teste.{tipo_usuario}.{sufixo}@exemplo.test",
                generate_password_hash(senha),
                tipo_usuario,
                ativo,
            ),
        )
        linha["senha"] = senha
        self.usuarios.append(linha["id"])
        return linha

    def paciente(self, **campos: Any) -> Dict[str, Any]:
        sufixo = _sufixo()
        dados = {
            "nome": f"Paciente Teste {sufixo}",
            "cpf": _sufixo() + "1",
            "data_nascimento": "1990-01-01",
            "endereco": "Rua de Teste, 100",
            "cidade": "Cuiabá",
            "estado": "MT",
            "cep": "78000-000",
            "rg": "1234567",
            **campos,
        }
        linha = self._inserir(
            """
            INSERT INTO pacientes (nome, cpf, data_nascimento, endereco, cidade,
                                   estado, cep, rg)
            VALUES (%(nome)s, %(cpf)s, %(data_nascimento)s, %(endereco)s,
                    %(cidade)s, %(estado)s, %(cep)s, %(rg)s)
            RETURNING id, nome, cpf
            """,
            dados,
        )
        self.pacientes.append(linha["id"])
        return linha

    def procedimento(
        self, valor_padrao: str = "250.00", ativo: bool = True
    ) -> Dict[str, Any]:
        linha = self._inserir(
            """
            INSERT INTO procedimentos (nome, valor_padrao, ativo)
            VALUES (%s, %s, %s)
            RETURNING id, nome, valor_padrao, ativo
            """,
            (f"Procedimento Teste {_sufixo()}", valor_padrao, ativo),
        )
        self.procedimentos.append(linha["id"])
        return linha

    def debito(
        self,
        paciente_id: int,
        valor: str = "500.00",
        status: str = "aberto",
        dias_vencimento: int = 30,
    ) -> Dict[str, Any]:
        """Débito inserido direto no banco, para montar cenário sem usar a API."""
        return self._inserir(
            f"""
            INSERT INTO debitos (paciente_id, descricao, valor_total, saldo_devedor,
                                 data_vencimento, status)
            VALUES (%s, %s, %s, %s, CURRENT_DATE + {int(dias_vencimento)}, %s)
            RETURNING id, valor_total, saldo_devedor, status
            """,
            (paciente_id, "Débito de teste", valor, valor, status),
        )

    def limpar(self) -> None:
        """Remove o que foi criado, na ordem que as FKs permitem.

        `pacientes` cascateia débitos, agendamentos, pagamentos e histórico;
        `parcelamentos` não cascateia do paciente (NO ACTION), então sai antes.
        """
        if not (self.usuarios or self.pacientes or self.procedimentos):
            return
        with self._conectar() as conn:
            cur = conn.cursor()
            if self.pacientes:
                cur.execute(
                    "DELETE FROM pagamentos WHERE paciente_id = ANY(%s)",
                    (self.pacientes,),
                )
                cur.execute(
                    "DELETE FROM parcelamentos WHERE paciente_id = ANY(%s)",
                    (self.pacientes,),
                )
                cur.execute(
                    "DELETE FROM pacientes WHERE id = ANY(%s)", (self.pacientes,)
                )
            if self.procedimentos:
                cur.execute(
                    "DELETE FROM procedimentos WHERE id = ANY(%s)",
                    (self.procedimentos,),
                )
            if self.usuarios:
                cur.execute(
                    "DELETE FROM metas_financeiras WHERE definido_por = ANY(%s)",
                    (self.usuarios,),
                )
                cur.execute(
                    "DELETE FROM log_atividades WHERE usuario_id = ANY(%s)",
                    (self.usuarios,),
                )
                cur.execute(
                    "DELETE FROM usuarios WHERE id = ANY(%s)", (self.usuarios,)
                )


@pytest.fixture
def fabrica(conectar):
    f = Fabrica(conectar)
    yield f
    f.limpar()


@pytest.fixture(scope="session", autouse=True)
def _limpar_efeitos_colaterais(conectar, dsn):
    """Apaga notificações e logs gerados pela suíte.

    São tabelas de efeito colateral: os serviços escrevem nelas para usuários
    que já existiam no banco (os perfis financeiros recebem aviso de débito
    novo), então não dá para limpar por id de registro criado. A marca d'água
    resolve: some tudo que nasceu depois do início da sessão de testes.
    """
    with conectar() as conn:
        cur = conn.cursor()
        cur.execute("SELECT COALESCE(MAX(id), 0) FROM notificacoes")
        max_notificacoes = cur.fetchone()[0]
        cur.execute("SELECT COALESCE(MAX(id), 0) FROM log_atividades")
        max_logs = cur.fetchone()[0]

    yield

    with conectar() as conn:
        cur = conn.cursor()
        cur.execute("DELETE FROM notificacoes WHERE id > %s", (max_notificacoes,))
        cur.execute("DELETE FROM log_atividades WHERE id > %s", (max_logs,))


# ── Autenticação ──────────────────────────────────────────────────────────────


@pytest.fixture
def autenticar(client):
    """Faz login pela API e devolve o cabeçalho Authorization."""

    def _autenticar(usuario: Dict[str, Any]) -> Dict[str, str]:
        resposta = client.post(
            "/api/auth/login",
            json={"email": usuario["email"], "senha": usuario["senha"]},
        )
        assert resposta.status_code == 200, resposta.get_json()
        return {"Authorization": f"Bearer {resposta.get_json()['token']}"}

    return _autenticar


@pytest.fixture
def admin(fabrica) -> Dict[str, Any]:
    return fabrica.usuario("admin")


@pytest.fixture
def dentista(fabrica) -> Dict[str, Any]:
    return fabrica.usuario("dentista")


@pytest.fixture
def secretaria(fabrica) -> Dict[str, Any]:
    return fabrica.usuario("secretaria")


@pytest.fixture
def auth_admin(autenticar, admin) -> Dict[str, str]:
    return autenticar(admin)


@pytest.fixture
def auth_dentista(autenticar, dentista) -> Dict[str, str]:
    return autenticar(dentista)


@pytest.fixture
def auth_secretaria(autenticar, secretaria) -> Dict[str, str]:
    return autenticar(secretaria)


@pytest.fixture
def paciente(fabrica) -> Dict[str, Any]:
    return fabrica.paciente()


@pytest.fixture
def forma_dinheiro(consultar) -> int:
    forma = consultar("SELECT id FROM FormasPagamentos WHERE codigo = 'dinheiro'")
    assert forma, "o banco de teste precisa das formas de pagamento cadastradas"
    return forma["id"]


@pytest.fixture
def forma_permuta(consultar) -> int:
    forma = consultar("SELECT id FROM FormasPagamentos WHERE codigo = 'permuta'")
    assert forma, "o banco de teste precisa da forma de pagamento 'permuta'"
    return forma["id"]
