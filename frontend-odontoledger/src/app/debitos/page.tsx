"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { odontoledgerApi } from "@/lib/api";
import {
  ROTULO_STATUS_DEBITO,
  badgeStatusDebito,
  debitoPendente,
  rotuloStatusDebito,
} from "@/lib/statusDebito";
import {
  DebitoDuplicado,
  DecisaoDebitoDuplicado,
  extrairDebitoDuplicado,
} from "@/lib/debitoDuplicado";
import { DebitoDuplicadoDialog } from "@/components/DebitoDuplicadoDialog";
import { usePermissoes } from "@/store/auth";

// ── Tipos ─────────────────────────────────────────────────────────────────────

interface Paciente {
  id: number;
  nome: string;
}

interface Debito {
  id: number;
  paciente_id: number;
  paciente_nome: string;
  descricao: string;
  procedimento_nome: string | null;
  valor_total: number;
  saldo_devedor: number;
  data_vencimento: string;
  status: string;
}

interface NovoDebito {
  paciente_id: string;
  descricao: string;
  procedimento_id: string;
  valor_total: string;
  data_vencimento: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const fmt = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    v,
  );

const fmtData = (d: string) => {
  if (!d) return "—";
  const [ano, mes, dia] = d.split("T")[0].split("-");
  return `${dia}/${mes}/${ano}`;
};

const novoVazio = (): NovoDebito => ({
  paciente_id: "",
  descricao: "",
  procedimento_id: "",
  valor_total: "",
  data_vencimento: "",
});

interface Procedimento {
  id: number;
  nome: string;
  valor_padrao: number;
}

// ── Componente ────────────────────────────────────────────────────────────────

