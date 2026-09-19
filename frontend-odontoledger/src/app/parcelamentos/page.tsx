"use client";

import { Suspense, useEffect, useState, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { odontoledgerApi } from "@/lib/api";
import {
  abrirBlob,
  abrirJanelaDeEspera,
  mensagemDeErro,
  nomeDoArquivo,
} from "@/lib/download";
import { debitoPendente } from "@/lib/statusDebito";
import { usePermissoes } from "@/store/auth";

// ── Tipos ─────────────────────────────────────────────────────────────────────

interface Paciente {
  id: number;
  nome: string;
}

interface FormaPagamento {
  id: number;
  nome: string;
}

interface Parcela {
  id: number;
  numero_parcela: number;
  valor: number;
  data_vencimento: string;
  data_pagamento: string | null;
  valor_pago: number | null;
  status: string;
  forma_pagamento_nome: string | null;
}

interface DebitoPendente {
  id: number;
  descricao: string;
  saldo_devedor: number;
  data_vencimento: string;
  status: string;
}

interface Parcelamento {
  id: number;
  paciente_id: number;
  paciente_nome: string;
  debito_id: number | null;
  debito_descricao: string | null;
  valor_total: number;
  valor_entrada: number;
  forma_pagamento_id: number | null;
  forma_pagamento_nome?: string | null;
  quantidade_parcelas: number;
  taxa_juros: number;
  valor_parcela: number;
  valor_total_com_juros: number;
  data_primeiro_vencimento: string;
  observacoes: string;
  status: string;
  created_at: string;
  parcelas_pagas: number;
  parcelas_vencidas: number;
  total_pago: number;
  parcelas?: Parcela[];
}

interface NovoParcelamento {
  paciente_id: string;
  debito_id: string;
  valor_total: string;
  valor_entrada: string;
  forma_pagamento_id: string;
  quantidade_parcelas: string;
  taxa_juros: string;
  data_primeiro_vencimento: string;
  observacoes: string;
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

const statusBadge: Record<string, string> = {
  ativo: "bg-blue-100 text-blue-700",
  quitado: "bg-green-100 text-green-700",
  inadimplente: "bg-red-100 text-red-700",
  cancelado: "bg-slate-100 text-slate-500",
};

const statusParcelaBadge: Record<string, string> = {
  pendente: "bg-yellow-100 text-yellow-700",
  pago: "bg-green-100 text-green-700",
  vencido: "bg-red-100 text-red-700",
  cancelado: "bg-slate-100 text-slate-500",
};

const formVazio = (): NovoParcelamento => ({
  paciente_id: "",
  debito_id: "",
  valor_total: "",
  valor_entrada: "",
  forma_pagamento_id: "",
  quantidade_parcelas: "",
  taxa_juros: "0",
  data_primeiro_vencimento: "",
  observacoes: "",
});

const arredondar = (v: number) => Math.round(v * 100) / 100;

// ── Componente ────────────────────────────────────────────────────────────────

// useSearchParams exige um limite de Suspense no Next 16.
export default function ParcelamentosPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-slate-500">Carregando...</div>
      }
    >
      <ParcelamentosConteudo />
    </Suspense>
  );
}

