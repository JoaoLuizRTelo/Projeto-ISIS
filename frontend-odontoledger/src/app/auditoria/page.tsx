"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { odontoledgerApi } from "@/lib/api";
import { usePermissoes } from "@/store/auth";

// Trilha de auditoria — quem fez o quê, quando e de onde. Só o administrador.

interface Registro {
  id: number;
  data_criacao: string;
  tabela_afetada: string;
  registro_id: number;
  tipo_operacao: string;
  descricao: string | null;
  endereco_ip: string | null;
  usuario_nome: string | null;
  usuario_perfil: string | null;
  dados_anteriores: Record<string, unknown> | null;
  dados_novos: Record<string, unknown> | null;
  campos_alterados: string[];
}

const ROTULO_TABELA: Record<string, string> = {
  pacientes: "Paciente",
  debitos: "Débito",
  pagamentos: "Pagamento",
  historico_clinico: "Prontuário",
  agendamentos: "Agendamento",
  parcelamentos: "Parcelamento",
  parcelas: "Parcela",
  usuarios: "Usuário",
  procedimentos: "Procedimento",
};

const ROTULO_TIPO: Record<string, string> = {
  INSERT: "Criação",
  UPDATE: "Alteração",
  DELETE: "Exclusão",
  EXPORTACAO: "Exportação de dados",
  ANONIMIZACAO: "Anonimização",
  CONSENTIMENTO: "Consentimento",
  REVOGACAO: "Revogação de consentimento",
  LEMBRETE_COBRANCA: "Lembrete de cobrança",
};

const COR_TIPO: Record<string, string> = {
  INSERT: "bg-emerald-50 text-emerald-800",
  UPDATE: "bg-blue-50 text-blue-800",
  DELETE: "bg-red-50 text-red-700",
  EXPORTACAO: "bg-violet-50 text-violet-800",
  ANONIMIZACAO: "bg-red-50 text-red-700",
};

const LIMITE = 50;

const dataHora = (d: string) =>
  new Date(d).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

const valor = (v: unknown) =>
  v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);

const campo = "block mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white";