export default function GestaoDebitosPage() {
  const { podeFinanceiro } = usePermissoes();
  const [debitos, setDebitos] = useState<Debito[]>([]);
  const [pacientes, setPacientes] = useState<Paciente[]>([]);
  const [procedimentos, setProcedimentos] = useState<Procedimento[]>([]);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);

  // Formulário
  const [form, setForm] = useState<NovoDebito>(novoVazio());
  const [buscaPaciente, setBuscaPaciente] = useState("");
  const [duplicado, setDuplicado] = useState<DebitoDuplicado | null>(null);

  // Filtros
  const [filtroStatus, setFiltroStatus] = useState<string>("todos");
  const [filtroBusca, setFiltroBusca] = useState("");

  // ── Carregamento ───────────────────────────────────────────────────────────

  const carregarDados = useCallback(async () => {
    setLoading(true);
    try {
      const [resDebitos, resPacientes, resProcedimentos] = await Promise.all([
        odontoledgerApi.debitos.listarTodos({ limit: 500 }),
        odontoledgerApi.pacientes.listar({ limit: 500 }),
        odontoledgerApi.procedimentos.listar(),
      ]);
      setDebitos(resDebitos.data.debitos ?? []);
      setPacientes(resPacientes.data.pacientes ?? []);
      setProcedimentos(resProcedimentos.data.procedimentos ?? []);
    } catch {
      setErro("Erro ao carregar dados.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  const mostrarSucesso = (msg: string) => {
    setSucesso(msg);
    setTimeout(() => setSucesso(null), 3500);
  };

  // ── Filtro de pacientes para o campo de busca ──────────────────────────────

  const pacientesFiltrados = buscaPaciente.trim()
    ? pacientes.filter((p) =>
        p.nome.toLowerCase().includes(buscaPaciente.toLowerCase()),
      )
    : [];

  // Escolher um procedimento do catálogo preenche a descrição e sugere o
  // valor de tabela; ambos continuam editáveis (desconto, pacote).
  const selecionarProcedimento = (id: string) => {
    const proc = procedimentos.find((p) => String(p.id) === id);
    setForm((prev) => ({
      ...prev,
      procedimento_id: id,
      descricao: proc ? proc.nome : prev.descricao,
      valor_total: proc ? String(proc.valor_padrao) : prev.valor_total,
    }));
  };

  const selecionarPaciente = (p: Paciente) => {
    setForm((prev) => ({ ...prev, paciente_id: String(p.id) }));
    setBuscaPaciente(p.nome);
  };

  // ── Submissão do formulário ────────────────────────────────────────────────

  // Passo 6 da Fig. 3: o backend recusa com 409 quando o paciente já tem
  // pendência; a segunda tentativa leva a decisão (somar ou débito separado).
  const enviarDebito = async (decisao?: DecisaoDebitoDuplicado) => {
    setSalvando(true);
    setErro(null);
    try {
      const { data } = await odontoledgerApi.debitos.criar({
        paciente_id: Number(form.paciente_id),
        descricao: form.descricao,
        procedimento_id: form.procedimento_id
          ? Number(form.procedimento_id)
          : undefined,
        valor_total: parseFloat(form.valor_total),
        data_vencimento: form.data_vencimento,
        ...(decisao ?? {}),
      });
      setDuplicado(null);
      setForm(novoVazio());
      setBuscaPaciente("");
      mostrarSucesso(
        data?.incrementado
          ? "Débito existente aumentado com sucesso."
          : "Débito registrado com sucesso.",
      );
      await carregarDados();
    } catch (err: any) {
      const pendencia = extrairDebitoDuplicado(err);
      if (pendencia) {
        setDuplicado(pendencia);
        return;
      }
      setDuplicado(null);
      setErro(err.response?.data?.erro ?? "Erro ao registrar débito.");
    } finally {
      setSalvando(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.paciente_id) {
      setErro("Selecione um paciente.");
      return;
    }
    void enviarDebito();
  };

  // ── Débitos filtrados ──────────────────────────────────────────────────────

  const debitosFiltrados = debitos.filter((d) => {
    const matchStatus = filtroStatus === "todos" || d.status === filtroStatus;
    const term = filtroBusca.toLowerCase();
    const matchBusca =
      !term ||
      d.paciente_nome?.toLowerCase().includes(term) ||
      d.descricao?.toLowerCase().includes(term);
    return matchStatus && matchBusca;
  });

  const totalEmAberto = debitos
    .filter(debitoPendente)
    .reduce((acc, d) => acc + d.saldo_devedor, 0);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Hero */}
      <div className="bg-linear-to-br from-indigo-800 via-indigo-600 to-indigo-500 px-6 pt-8 pb-20">
        <div className="max-w-5xl mx-auto">
          <h1 className="text-3xl font-bold text-white tracking-tight">
            Gestão de Débitos
          </h1>
          <p className="text-indigo-200 text-sm mt-1">
            Registre e acompanhe todos os débitos da clínica.
          </p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 -mt-12 pb-16 space-y-6">
        {/* Feedback */}
        {sucesso && (
          <div className="p-3 bg-green-100 text-green-700 rounded-xl text-sm font-medium shadow-sm">
            ✓ {sucesso}
          </div>
        )}
        {erro && (
          <div className="p-3 bg-red-100 text-red-700 rounded-xl text-sm shadow-sm">
            {erro}
          </div>
        )}

        {!podeFinanceiro && (
          <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-sm">
            Seu perfil tem acesso somente de leitura ao financeiro. Registrar e
            baixar valores é atribuição da secretaria ou do administrador.
          </div>
        )}

        {/* ── Card Formulário ── */}
        {podeFinanceiro && (
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl shadow-md border border-slate-100 overflow-hidden"
          >
            {/* Cabeçalho do card */}
            <div className="bg-linear-to-r from-indigo-600 to-indigo-500 px-6 py-4">
              <h2 className="text-white font-semibold text-base">
                Novo Débito
              </h2>
              <p className="text-indigo-200 text-xs mt-0.5">
                Preencha os dados para registrar um débito.
              </p>
            </div>

            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Paciente — busca com autocomplete */}
              <div className="sm:col-span-2 relative">
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  Paciente <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Digite o nome do paciente..."
                  value={buscaPaciente}
                  onChange={(e) => {
                    setBuscaPaciente(e.target.value);
                    setForm((prev) => ({ ...prev, paciente_id: "" }));
                  }}
                  required={!form.paciente_id}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                />
                {/* Dropdown de sugestões */}
                {pacientesFiltrados.length > 0 && !form.paciente_id && (
                  <ul className="absolute z-10 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                    {pacientesFiltrados.slice(0, 8).map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => selecionarPaciente(p)}
                          className="w-full text-left px-4 py-2.5 text-sm hover:bg-indigo-50 hover:text-indigo-700 transition-colors first:rounded-t-xl last:rounded-b-xl"
                        >
                          {p.nome}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {form.paciente_id && (
                  <p className="text-xs text-indigo-600 mt-1 font-medium">
                    ✓ Paciente selecionado
                  </p>
                )}
              </div>

              {/* Descrição / Procedimento */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  Procedimento do catálogo
                </label>
                <select
                  value={form.procedimento_id}
                  onChange={(e) => selecionarProcedimento(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                >
                  <option value="">Nenhum — descrever livremente abaixo</option>
                  {procedimentos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome} — {fmt(p.valor_padrao)}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-400">
                  Ao escolher, a descrição e o valor abaixo são preenchidos com
                  os dados de tabela — e continuam editáveis.
                </p>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  Descrição <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Ex: Limpeza, Extração, Ortodontia..."
                  value={form.descricao}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, descricao: e.target.value }))
                  }
                  required
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                />
              </div>

              {/* Valor */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  Valor do Débito (R$) <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 font-medium">
                    R$
                  </span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0,00"
                    value={form.valor_total}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        valor_total: e.target.value,
                      }))
                    }
                    required
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                  />
                </div>
              </div>

              {/* Data de vencimento */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  Data de Vencimento <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={form.data_vencimento}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      data_vencimento: e.target.value,
                    }))
                  }
                  required
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                />
              </div>
            </div>

            {/* Rodapé do card */}
            <div className="border-t border-slate-100 px-6 py-4 flex justify-end gap-3 bg-slate-50">
              <button
                type="button"
                onClick={() => {
                  setForm(novoVazio());
                  setBuscaPaciente("");
                  setErro(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Limpar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="px-5 py-2 rounded-xl bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
              >
                {salvando ? "Salvando..." : "Registrar Débito"}
              </button>
            </div>
          </form>
        )}

        {/* ── Resumo ── */}
        {!loading && totalEmAberto > 0 && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-5 py-3 flex items-center justify-between">
            <span className="text-sm text-red-700 font-medium">
              Total em aberto
            </span>
            <span className="text-lg font-bold text-red-700">
              {fmt(totalEmAberto)}
            </span>
          </div>
        )}

        {/* ── Filtros ── */}
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            placeholder="Buscar por paciente ou descrição..."
            value={filtroBusca}
            onChange={(e) => setFiltroBusca(e.target.value)}
            className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white"
          />
          <select
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value)}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
          >
            <option value="todos">Todos os status</option>
            {Object.entries(ROTULO_STATUS_DEBITO).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </div>

        {/* ── Lista de débitos ── */}
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="bg-white rounded-2xl h-20 animate-pulse border border-slate-100"
              />
            ))}
          </div>
        ) : debitosFiltrados.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-12 text-center text-slate-400 text-sm">
            Nenhum débito encontrado.
          </div>
        ) : (
          <div className="space-y-3">
            {debitosFiltrados.map((d) => (
              <div
                key={d.id}
                className="bg-white rounded-2xl shadow-sm border border-slate-100 px-5 py-4 flex items-start justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  {/* Paciente */}
                  <p className="text-xs font-semibold text-indigo-600 mb-0.5">
                    {d.paciente_nome ?? "—"}
                  </p>
                  {/* Descrição + badge */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium text-slate-800 truncate">
                      {d.descricao}
                      {d.procedimento_nome && (
                        <span className="ml-2 align-middle inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
                          catálogo
                        </span>
                      )}
                    </p>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium ${badgeStatusDebito(d.status)}`}
                    >
                      {rotuloStatusDebito(d.status)}
                    </span>
                  </div>
                  {/* Metadados */}
                  <div className="flex gap-4 mt-1 text-xs text-slate-400 flex-wrap">
                    <span>Vence {fmtData(d.data_vencimento)}</span>
                    <span>Total: {fmt(d.valor_total)}</span>
                    {d.saldo_devedor !== d.valor_total && (
                      <span className="text-red-500 font-medium">
                        Saldo: {fmt(d.saldo_devedor)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1.5">
                  <p
                    className={`text-base font-bold ${
                      debitoPendente(d) ? "text-red-600" : "text-green-600"
                    }`}
                  >
                    {fmt(d.saldo_devedor)}
                  </p>
                  {/* CT-002: selecionar o débito → criar parcelamento */}
                  {podeFinanceiro && debitoPendente(d) && (
                    <Link
                      href={`/parcelamentos?paciente_id=${d.paciente_id}&debito_id=${d.id}`}
                      className="text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg transition-colors"
                    >
                      Parcelar
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <DebitoDuplicadoDialog
        dados={duplicado}
        valorNovo={parseFloat(form.valor_total) || 0}
        salvando={salvando}
        onDecidir={(decisao) => void enviarDebito(decisao)}
        onCancelar={() => setDuplicado(null)}
      />
    </div>
  );
}