function ParcelamentosConteudo() {
  const { podeFinanceiro } = usePermissoes();
  const searchParams = useSearchParams();
  const [parcelamentos, setParcelamentos] = useState<Parcelamento[]>([]);
  const [pacientes, setPacientes] = useState<Paciente[]>([]);
  const [formasPagamento, setFormasPagamento] = useState<FormaPagamento[]>([]);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);

  // Formulário
  const [form, setForm] = useState<NovoParcelamento>(formVazio());
  const [buscaPaciente, setBuscaPaciente] = useState("");
  const [showForm, setShowForm] = useState(false);

  // Modal de detalhes
  const [parcelamentoSelecionado, setParcelamentoSelecionado] =
    useState<Parcelamento | null>(null);
  const [loadingDetalhes, setLoadingDetalhes] = useState(false);

  // Modal de pagamento de parcela
  const [parcelaPagamento, setParcelaPagamento] = useState<Parcela | null>(
    null,
  );
  const [valorPago, setValorPago] = useState("");
  const [formaPagamentoId, setFormaPagamentoId] = useState("");

  // Filtros
  const [filtroStatus, setFiltroStatus] = useState<string>("todos");
  const [filtroBusca, setFiltroBusca] = useState("");

  // Débitos pendentes do paciente escolhido — parcelar um débito (CT-002)
  const [debitosPaciente, setDebitosPaciente] = useState<DebitoPendente[]>([]);
  const [gerandoContrato, setGerandoContrato] = useState(false);
  const preenchidoPelaUrl = useRef(false);

  // ── Carregamento ───────────────────────────────────────────────────────────

  const carregarDados = useCallback(async () => {
    setLoading(true);
    try {
      const [resParcelamentos, resPacientes, resFormas] = await Promise.all([
        odontoledgerApi.parcelamentos.listar(),
        odontoledgerApi.pacientes.listar({ limit: 500 }),
        odontoledgerApi.pagamentos.listarFormas(),
      ]);
      setParcelamentos(resParcelamentos.data.parcelamentos ?? []);
      setPacientes(resPacientes.data.pacientes ?? []);
      setFormasPagamento(resFormas.data ?? []);
    } catch {
      setErro("Erro ao carregar dados.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  const carregarDebitosPaciente = useCallback(
    async (pacienteId: number): Promise<DebitoPendente[]> => {
      try {
        const res = await odontoledgerApi.debitos.listarPorPaciente(pacienteId);
        const pendentes: DebitoPendente[] = (res.data.debitos ?? []).filter(
          debitoPendente,
        );
        setDebitosPaciente(pendentes);
        return pendentes;
      } catch {
        setDebitosPaciente([]);
        return [];
      }
    },
    [],
  );

  // Vindo de "Parcelar" em /debitos: abre o formulário com paciente e débito.
  useEffect(() => {
    if (preenchidoPelaUrl.current || pacientes.length === 0) return;
    const pacienteId = searchParams.get("paciente_id");
    if (!pacienteId) return;
    preenchidoPelaUrl.current = true;

    const paciente = pacientes.find((p) => String(p.id) === pacienteId);
    if (!paciente) return;
    const debitoId = searchParams.get("debito_id");

    carregarDebitosPaciente(paciente.id).then((pendentes) => {
      const debito = pendentes.find((d) => String(d.id) === debitoId);
      setShowForm(true);
      setBuscaPaciente(paciente.nome);
      setForm((prev) => ({
        ...prev,
        paciente_id: String(paciente.id),
        debito_id: debito ? String(debito.id) : "",
        valor_total: debito ? String(debito.saldo_devedor) : prev.valor_total,
      }));
    });
  }, [pacientes, searchParams, carregarDebitosPaciente]);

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

  const selecionarPaciente = (p: Paciente) => {
    setForm((prev) => ({ ...prev, paciente_id: String(p.id), debito_id: "" }));
    setBuscaPaciente(p.nome);
    carregarDebitosPaciente(p.id);
  };

  // Parcelar um débito: o valor do acordo é o saldo dele.
  const selecionarDebito = (debitoId: string) => {
    const debito = debitosPaciente.find((d) => String(d.id) === debitoId);
    setForm((prev) => ({
      ...prev,
      debito_id: debitoId,
      valor_total: debito ? String(debito.saldo_devedor) : prev.valor_total,
    }));
  };

  // ── Submissão do formulário ────────────────────────────────────────────────

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.paciente_id) {
      setErro("Selecione um paciente.");
      return;
    }
    const entrada = parseFloat(form.valor_entrada || "0");
    if (entrada > 0 && !form.forma_pagamento_id) {
      setErro("Informe a forma de pagamento da entrada.");
      return;
    }
    if (entrada >= parseFloat(form.valor_total || "0")) {
      setErro("A entrada deve ser menor que o valor total.");
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      await odontoledgerApi.parcelamentos.criar({
        paciente_id: Number(form.paciente_id),
        debito_id: form.debito_id ? Number(form.debito_id) : undefined,
        valor_total: parseFloat(form.valor_total),
        valor_entrada: entrada > 0 ? entrada : undefined,
        forma_pagamento_id: form.forma_pagamento_id
          ? Number(form.forma_pagamento_id)
          : undefined,
        quantidade_parcelas: parseInt(form.quantidade_parcelas),
        taxa_juros: parseFloat(form.taxa_juros || "0"),
        data_primeiro_vencimento: form.data_primeiro_vencimento,
        observacoes: form.observacoes,
      });
      setForm(formVazio());
      setBuscaPaciente("");
      setDebitosPaciente([]);
      setShowForm(false);
      mostrarSucesso("Parcelamento criado com sucesso.");
      await carregarDados();
    } catch (err: any) {
      setErro(err.response?.data?.erro ?? "Erro ao criar parcelamento.");
    } finally {
      setSalvando(false);
    }
  };

  // ── Buscar detalhes do parcelamento ────────────────────────────────────────

  const abrirDetalhes = async (parcelamento: Parcelamento) => {
    setLoadingDetalhes(true);
    try {
      const res = await odontoledgerApi.parcelamentos.buscar(parcelamento.id);
      setParcelamentoSelecionado(res.data.parcelamento);
    } catch {
      setErro("Erro ao carregar detalhes.");
    } finally {
      setLoadingDetalhes(false);
    }
  };

  const fecharDetalhes = () => {
    setParcelamentoSelecionado(null);
  };

  // ── Pagar parcela ──────────────────────────────────────────────────────────

  const abrirPagamentoParcela = (parcela: Parcela) => {
    setParcelaPagamento(parcela);
    setValorPago(String(parcela.valor));
    // Já vem com a forma combinada no acordo; continua editável.
    setFormaPagamentoId(
      parcelamentoSelecionado?.forma_pagamento_id
        ? String(parcelamentoSelecionado.forma_pagamento_id)
        : "",
    );
  };

  const fecharPagamentoParcela = () => {
    setParcelaPagamento(null);
    setValorPago("");
    setFormaPagamentoId("");
  };

  const handlePagarParcela = async () => {
    if (!parcelaPagamento) return;
    if (!valorPago || parseFloat(valorPago) <= 0) {
      setErro("Informe um valor válido.");
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      await odontoledgerApi.parcelamentos.pagarParcela(parcelaPagamento.id, {
        valor_pago: parseFloat(valorPago),
        forma_pagamento_id: formaPagamentoId
          ? parseInt(formaPagamentoId)
          : undefined,
      });
      fecharPagamentoParcela();
      mostrarSucesso("Parcela paga com sucesso.");
      // Recarrega detalhes
      if (parcelamentoSelecionado) {
        await abrirDetalhes(parcelamentoSelecionado);
      }
      await carregarDados();
    } catch (err: any) {
      setErro(err.response?.data?.erro ?? "Erro ao pagar parcela.");
    } finally {
      setSalvando(false);
    }
  };

  // ── Quitar parcelamento ────────────────────────────────────────────────────

  const handleQuitar = async () => {
    if (!parcelamentoSelecionado) return;
    if (
      !confirm("Deseja quitar todas as parcelas pendentes deste parcelamento?")
    ) {
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      await odontoledgerApi.parcelamentos.quitar(parcelamentoSelecionado.id, {
        observacao: "Quitação antecipada",
      });
      fecharDetalhes();
      mostrarSucesso("Parcelamento quitado com sucesso.");
      await carregarDados();
    } catch (err: any) {
      setErro(err.response?.data?.erro ?? "Erro ao quitar parcelamento.");
    } finally {
      setSalvando(false);
    }
  };

  // ── Cancelar parcelamento ──────────────────────────────────────────────────

  const handleCancelar = async () => {
    if (!parcelamentoSelecionado) return;
    const aviso = parcelamentoSelecionado.debito_id
      ? "Deseja cancelar este parcelamento? As parcelas pendentes serão canceladas e o valor não pago volta a ser saldo do débito."
      : "Deseja cancelar este parcelamento? As parcelas pendentes serão canceladas.";
    if (!confirm(aviso)) {
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      await odontoledgerApi.parcelamentos.cancelar(parcelamentoSelecionado.id);
      fecharDetalhes();
      mostrarSucesso("Parcelamento cancelado.");
      await carregarDados();
    } catch (err: any) {
      setErro(err.response?.data?.erro ?? "Erro ao cancelar parcelamento.");
    } finally {
      setSalvando(false);
    }
  };

  // ── Gerar contrato (objetivo 1.2.2 do TCC) ─────────────────────────────────

  const handleGerarContrato = async () => {
    if (!parcelamentoSelecionado) return;
    const id = parcelamentoSelecionado.id;
    // Aberta no clique; depois do await o navegador bloquearia o pop-up.
    const janela = abrirJanelaDeEspera("Gerando contrato...");
    setGerandoContrato(true);
    setErro(null);
    try {
      const res = await odontoledgerApi.parcelamentos.contrato(id);
      abrirBlob(
        res.data,
        nomeDoArquivo(
          res.headers["content-disposition"],
          `contrato_parcelamento_${id}.pdf`,
        ),
        janela,
      );
    } catch (err) {
      janela?.close();
      setErro(await mensagemDeErro(err, "Erro ao gerar o contrato."));
    } finally {
      setGerandoContrato(false);
    }
  };

  // ── Parcelamentos filtrados ────────────────────────────────────────────────

  const parcelamentosFiltrados = parcelamentos.filter((p) => {
    const matchStatus = filtroStatus === "todos" || p.status === filtroStatus;
    const term = filtroBusca.toLowerCase();
    const matchBusca =
      !term ||
      p.paciente_nome?.toLowerCase().includes(term) ||
      p.debito_descricao?.toLowerCase().includes(term);
    return matchStatus && matchBusca;
  });

  const totalEmAberto = parcelamentos
    .filter((p) => p.status === "ativo" || p.status === "inadimplente")
    .reduce((acc, p) => acc + (p.valor_total_com_juros - p.total_pago), 0);

  // ── Cálculo de preview ─────────────────────────────────────────────────────

  // Espelha `calcular_parcelas` do backend: juros sobre o saldo financiado.
  const calcularPreview = () => {
    const valor = parseFloat(form.valor_total) || 0;
    const entrada = parseFloat(form.valor_entrada) || 0;
    const parcelas = parseInt(form.quantidade_parcelas) || 1;
    const juros = parseFloat(form.taxa_juros) || 0;
    const financiado = arredondar(valor - entrada);
    const valorJuros = arredondar(financiado * (juros / 100));
    const total = arredondar(financiado + valorJuros);
    const valorParcela = arredondar(total / parcelas);
    return {
      valor,
      entrada,
      financiado,
      parcelas,
      juros,
      valorJuros,
      total,
      valorParcela,
    };
  };

  const preview = calcularPreview();

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Hero */}
      <div className="bg-linear-to-br from-emerald-800 via-emerald-600 to-emerald-500 px-6 pt-8 pb-20">
        <div className="max-w-5xl mx-auto">
          <h1 className="text-3xl font-bold text-white tracking-tight">
            Parcelamentos
          </h1>
          <p className="text-emerald-200 text-sm mt-1">
            Gerencie acordos de parcelamento &quot;boca a boca&quot; com
            pacientes.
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

        {/* Cards de resumo */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl shadow-md border border-slate-100 p-5">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Total em Aberto
            </p>
            <p className="text-2xl font-bold text-slate-800 mt-1">
              {fmt(totalEmAberto)}
            </p>
          </div>
          <div className="bg-white rounded-2xl shadow-md border border-slate-100 p-5">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Parcelamentos Ativos
            </p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">
              {parcelamentos.filter((p) => p.status === "ativo").length}
            </p>
          </div>
          <div className="bg-white rounded-2xl shadow-md border border-slate-100 p-5">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Inadimplentes
            </p>
            <p className="text-2xl font-bold text-red-600 mt-1">
              {parcelamentos.filter((p) => p.status === "inadimplente").length}
            </p>
          </div>
        </div>

        {/* Botão novo parcelamento */}
        <div className="flex justify-end">
          {podeFinanceiro && (
            <button
              onClick={() => setShowForm(!showForm)}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-medium transition-colors"
            >
              {showForm ? "Cancelar" : "+ Novo Parcelamento"}
            </button>
          )}
        </div>

        {/* ── Formulário Novo Parcelamento ── */}
        {showForm && (
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl shadow-md border border-slate-100 overflow-hidden"
          >
            <div className="bg-linear-to-r from-emerald-600 to-emerald-500 px-6 py-4">
              <h2 className="text-white font-semibold text-base">
                Novo Parcelamento
              </h2>
              <p className="text-emerald-200 text-xs mt-0.5">
                Preencha os dados para criar um acordo de parcelamento.
              </p>
            </div>

            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Paciente */}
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
                    setForm((prev) => ({
                      ...prev,
                      paciente_id: "",
                      debito_id: "",
                    }));
                    setDebitosPaciente([]);
                  }}
                  required={!form.paciente_id}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50"
                />
                {pacientesFiltrados.length > 0 && !form.paciente_id && (
                  <ul className="absolute z-10 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                    {pacientesFiltrados.slice(0, 8).map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => selecionarPaciente(p)}
                          className="w-full text-left px-4 py-2.5 text-sm hover:bg-emerald-50 hover:text-emerald-700 transition-colors first:rounded-t-xl last:rounded-b-xl"
                        >
                          {p.nome}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {form.paciente_id && (
                  <p className="text-xs text-emerald-600 mt-1 font-medium">
                    ✓ Paciente selecionado
                  </p>
                )}
              </div>

              {/* Débito a parcelar (CT-002) */}
              {form.paciente_id && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="debito-a-parcelar"
                    className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide"
                  >
                    Débito a parcelar
                  </label>
                  {debitosPaciente.length > 0 ? (
                    <select
                      id="debito-a-parcelar"
                      value={form.debito_id}
                      onChange={(e) => selecionarDebito(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50"
                    >
                      <option value="">
                        Nenhum — acordo avulso (informar o valor)
                      </option>
                      {debitosPaciente.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.descricao} — saldo {fmt(d.saldo_devedor)} (vence{" "}
                          {fmtData(d.data_vencimento)})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-sm text-slate-500">
                      Este paciente não tem débito pendente — o acordo será
                      avulso.
                    </p>
                  )}
                  {form.debito_id && (
                    <p className="text-xs text-slate-500 mt-1">
                      O saldo do débito passa para as parcelas e o débito fica
                      como &quot;parcelado&quot;.
                    </p>
                  )}
                </div>
              )}

              {/* Valor Total */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  Valor Total (R$) <span className="text-red-500">*</span>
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
                    readOnly={Boolean(form.debito_id)}
                    title={
                      form.debito_id
                        ? "Valor definido pelo saldo do débito"
                        : undefined
                    }
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50 read-only:bg-slate-100 read-only:text-slate-600"
                  />
                </div>
              </div>

              {/* Entrada */}
              <div>
                <label
                  htmlFor="valor-entrada"
                  className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide"
                >
                  Entrada (R$)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 font-medium">
                    R$
                  </span>
                  <input
                    id="valor-entrada"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0,00"
                    value={form.valor_entrada}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        valor_entrada: e.target.value,
                      }))
                    }
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50"
                  />
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Paga no ato; entra na receita do dia.
                </p>
              </div>

              {/* Quantidade de Parcelas */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  Nº de Parcelas <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  max="48"
                  placeholder="Ex: 12"
                  value={form.quantidade_parcelas}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      quantidade_parcelas: e.target.value,
                    }))
                  }
                  required
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50"
                />
              </div>

              {/* Taxa de Juros */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  Juros (%)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0"
                    value={form.taxa_juros}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        taxa_juros: e.target.value,
                      }))
                    }
                    className="w-full pr-8 rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50"
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                    %
                  </span>
                </div>
              </div>

              {/* Forma de pagamento combinada */}
              <div>
                <label
                  htmlFor="forma-pagamento-acordo"
                  className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide"
                >
                  Forma de Pagamento
                  {parseFloat(form.valor_entrada || "0") > 0 && (
                    <span className="text-red-500"> *</span>
                  )}
                </label>
                <select
                  id="forma-pagamento-acordo"
                  value={form.forma_pagamento_id}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      forma_pagamento_id: e.target.value,
                    }))
                  }
                  // Sem `required`: a validação nativa do navegador barrava o
                  // envio antes de handleSubmit mostrar a mensagem da página.
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50"
                >
                  <option value="">A combinar</option>
                  {formasPagamento.map((fp) => (
                    <option key={fp.id} value={fp.id}>
                      {fp.nome}
                    </option>
                  ))}
                </select>
              </div>

              {/* Data Primeiro Vencimento */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  1º Vencimento <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={form.data_primeiro_vencimento}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      data_primeiro_vencimento: e.target.value,
                    }))
                  }
                  required
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50"
                />
              </div>

              {/* Observações */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  Observações
                </label>
                <textarea
                  placeholder="Informações adicionais sobre o acordo..."
                  value={form.observacoes}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      observacoes: e.target.value,
                    }))
                  }
                  rows={2}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50 resize-none"
                />
              </div>

              {/* Preview do parcelamento */}
              {form.valor_total && form.quantidade_parcelas && (
                <div className="sm:col-span-2 bg-emerald-50 rounded-xl p-4 border border-emerald-200">
                  <h4 className="text-xs font-semibold text-emerald-700 uppercase tracking-wide mb-2">
                    Resumo do Parcelamento
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                    <div>
                      <p className="text-slate-500 text-xs">Valor Original</p>
                      <p className="font-semibold text-slate-800">
                        {fmt(preview.valor)}
                      </p>
                    </div>
                    {preview.entrada > 0 && (
                      <>
                        <div>
                          <p className="text-slate-500 text-xs">Entrada</p>
                          <p className="font-semibold text-slate-800">
                            {fmt(preview.entrada)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500 text-xs">Financiado</p>
                          <p className="font-semibold text-slate-800">
                            {fmt(preview.financiado)}
                          </p>
                        </div>
                      </>
                    )}
                    <div>
                      <p className="text-slate-500 text-xs">
                        Juros ({preview.juros}%)
                      </p>
                      <p className="font-semibold text-slate-800">
                        {fmt(preview.valorJuros)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 text-xs">Total</p>
                      <p className="font-semibold text-emerald-700">
                        {fmt(preview.total)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 text-xs">Valor Parcela</p>
                      <p className="font-semibold text-emerald-700">
                        {preview.parcelas}x de {fmt(preview.valorParcela)}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setForm(formVazio());
                  setBuscaPaciente("");
                  setDebitosPaciente([]);
                }}
                className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
              >
                {salvando ? "Salvando..." : "Criar Parcelamento"}
              </button>
            </div>
          </form>
        )}

        {/* ── Filtros e Lista ── */}
        <div className="bg-white rounded-2xl shadow-md border border-slate-100 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              type="text"
              placeholder="Buscar por paciente..."
              value={filtroBusca}
              onChange={(e) => setFiltroBusca(e.target.value)}
              className="flex-1 rounded-xl border border-slate-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50"
            />
            <select
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50"
            >
              <option value="todos">Todos os status</option>
              <option value="ativo">Ativos</option>
              <option value="quitado">Quitados</option>
              <option value="inadimplente">Inadimplentes</option>
              <option value="cancelado">Cancelados</option>
            </select>
          </div>

          {loading ? (
            <div className="p-8 text-center text-slate-500">Carregando...</div>
          ) : parcelamentosFiltrados.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              Nenhum parcelamento encontrado.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wide">
                  <tr>
                    <th className="px-6 py-3 text-left">Paciente</th>
                    <th className="px-6 py-3 text-left">Valor Total</th>
                    <th className="px-6 py-3 text-left">Parcelas</th>
                    <th className="px-6 py-3 text-left">Progresso</th>
                    <th className="px-6 py-3 text-left">Status</th>
                    <th className="px-6 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parcelamentosFiltrados.map((p) => (
                    <tr
                      key={p.id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="px-6 py-4">
                        <p className="font-medium text-slate-800">
                          {p.paciente_nome}
                        </p>
                        {p.debito_descricao && (
                          <p className="text-xs text-slate-500">
                            {p.debito_descricao}
                          </p>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-semibold text-slate-800">
                          {fmt(p.valor_total_com_juros)}
                        </p>
                        {p.taxa_juros > 0 && (
                          <p className="text-xs text-slate-500">
                            +{p.taxa_juros}% juros
                          </p>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-medium text-slate-800">
                          {p.quantidade_parcelas}x de {fmt(p.valor_parcela)}
                        </p>
                        <p className="text-xs text-slate-500">
                          1º venc: {fmtData(p.data_primeiro_vencimento)}
                        </p>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full transition-all"
                              style={{
                                width: `${(p.parcelas_pagas / p.quantidade_parcelas) * 100}%`,
                              }}
                            />
                          </div>
                          <span className="text-xs text-slate-600 whitespace-nowrap">
                            {p.parcelas_pagas}/{p.quantidade_parcelas}
                          </span>
                        </div>
                        {p.parcelas_vencidas > 0 && (
                          <p className="text-xs text-red-600 mt-0.5">
                            {p.parcelas_vencidas} vencida(s)
                          </p>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-medium ${statusBadge[p.status] || "bg-slate-100 text-slate-600"}`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={() => abrirDetalhes(p)}
                          className="text-emerald-600 hover:text-emerald-800 text-sm font-medium transition-colors"
                        >
                          Ver detalhes
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ── Modal de Detalhes ── */}
      {parcelamentoSelecionado && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-3xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            {/* Header */}
            <div className="bg-linear-to-r from-emerald-600 to-emerald-500 px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-white font-semibold text-lg">
                  Parcelamento #{parcelamentoSelecionado.id}
                </h3>
                <p className="text-emerald-200 text-sm">
                  {parcelamentoSelecionado.paciente_nome}
                </p>
              </div>
              <button
                onClick={fecharDetalhes}
                className="text-white/80 hover:text-white transition-colors"
              >
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {loadingDetalhes ? (
                <div className="text-center text-slate-500 py-8">
                  Carregando...
                </div>
              ) : (
                <>
                  {/* Info geral */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="bg-slate-50 rounded-xl p-3">
                      <p className="text-xs text-slate-500">Valor Original</p>
                      <p className="font-semibold text-slate-800">
                        {fmt(parcelamentoSelecionado.valor_total)}
                      </p>
                    </div>
                    <div className="bg-slate-50 rounded-xl p-3">
                      <p className="text-xs text-slate-500">
                        Total c/ Juros ({parcelamentoSelecionado.taxa_juros}%)
                      </p>
                      <p className="font-semibold text-emerald-700">
                        {fmt(parcelamentoSelecionado.valor_total_com_juros)}
                      </p>
                    </div>
                    <div className="bg-slate-50 rounded-xl p-3">
                      <p className="text-xs text-slate-500">Já Pago</p>
                      <p className="font-semibold text-green-600">
                        {fmt(parcelamentoSelecionado.total_pago)}
                      </p>
                    </div>
                    <div className="bg-slate-50 rounded-xl p-3">
                      <p className="text-xs text-slate-500">Status</p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusBadge[parcelamentoSelecionado.status]}`}
                      >
                        {parcelamentoSelecionado.status}
                      </span>
                    </div>
                  </div>

                  {(parcelamentoSelecionado.valor_entrada > 0 ||
                    parcelamentoSelecionado.forma_pagamento_nome ||
                    parcelamentoSelecionado.debito_descricao) && (
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
                      {parcelamentoSelecionado.debito_descricao && (
                        <span>
                          Débito:{" "}
                          <span className="font-medium text-slate-800">
                            {parcelamentoSelecionado.debito_descricao}
                          </span>
                        </span>
                      )}
                      {parcelamentoSelecionado.valor_entrada > 0 && (
                        <span>
                          Entrada:{" "}
                          <span className="font-medium text-slate-800">
                            {fmt(parcelamentoSelecionado.valor_entrada)}
                          </span>
                        </span>
                      )}
                      <span>
                        Forma de pagamento:{" "}
                        <span className="font-medium text-slate-800">
                          {parcelamentoSelecionado.forma_pagamento_nome ??
                            "a combinar"}
                        </span>
                      </span>
                    </div>
                  )}

                  {parcelamentoSelecionado.observacoes && (
                    <div className="bg-amber-50 rounded-xl p-4 border border-amber-200">
                      <p className="text-xs font-semibold text-amber-700 uppercase tracking-wide mb-1">
                        Observações
                      </p>
                      <p className="text-sm text-amber-800">
                        {parcelamentoSelecionado.observacoes}
                      </p>
                    </div>
                  )}

                  {/* Lista de parcelas */}
                  <div>
                    <h4 className="text-sm font-semibold text-slate-700 mb-3">
                      Parcelas
                    </h4>
                    <div className="space-y-2">
                      {parcelamentoSelecionado.parcelas?.map((parcela) => (
                        <div
                          key={parcela.id}
                          className={`flex items-center justify-between p-3 rounded-xl border ${
                            parcela.status === "pago"
                              ? "bg-green-50 border-green-200"
                              : parcela.status === "vencido"
                                ? "bg-red-50 border-red-200"
                                : "bg-slate-50 border-slate-200"
                          }`}
                        >
                          <div className="flex items-center gap-4">
                            <span className="w-8 h-8 flex items-center justify-center bg-white rounded-full text-sm font-semibold text-slate-600 border">
                              {parcela.numero_parcela}
                            </span>
                            <div>
                              <p className="font-medium text-slate-800">
                                {fmt(parcela.valor)}
                              </p>
                              <p className="text-xs text-slate-500">
                                Vencimento: {fmtData(parcela.data_vencimento)}
                              </p>
                              {parcela.data_pagamento && (
                                <p className="text-xs text-green-600">
                                  Pago em: {fmtData(parcela.data_pagamento)} -{" "}
                                  {fmt(parcela.valor_pago || 0)}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span
                              className={`px-2.5 py-1 rounded-full text-xs font-medium ${statusParcelaBadge[parcela.status]}`}
                            >
                              {parcela.status}
                            </span>
                            {podeFinanceiro &&
                              (parcela.status === "pendente" ||
                                parcela.status === "vencido") && (
                                <button
                                  onClick={() => abrirPagamentoParcela(parcela)}
                                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium transition-colors"
                                >
                                  Pagar
                                </button>
                              )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Footer com ações */}
            {podeFinanceiro && parcelamentoSelecionado.status !== "cancelado" ? (
              <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <button
                  onClick={handleGerarContrato}
                  disabled={gerandoContrato}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-sm font-medium transition-colors disabled:opacity-50"
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                  {gerandoContrato ? "Gerando..." : "Gerar contrato"}
                </button>

                {(parcelamentoSelecionado.status === "ativo" ||
                  parcelamentoSelecionado.status === "inadimplente") && (
                  <div className="flex gap-3">
                    <button
                      onClick={handleCancelar}
                      disabled={salvando}
                      className="px-4 py-2 text-red-600 hover:text-red-800 text-sm font-medium transition-colors disabled:opacity-50"
                    >
                      Cancelar Parcelamento
                    </button>
                    <button
                      onClick={handleQuitar}
                      disabled={salvando}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
                    >
                      Quitar Tudo
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* ── Modal de Pagamento de Parcela ── */}
      {parcelaPagamento && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-60 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="bg-linear-to-r from-emerald-600 to-emerald-500 px-6 py-4">
              <h3 className="text-white font-semibold">
                Pagar Parcela {parcelaPagamento.numero_parcela}
              </h3>
              <p className="text-emerald-200 text-sm">
                Valor: {fmt(parcelaPagamento.valor)}
              </p>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  Valor Pago (R$)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                    R$
                  </span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={valorPago}
                    onChange={(e) => setValorPago(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
                  Forma de Pagamento
                </label>
                <select
                  value={formaPagamentoId}
                  onChange={(e) => setFormaPagamentoId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50"
                >
                  <option value="">Selecione...</option>
                  {formasPagamento.map((fp) => (
                    <option key={fp.id} value={fp.id}>
                      {fp.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
              <button
                onClick={fecharPagamentoParcela}
                className="px-4 py-2 text-slate-600 hover:text-slate-800 text-sm transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handlePagarParcela}
                disabled={salvando}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
              >
                {salvando ? "Processando..." : "Confirmar Pagamento"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
