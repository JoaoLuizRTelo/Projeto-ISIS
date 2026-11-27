"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { odontoledgerApi } from "@/lib/api";

interface Paciente {
  id: number;
  nome: string;
  cpf: string;
  email: string;
  telefone: string;
  cidade: string;
  data_primeiro_atendimento: string | null;
}

const LIMIT = 15;

function useDebounce<T>(value: T, delay = 400): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export default function PacientesPage() {
  const [busca, setBusca] = useState("");
  const [pacientes, setPacientes] = useState<Paciente[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [situacao, setSituacao] = useState<"ativos" | "inativos" | "todos">(
    "ativos",
  );

  const buscaDebounced = useDebounce(busca);

  // Detecta se busca parece CPF (tem dígito e traço/ponto)
  const isProbablyCPF =
    (/[\d]{3}/.test(buscaDebounced) && /[.\-]/.test(buscaDebounced)) ||
    /^\d{6,}$/.test(buscaDebounced);

  const fetchPacientes = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      const params: Record<string, any> = { pagina, limit: LIMIT, situacao };
      if (buscaDebounced) {
        if (isProbablyCPF) params.cpf = buscaDebounced;
        else params.nome = buscaDebounced;
      }
      const resp = await odontoledgerApi.pacientes.listar(params);
      setPacientes(resp.data.pacientes ?? []);
      setTotal(resp.data.total ?? 0);
    } catch {
      setErro("Erro ao carregar pacientes.");
    } finally {
      setLoading(false);
    }
  }, [pagina, buscaDebounced, situacao]);

  // Reset para página 1 quando a busca muda
  useEffect(() => {
    setPagina(1);
  }, [buscaDebounced, situacao]);

  useEffect(() => {
    fetchPacientes();
  }, [fetchPacientes]);

  const totalPaginas = Math.ceil(total / LIMIT);

  const formatarData = (data: string | null) => {
    if (!data) return "—";
    const [ano, mes, dia] = data.split("-");
    return `${dia}/${mes}/${ano}`;
  };

  return (
    <div className="p-6">
      <div className="max-w-6xl mx-auto">
        {/* Cabeçalho */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Pacientes</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {total > 0
                ? `${total} paciente${total !== 1 ? "s" : ""} encontrado${total !== 1 ? "s" : ""}`
                : "Nenhum paciente encontrado"}
            </p>
          </div>
          <Link
            href="/pacientes/cadastro"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
          >
            + Novo Paciente
          </Link>
        </div>

        {/* Situação do cadastro */}
        <div className="mb-3 flex gap-1 rounded-lg bg-white border border-slate-200 p-1 w-fit">
          {(["ativos", "inativos", "todos"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setSituacao(s)}
              aria-pressed={situacao === s}
              className={`px-3 py-1 rounded-md text-xs font-medium capitalize ${
                situacao === s
                  ? "bg-slate-800 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        {/* Barra de pesquisa */}
        <div className="relative mb-4">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z"
            />
          </svg>
          <input
            type="text"
            placeholder="Buscar por nome ou CPF..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {busca && (
            <button
              onClick={() => setBusca("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              ✕
            </button>
          )}
        </div>

        {/* Erro */}
        {erro && (
          <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-lg text-sm">
            {erro}
          </div>
        )}

        {/* Tabela */}
        <div className="bg-white shadow overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-400 text-sm">
              Carregando...
            </div>
          ) : pacientes.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <svg
                className="w-10 h-10 mb-3 text-slate-300"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M17 20h5v-2a4 4 0 00-4-4h-1M9 20H4v-2a4 4 0 014-4h1m4-4a4 4 0 100-8 4 4 0 000 8z"
                />
              </svg>
              <p className="text-sm">Nenhum paciente encontrado</p>
              {busca && (
                <p className="text-xs mt-1">
                  Tente buscar por outro nome ou CPF
                </p>
              )}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left">
                  <th className="px-4 py-3 font-medium text-slate-500">Nome</th>
                  <th className="px-4 py-3 font-medium text-slate-500 hidden md:table-cell">
                    CPF
                  </th>
                  <th className="px-4 py-3 font-medium text-slate-500 hidden sm:table-cell">
                    Telefone
                  </th>
                  <th className="px-4 py-3 font-medium text-slate-500 hidden lg:table-cell">
                    Cidade
                  </th>
                  <th className="px-4 py-3 font-medium text-slate-500 hidden lg:table-cell">
                    1º Atendimento
                  </th>
                  <th className="px-4 py-3 font-medium text-slate-500 text-right">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody>
                {pacientes.map((p, i) => (
                  <tr
                    key={p.id}
                    className={` border border-[#000024] hover:bg-blue-50 transition-colors ${i % 2 === 0 ? "" : "bg-slate-50/40"}`}
                  >
                    <td className="px-4 py-3 border-t border-[#000024]">
                      <div className="font-medium text-slate-800">{p.nome}</div>
                      <div className="text-xs text-slate-400 md:hidden">
                        {p.cpf}
                      </div>
                    </td>
                    <td className="px-4 py-3 border-t border-[#000024] text-slate-600 hidden md:table-cell">
                      {p.cpf}
                    </td>
                    <td className="px-4 py-3 border-t border-[#000024] text-slate-600 hidden sm:table-cell">
                      {p.telefone || "—"}
                    </td>
                    <td className="px-4 py-3 border-t border-[#000024] text-slate-600 hidden lg:table-cell">
                      {p.cidade || "—"}
                    </td>
                    <td className="px-4 py-3 border-t border-[#000024] text-slate-600 hidden lg:table-cell">
                      {formatarData(p.data_primeiro_atendimento)}
                    </td>
                    <td className="px-4 py-3 border-t border-[#000024] text-right">
                      <Link
                        href={`/pacientes/${p.id}`}
                        className="text-blue-600 hover:text-blue-800 font-medium mr-3 transition-colors"
                      >
                        Ver
                      </Link>
                      <Link
                        href={`/pacientes/editar/${p.id}`}
                        className="text-slate-500 hover:text-slate-700 transition-colors"
                      >
                        Editar
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Paginação */}
        {totalPaginas > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-slate-500">
              Página {pagina} de {totalPaginas}
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
                disabled={pagina === 1}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 100 100"
                width="32"
                height="32"
              >
                <line
                  x1="75"
                  y1="50"
                  x2="25"
                  y2="50"
                  stroke="#2d6be4"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
                <polyline
                  points="45,30 25,50 45,70"
                  fill="none"
                  stroke="#2d6be4"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg> Anterior
              </button>
              <button
                onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                disabled={pagina === totalPaginas}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Próxima →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
