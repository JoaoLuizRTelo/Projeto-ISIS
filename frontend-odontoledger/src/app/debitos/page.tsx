"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { odontoledgerApi } from "@/lib/api";
import {
  ROTULO_STATUS_DEBITO,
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
    <div className="ol-pagina md:pl-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">
              Débitos
            </h1>
            <p className="mt-1 text-sm text-tinta-2">
              O que cada paciente ainda deve à clínica.
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-wide text-tinta-3 mb-1.5">
              Em aberto
            </p>
            <p className="ol-num text-2xl font-bold text-deve">
              {loading ? "—" : fmt(totalEmAberto)}
            </p>
          </div>
        </header>

        <Avisos sucesso={sucesso} erro={erro} />

        {!podeFinanceiro && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Seu perfil tem acesso somente de leitura ao financeiro. Registrar e
            baixar valores é atribuição da secretaria ou do administrador.
          </p>
        )}

        {/* ── Formulário ── */}
        {podeFinanceiro && (
          <form onSubmit={handleSubmit} className="ol-cartao p-5 sm:p-6">
            <h2 className="text-base font-semibold text-slate-800">Novo débito</h2>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
              {/* Paciente — busca com autocomplete */}
              <div className="sm:col-span-2 relative">
                <label htmlFor="debito-paciente" className="ol-rotulo">
                  Paciente
                </label>
                <input
                  id="debito-paciente"
                  type="text"
                  placeholder="Digite o nome do paciente"
                  autoComplete="off"
                  value={buscaPaciente}
                  onChange={(e) => {
                    setBuscaPaciente(e.target.value);
                    setForm((prev) => ({ ...prev, paciente_id: "" }));
                  }}
                  required={!form.paciente_id}
                  className="ol-campo"
                />
                {pacientesFiltrados.length > 0 && !form.paciente_id && (
                  <ul className="ol-flutuante absolute z-10 top-full left-0 right-0 mt-1 p-1 max-h-56 overflow-y-auto">
                    {pacientesFiltrados.slice(0, 8).map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => selecionarPaciente(p)}
                          className="w-full text-left px-3 py-2 rounded-md text-sm text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-anil"
                        >
                          {p.nome}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="debito-procedimento" className="ol-rotulo">
                  Procedimento do catálogo{" "}
                  <span className="font-normal text-tinta-3">(opcional)</span>
                </label>
                <select
                  id="debito-procedimento"
                  value={form.procedimento_id}
                  onChange={(e) => selecionarProcedimento(e.target.value)}
                  className="ol-campo"
                >
                  <option value="">Nenhum, vou descrever abaixo</option>
                  {procedimentos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome} · {fmt(p.valor_padrao)}
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-xs text-tinta-3">
                  Preenche a descrição e o valor de tabela. Os dois continuam
                  editáveis.
                </p>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="debito-descricao" className="ol-rotulo">
                  Descrição
                </label>
                <input
                  id="debito-descricao"
                  type="text"
                  placeholder="Ex.: limpeza, extração, manutenção do aparelho"
                  value={form.descricao}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, descricao: e.target.value }))
                  }
                  required
                  className="ol-campo"
                />
              </div>

              <div>
                <label htmlFor="debito-valor" className="ol-rotulo">
                  Valor
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-tinta-3">
                    R$
                  </span>
                  <input
                    id="debito-valor"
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
                    className="ol-campo ol-num pl-9!"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="debito-vencimento" className="ol-rotulo">
                  Vencimento
                </label>
                <input
                  id="debito-vencimento"
                  type="date"
                  value={form.data_vencimento}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      data_vencimento: e.target.value,
                    }))
                  }
                  required
                  className="ol-campo"
                />
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-linha flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setForm(novoVazio());
                  setBuscaPaciente("");
                  setErro(null);
                }}
                className="ol-botao"
              >
                Limpar
              </button>
              <button type="submit" disabled={salvando} className="ol-botao-primario">
                {salvando ? "Registrando..." : "Registrar débito"}
              </button>
            </div>
          </form>
        )}

        {/* ── Lista ── */}
        <section aria-label="Débitos registrados" className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="search"
              aria-label="Buscar débitos"
              placeholder="Buscar por paciente ou descrição"
              value={filtroBusca}
              onChange={(e) => setFiltroBusca(e.target.value)}
              className="ol-campo flex-1"
            />
            <select
              aria-label="Filtrar por situação"
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
              className="ol-campo sm:w-56!"
            >
              <option value="todos">Todas as situações</option>
              {Object.entries(ROTULO_STATUS_DEBITO).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="ol-cartao p-6 space-y-5" aria-busy="true">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 rounded-md bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : debitosFiltrados.length === 0 ? (
            <div className="ol-cartao p-10 text-center text-sm text-tinta-2">
              {debitos.length === 0
                ? "Nenhum débito registrado ainda."
                : "Nenhum débito com esses filtros. Limpe a busca ou troque a situação."}
            </div>
          ) : (
            <ul className="ol-cartao px-5">
              {debitosFiltrados.map((d) => {
                const pendente = debitoPendente(d);
                return (
                  <li
                    key={d.id}
                    className="py-4 flex flex-wrap sm:flex-nowrap items-center gap-x-6 gap-y-3 border-b border-linha last:border-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800 truncate">
                        {d.paciente_nome ?? "—"}
                      </p>
                      <p className="text-sm text-tinta-2 truncate">
                        {d.descricao}
                        {d.procedimento_nome && (
                          <span className="ml-2 text-xs text-tinta-3">
                            · do catálogo
                          </span>
                        )}
                      </p>
                      <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-tinta-3">
                        <SituacaoDebito status={d.status} />
                        <span>Vence {fmtData(d.data_vencimento)}</span>
                        {pendente && d.saldo_devedor !== d.valor_total && (
                          <span className="ol-num">
                            Total {fmt(d.valor_total)}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 ml-auto">
                      {pendente ? (
                        <span className="ol-num text-sm font-semibold text-deve">
                          {fmt(d.saldo_devedor)}
                        </span>
                      ) : (
                        <span className="ol-num text-base text-tinta-2">
                          {fmt(d.valor_total)}
                        </span>
                      )}
                      {/* CT-002: selecionar o débito → criar parcelamento */}
                      {podeFinanceiro && pendente && (
                        <Link
                          href={`/parcelamentos?paciente_id=${d.paciente_id}&debito_id=${d.id}`}
                          className="ol-botao py-1.5! px-3.5! text-xs!"
                        >
                          Parcelar
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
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

// ── Peças visuais ─────────────────────────────────────────────────────────────

const COR_SITUACAO: Record<string, string> = {
  aberto: "bg-alerta",
  parcialmente_pago: "bg-alerta",
  vencido: "bg-deve",
  pago: "bg-pago",
  parcelado: "bg-anil",
};

function SituacaoDebito({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-tinta-2">
      <span
        aria-hidden="true"
        className={`size-1.5 rounded-full ${COR_SITUACAO[status] ?? "bg-tinta-3"}`}
      />
      {rotuloStatusDebito(status)}
    </span>
  );
}

function Avisos({
  sucesso,
  erro,
}: {
  sucesso: string | null;
  erro: string | null;
}) {
  if (!sucesso && !erro) return null;
  return (
    <div
      role={erro ? "alert" : "status"}
      className={`rounded-lg border px-4 py-3 text-sm ${
        erro
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-emerald-200 bg-emerald-50 text-emerald-700"
      }`}
    >
      {erro ?? sucesso}
    </div>
  );
}