export default function AuditoriaPage() {
  const { isAdmin } = usePermissoes();
  const [filtros, setFiltros] = useState({
    tabela: "",
    tipo: "",
    paciente_id: "",
    inicio: "",
    fim: "",
  });
  const [pagina, setPagina] = useState(1);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [total, setTotal] = useState(0);
  const [tabelas, setTabelas] = useState<string[]>([]);
  const [tipos, setTipos] = useState<string[]>([]);
  const [aberto, setAberto] = useState<number | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(
    async (p: number) => {
      setCarregando(true);
      setErro(null);
      try {
        const params = Object.fromEntries(
          Object.entries({ ...filtros, pagina: p, limite: LIMITE }).filter(
            ([, v]) => v !== "",
          ),
        );
        const r = await odontoledgerApi.auditoria.listar(params);
        setRegistros(r.data.registros);
        setTotal(r.data.total);
        setTabelas(r.data.tabelas);
        setTipos(r.data.tipos);
        setPagina(p);
      } catch (err: any) {
        setErro(err.response?.data?.erro ?? "Erro ao carregar a auditoria.");
      } finally {
        setCarregando(false);
      }
    },
    [filtros],
  );

  useEffect(() => {
    if (isAdmin) carregar(1);
    // Só na abertura; depois, pelo botão.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="p-8 text-sm text-slate-500">
        A auditoria é restrita ao administrador.
      </div>
    );
  }

  const paginas = Math.max(Math.ceil(total / LIMITE), 1);

  return (
    <div className="min-h-screen px-4 sm:px-6 py-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header>
          <h1 className="text-2xl font-bold text-slate-800">Auditoria</h1>
          <p className="text-sm text-slate-500 mt-1">
            Toda criação, alteração e exclusão de pacientes, prontuário, agenda
            e financeiro, com o usuário e o IP de origem — além das exportações
            de dados, consentimentos e anonimizações (LGPD).
          </p>
        </header>

        <div className="rounded-2xl bg-white border border-slate-100 shadow-sm p-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6 items-end">
          <label className="text-xs text-slate-500">
            Área
            <select
              value={filtros.tabela}
              onChange={(e) => setFiltros({ ...filtros, tabela: e.target.value })}
              className={campo}
            >
              <option value="">Todas</option>
              {tabelas.map((t) => (
                <option key={t} value={t}>
                  {ROTULO_TABELA[t] ?? t}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-500">
            Operação
            <select
              value={filtros.tipo}
              onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value })}
              className={campo}
            >
              <option value="">Todas</option>
              {tipos.map((t) => (
                <option key={t} value={t}>
                  {ROTULO_TIPO[t] ?? t}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-500">
            Nº do paciente
            <input
              type="number"
              min="1"
              value={filtros.paciente_id}
              onChange={(e) => setFiltros({ ...filtros, paciente_id: e.target.value })}
              className={campo}
            />
          </label>
          <label className="text-xs text-slate-500">
            De
            <input
              type="date"
              value={filtros.inicio}
              onChange={(e) => setFiltros({ ...filtros, inicio: e.target.value })}
              className={campo}
            />
          </label>
          <label className="text-xs text-slate-500">
            Até
            <input
              type="date"
              value={filtros.fim}
              onChange={(e) => setFiltros({ ...filtros, fim: e.target.value })}
              className={campo}
            />
          </label>
          <button
            onClick={() => carregar(1)}
            disabled={carregando}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium disabled:opacity-50"
          >
            {carregando ? "Buscando..." : "Filtrar"}
          </button>
        </div>

        {erro && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            {erro}
          </p>
        )}

        <div className="rounded-2xl bg-white border border-slate-100 shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b bg-slate-50">
                <th className="px-4 py-3 font-medium">Quando</th>
                <th className="px-4 py-3 font-medium">Usuário</th>
                <th className="px-4 py-3 font-medium">Operação</th>
                <th className="px-4 py-3 font-medium">Registro</th>
                <th className="px-4 py-3 font-medium">Campos alterados</th>
                <th className="px-4 py-3 font-medium">IP</th>
              </tr>
            </thead>
            <tbody>
              {registros.length === 0 && !carregando && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Nenhum registro com esses filtros.
                  </td>
                </tr>
              )}
              {registros.map((r) => (
                <Fragment key={r.id}>
                  <tr
                    className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer"
                    onClick={() => setAberto(aberto === r.id ? null : r.id)}
                    aria-expanded={aberto === r.id}
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap tabular-nums text-slate-600">
                      {dataHora(r.data_criacao)}
                    </td>
                    <td className="px-4 py-2.5">
                      {r.usuario_nome ?? (
                        <span className="text-slate-400">sistema</span>
                      )}
                      {r.usuario_perfil && (
                        <span className="block text-xs text-slate-400">
                          {r.usuario_perfil}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`text-xs font-medium rounded-full px-2 py-0.5 ${COR_TIPO[r.tipo_operacao] ?? "bg-slate-100 text-slate-700"}`}
                      >
                        {ROTULO_TIPO[r.tipo_operacao] ?? r.tipo_operacao}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {ROTULO_TABELA[r.tabela_afetada] ?? r.tabela_afetada} #
                      {r.registro_id}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">
                      {r.campos_alterados.length > 0
                        ? r.campos_alterados.join(", ")
                        : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-400 tabular-nums">
                      {r.endereco_ip ?? "—"}
                    </td>
                  </tr>
                  {aberto === r.id && (
                    <tr className="bg-slate-50">
                      <td colSpan={6} className="px-4 py-3">
                        {r.campos_alterados.length > 0 ? (
                          <table className="text-xs w-full">
                            <thead>
                              <tr className="text-left text-slate-500">
                                <th className="py-1 pr-4 font-medium">Campo</th>
                                <th className="py-1 pr-4 font-medium">Antes</th>
                                <th className="py-1 font-medium">Depois</th>
                              </tr>
                            </thead>
                            <tbody>
                              {r.campos_alterados.map((c) => (
                                <tr key={c}>
                                  <td className="py-1 pr-4 font-mono">{c}</td>
                                  <td className="py-1 pr-4 text-red-700 break-all">
                                    {valor(r.dados_anteriores?.[c])}
                                  </td>
                                  <td className="py-1 text-emerald-800 break-all">
                                    {valor(r.dados_novos?.[c])}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : (
                          <pre className="text-xs text-slate-600 whitespace-pre-wrap break-all">
                            {r.descricao}
                            {"\n"}
                            {JSON.stringify(r.dados_novos ?? r.dados_anteriores, null, 2)}
                          </pre>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>
            {total} registro(s) · página {pagina} de {paginas}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => carregar(pagina - 1)}
              disabled={pagina <= 1 || carregando}
              className="px-3 py-1.5 rounded-lg border border-slate-300 disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              onClick={() => carregar(pagina + 1)}
              disabled={pagina >= paginas || carregando}
              className="px-3 py-1.5 rounded-lg border border-slate-300 disabled:opacity-40"
            >
              Próxima
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
