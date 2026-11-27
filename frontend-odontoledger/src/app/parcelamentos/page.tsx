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

// Situação = ponto colorido + rótulo (a cor nunca vai sozinha).
const ROTULO_PARCELAMENTO: Record<string, string> = {
  ativo: "Ativo",
  quitado: "Quitado",
  inadimplente: "Inadimplente",
  cancelado: "Cancelado",
};

const COR_PARCELAMENTO: Record<string, string> = {
  ativo: "bg-anil",
  quitado: "bg-pago",
  inadimplente: "bg-deve",
  cancelado: "bg-tinta-3",
};

const ROTULO_PARCELA: Record<string, string> = {
  pendente: "Pendente",
  pago: "Paga",
  vencido: "Vencida",
  cancelado: "Cancelada",
};

const COR_PARCELA: Record<string, string> = {
  pendente: "bg-alerta",
  pago: "bg-pago",
  vencido: "bg-deve",
  cancelado: "bg-tinta-3",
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
        <div className="ol-pagina p-8 text-center text-sm text-tinta-3">
          Carregando...
        </div>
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
  // Modal de quitação — usa o mesmo formaPagamentoId (os dois nunca abrem juntos)
  const [quitando, setQuitando] = useState(false);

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
    // O recebimento vai para `pagamentos` (receita), que exige a forma.
    if (!formaPagamentoId) {
      setErro("Selecione a forma de pagamento.");
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      await odontoledgerApi.parcelamentos.pagarParcela(parcelaPagamento.id, {
        valor_pago: parseFloat(valorPago),
        forma_pagamento_id: parseInt(formaPagamentoId),
      });
      fecharPagamentoParcela();
      mostrarSucesso("Recebimento registrado.");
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

  const saldoRestante = arredondar(
    (parcelamentoSelecionado?.parcelas ?? [])
      .filter((p) => p.status === "pendente" || p.status === "vencido")
      .reduce((soma, p) => soma + Number(p.valor), 0),
  );

  const abrirQuitacao = () => {
    setFormaPagamentoId(
      parcelamentoSelecionado?.forma_pagamento_id
        ? String(parcelamentoSelecionado.forma_pagamento_id)
        : "",
    );
    setQuitando(true);
  };

  const fecharQuitacao = () => {
    setQuitando(false);
    setFormaPagamentoId("");
  };

  const handleQuitar = async () => {
    if (!parcelamentoSelecionado) return;
    if (!formaPagamentoId) {
      setErro("Selecione a forma de pagamento.");
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      await odontoledgerApi.parcelamentos.quitar(parcelamentoSelecionado.id, {
        observacao: "Quitação antecipada",
        forma_pagamento_id: parseInt(formaPagamentoId),
      });
      fecharQuitacao();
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

  const fecharFormulario = () => {
    setShowForm(false);
    setForm(formVazio());
    setBuscaPaciente("");
    setDebitosPaciente([]);
  };

  const ativos = parcelamentos.filter((p) => p.status === "ativo").length;
  const inadimplentes = parcelamentos.filter(
    (p) => p.status === "inadimplente",
  ).length;

  return (
    <div className="ol-pagina md:pl-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">
              Parcelamentos
            </h1>
            <p className="mt-1 text-sm text-tinta-2">
              Acordos de pagamento combinados com os pacientes.
            </p>
          </div>
          {podeFinanceiro && (
            <button
              onClick={() => (showForm ? fecharFormulario() : setShowForm(true))}
              aria-expanded={showForm}
              className={showForm ? "ol-botao" : "ol-botao-primario"}
            >
              {showForm ? "Fechar formulário" : "Novo parcelamento"}
            </button>
          )}
        </header>

        <Avisos sucesso={sucesso} erro={erro} />

        {/* Resumo */}
        <section
          aria-label="Resumo dos parcelamentos"
          className="ol-cartao grid grid-cols-1 sm:grid-cols-3"
        >
          <div className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-tinta-3">
              Falta receber
            </p>
            <p className="mt-3 ol-num text-2xl font-bold py-0.5 text-deve">
              {loading ? "—" : fmt(totalEmAberto)}
            </p>
          </div>
          <div className="p-5 border-t sm:border-t-0 sm:border-l border-linha">
            <p className="text-xs font-semibold uppercase tracking-wide text-tinta-3">
              Ativos
            </p>
            <p className="mt-3 ol-num text-2xl font-bold py-0.5">
              {loading ? "—" : ativos}
            </p>
          </div>
          <div className="p-5 border-t sm:border-t-0 sm:border-l border-linha">
            <p className="text-xs font-semibold uppercase tracking-wide text-tinta-3">
              Inadimplentes
            </p>
            <p
              className={`mt-3 ol-num text-2xl font-bold py-0.5 ${
                inadimplentes > 0 ? "text-deve" : ""
              }`}
            >
              {loading ? "—" : inadimplentes}
            </p>
          </div>
        </section>

        {/* ── Formulário ── */}
        {showForm && (
          <form onSubmit={handleSubmit} className="ol-cartao p-5 sm:p-6">
            <h2 className="text-base font-semibold text-slate-800">Novo parcelamento</h2>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
              {/* Paciente */}
              <div className="sm:col-span-2 relative">
                <label htmlFor="parc-paciente" className="ol-rotulo">
                  Paciente
                </label>
                <input
                  id="parc-paciente"
                  type="text"
                  placeholder="Digite o nome do paciente"
                  autoComplete="off"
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

              {/* Débito a parcelar (CT-002) */}
              {form.paciente_id && (
                <div className="sm:col-span-2">
                  <label htmlFor="debito-a-parcelar" className="ol-rotulo">
                    Débito a parcelar
                  </label>
                  {debitosPaciente.length > 0 ? (
                    <select
                      id="debito-a-parcelar"
                      value={form.debito_id}
                      onChange={(e) => selecionarDebito(e.target.value)}
                      className="ol-campo"
                    >
                      <option value="">
                        Nenhum, acordo avulso (informar o valor)
                      </option>
                      {debitosPaciente.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.descricao} · saldo {fmt(d.saldo_devedor)} · vence{" "}
                          {fmtData(d.data_vencimento)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-sm text-tinta-2">
                      Este paciente não tem débito pendente. O acordo será
                      avulso.
                    </p>
                  )}
                  {form.debito_id && (
                    <p className="mt-2 text-xs text-tinta-3">
                      O saldo do débito passa para as parcelas e o débito fica
                      como parcelado.
                    </p>
                  )}
                </div>
              )}

              {/* Valor total */}
              <div>
                <label htmlFor="parc-valor" className="ol-rotulo">
                  Valor total
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-tinta-3">
                    R$
                  </span>
                  <input
                    id="parc-valor"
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
                    className={`ol-campo ol-num pl-9! ${
                      form.debito_id ? "text-tinta-2!" : ""
                    }`}
                  />
                </div>
              </div>

              {/* Entrada */}
              <div>
                <label htmlFor="valor-entrada" className="ol-rotulo">
                  Entrada{" "}
                  <span className="font-normal text-tinta-3">(opcional)</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-tinta-3">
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
                    className="ol-campo ol-num pl-9!"
                  />
                </div>
                <p className="mt-2 text-xs text-tinta-3">
                  Paga no ato, entra na receita do dia.
                </p>
              </div>

              {/* Quantidade de parcelas */}
              <div>
                <label htmlFor="parc-quantidade" className="ol-rotulo">
                  Número de parcelas
                </label>
                <input
                  id="parc-quantidade"
                  type="number"
                  min="1"
                  max="48"
                  placeholder="Ex.: 12"
                  value={form.quantidade_parcelas}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      quantidade_parcelas: e.target.value,
                    }))
                  }
                  required
                  className="ol-campo ol-num"
                />
              </div>

              {/* Juros */}
              <div>
                <label htmlFor="parc-juros" className="ol-rotulo">
                  Juros sobre o valor financiado
                </label>
                <div className="relative">
                  <input
                    id="parc-juros"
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
                    className="ol-campo ol-num pr-10!"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-tinta-3">
                    %
                  </span>
                </div>
              </div>

              {/* Forma de pagamento combinada */}
              <div>
                <label htmlFor="forma-pagamento-acordo" className="ol-rotulo">
                  Forma de pagamento
                  {parseFloat(form.valor_entrada || "0") > 0 && (
                    <span className="font-normal text-tinta-3">
                      {" "}
                      (obrigatória com entrada)
                    </span>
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
                  className="ol-campo"
                >
                  <option value="">A combinar</option>
                  {formasPagamento.map((fp) => (
                    <option key={fp.id} value={fp.id}>
                      {fp.nome}
                    </option>
                  ))}
                </select>
              </div>

              {/* Primeiro vencimento */}
              <div>
                <label htmlFor="parc-vencimento" className="ol-rotulo">
                  Primeiro vencimento
                </label>
                <input
                  id="parc-vencimento"
                  type="date"
                  value={form.data_primeiro_vencimento}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      data_primeiro_vencimento: e.target.value,
                    }))
                  }
                  required
                  className="ol-campo"
                />
              </div>

              {/* Observações */}
              <div className="sm:col-span-2">
                <label htmlFor="parc-observacoes" className="ol-rotulo">
                  Observações{" "}
                  <span className="font-normal text-tinta-3">(opcional)</span>
                </label>
                <textarea
                  id="parc-observacoes"
                  placeholder="O que foi combinado com o paciente"
                  value={form.observacoes}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      observacoes: e.target.value,
                    }))
                  }
                  rows={2}
                  className="ol-campo resize-none"
                />
              </div>

              {/* Prévia do acordo */}
              {form.valor_total && form.quantidade_parcelas && (
                <div className="sm:col-span-2 ol-poco rounded-lg p-4 sm:p-5">
                  <p className="text-sm text-tinta-2">Como fica o acordo</p>
                  <p className="mt-2 ol-num text-xl font-semibold">
                    {preview.parcelas} × {fmt(preview.valorParcela)}
                  </p>
                  <div className="mt-4">
                    <TrilhoParcelas total={preview.parcelas} pagas={0} vencidas={0} />
                  </div>
                  <dl className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                    <Dado rotulo="Valor original" valor={fmt(preview.valor)} />
                    {preview.entrada > 0 && (
                      <>
                        <Dado rotulo="Entrada" valor={fmt(preview.entrada)} />
                        <Dado rotulo="Financiado" valor={fmt(preview.financiado)} />
                      </>
                    )}
                    <Dado
                      rotulo={`Juros (${preview.juros}%)`}
                      valor={fmt(preview.valorJuros)}
                    />
                    <Dado rotulo="Total parcelado" valor={fmt(preview.total)} />
                  </dl>
                </div>
              )}
            </div>

            <div className="mt-8 flex flex-wrap justify-end gap-4">
              <button type="button" onClick={fecharFormulario} className="ol-botao">
                Cancelar
              </button>
              <button type="submit" disabled={salvando} className="ol-botao-primario">
                {salvando ? "Criando..." : "Criar parcelamento"}
              </button>
            </div>
          </form>
        )}

        {/* ── Lista ── */}
        <section aria-label="Parcelamentos" className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-4">
            <input
              type="search"
              aria-label="Buscar parcelamentos"
              placeholder="Buscar por paciente ou débito"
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
              <option value="ativo">Ativos</option>
              <option value="quitado">Quitados</option>
              <option value="inadimplente">Inadimplentes</option>
              <option value="cancelado">Cancelados</option>
            </select>
          </div>

          {loading ? (
            <div className="ol-cartao p-6 space-y-5" aria-busy="true">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-12 rounded-md bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : parcelamentosFiltrados.length === 0 ? (
            <div className="ol-cartao p-10 text-center text-sm text-tinta-2">
              {parcelamentos.length === 0
                ? "Nenhum parcelamento criado ainda."
                : "Nenhum parcelamento com esses filtros. Limpe a busca ou troque a situação."}
            </div>
          ) : (
            <ul className="ol-cartao px-5">
              {parcelamentosFiltrados.map((p) => (
                <li
                  key={p.id}
                  className="py-5 grid gap-x-8 gap-y-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] md:items-center border-b border-linha last:border-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
                      {p.paciente_nome}
                    </p>
                    <p className="text-xs text-tinta-3 truncate mt-0.5">
                      {p.debito_descricao ?? "Acordo avulso"}
                    </p>
                    <p className="mt-1.5 text-xs">
                      <Situacao
                        rotulo={ROTULO_PARCELAMENTO[p.status] ?? p.status}
                        cor={COR_PARCELAMENTO[p.status]}
                      />
                    </p>
                  </div>

                  <div>
                    <p className="ol-num text-sm">
                      {p.quantidade_parcelas} × {fmt(p.valor_parcela)}
                    </p>
                    <p className="ol-num text-xs text-tinta-3 mt-0.5">
                      {fmt(p.valor_total_com_juros)}
                      {p.taxa_juros > 0 && ` com ${p.taxa_juros}% de juros`}
                    </p>
                  </div>

                  <div>
                    <TrilhoParcelas
                      total={p.quantidade_parcelas}
                      pagas={p.parcelas_pagas}
                      vencidas={p.parcelas_vencidas}
                    />
                    <p className="mt-2 text-xs text-tinta-3">
                      {p.parcelas_pagas} de {p.quantidade_parcelas} pagas
                      {p.parcelas_vencidas > 0 && (
                        <span className="text-deve">
                          {" "}
                          · {p.parcelas_vencidas}{" "}
                          {p.parcelas_vencidas === 1 ? "vencida" : "vencidas"}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="md:text-right">
                    <button
                      onClick={() => abrirDetalhes(p)}
                      className="ol-botao py-1.5! px-3.5! text-xs!"
                    >
                      Ver parcelas
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* ── Modal de detalhes ── */}
      {parcelamentoSelecionado && (
        <Modal
          titulo={`Parcelamento de ${parcelamentoSelecionado.paciente_nome}`}
          subtitulo={`Acordo nº ${parcelamentoSelecionado.id}`}
          onFechar={fecharDetalhes}
          escapeAtivo={!parcelaPagamento && !quitando}
          largura="max-w-3xl"
          rodape={
            podeFinanceiro && parcelamentoSelecionado.status !== "cancelado" ? (
              <>
                <button
                  onClick={handleGerarContrato}
                  disabled={gerandoContrato}
                  className="ol-botao"
                >
                  {gerandoContrato ? "Gerando contrato..." : "Gerar contrato"}
                </button>
                {(parcelamentoSelecionado.status === "ativo" ||
                  parcelamentoSelecionado.status === "inadimplente") && (
                  <div className="flex flex-wrap items-center gap-5 ml-auto">
                    <button
                      onClick={handleCancelar}
                      disabled={salvando}
                      className="text-sm text-deve hover:underline underline-offset-4 rounded focus-visible:outline-2 focus-visible:outline-anil disabled:opacity-50"
                    >
                      Cancelar parcelamento
                    </button>
                    <button
                      onClick={abrirQuitacao}
                      disabled={salvando}
                      className="ol-botao-primario"
                    >
                      Quitar tudo
                    </button>
                  </div>
                )}
              </>
            ) : null
          }
        >
          {loadingDetalhes ? (
            <p className="text-center text-sm text-tinta-3 py-8">
              Carregando parcelas...
            </p>
          ) : (
            <div className="space-y-7">
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-5 text-sm">
                <Dado
                  rotulo="Valor original"
                  valor={fmt(parcelamentoSelecionado.valor_total)}
                />
                <Dado
                  rotulo={`Financiado com juros (${parcelamentoSelecionado.taxa_juros}%)`}
                  valor={fmt(parcelamentoSelecionado.valor_total_com_juros)}
                />
                <Dado
                  rotulo="Já pago"
                  valor={fmt(parcelamentoSelecionado.total_pago)}
                />
                <div>
                  <dt className="text-xs text-tinta-3">Situação</dt>
                  <dd className="mt-1">
                    <Situacao
                      rotulo={
                        ROTULO_PARCELAMENTO[parcelamentoSelecionado.status] ??
                        parcelamentoSelecionado.status
                      }
                      cor={COR_PARCELAMENTO[parcelamentoSelecionado.status]}
                    />
                  </dd>
                </div>
              </dl>

              <p className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-tinta-2">
                {parcelamentoSelecionado.debito_descricao && (
                  <span>
                    Débito{" "}
                    <span className="text-tinta">
                      {parcelamentoSelecionado.debito_descricao}
                    </span>
                  </span>
                )}
                {parcelamentoSelecionado.valor_entrada > 0 && (
                  <span>
                    Entrada{" "}
                    <span className="ol-num text-tinta">
                      {fmt(parcelamentoSelecionado.valor_entrada)}
                    </span>
                  </span>
                )}
                <span>
                  Forma de pagamento{" "}
                  <span className="text-tinta">
                    {parcelamentoSelecionado.forma_pagamento_nome ?? "a combinar"}
                  </span>
                </span>
              </p>

              {parcelamentoSelecionado.observacoes && (
                <div>
                  <p className="text-xs text-tinta-3">Observações</p>
                  <p className="mt-1 text-sm text-tinta-2 leading-relaxed">
                    {parcelamentoSelecionado.observacoes}
                  </p>
                </div>
              )}

              <ol className="rounded-lg border border-linha px-4 sm:px-5">
                {parcelamentoSelecionado.parcelas?.map((parcela) => {
                  const aberta =
                    parcela.status === "pendente" ||
                    parcela.status === "vencido";
                  return (
                    <li
                      key={parcela.id}
                      className="py-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-linha last:border-0"
                    >
                      <span
                        aria-hidden="true"
                        className={`size-8 shrink-0 rounded-full flex items-center justify-center text-xs ol-num ${
                          parcela.status === "pago"
                            ? "bg-anil text-white"
                            : parcela.status === "vencido"
                              ? "bg-red-50 text-red-700 ring-1 ring-red-200"
                              : "bg-white text-tinta-2 ring-1 ring-slate-200"
                        }`}
                      >
                        {parcela.numero_parcela}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="ol-num text-sm">
                          <span className="sr-only">
                            Parcela {parcela.numero_parcela}:{" "}
                          </span>
                          {fmt(parcela.valor)}
                        </p>
                        <p className="text-xs text-tinta-3 mt-0.5">
                          {parcela.data_pagamento
                            ? `Paga em ${fmtData(parcela.data_pagamento)} · ${fmt(parcela.valor_pago || 0)}`
                            : `Vence ${fmtData(parcela.data_vencimento)}`}
                        </p>
                      </div>
                      <span className="text-xs">
                        <Situacao
                          rotulo={ROTULO_PARCELA[parcela.status] ?? parcela.status}
                          cor={COR_PARCELA[parcela.status]}
                        />
                      </span>
                      {podeFinanceiro && aberta && (
                        <button
                          onClick={() => abrirPagamentoParcela(parcela)}
                          className="ol-botao py-1.5! px-3.5! text-xs!"
                        >
                          Receber
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </Modal>
      )}

      {/* ── Modal de recebimento de parcela ── */}
      {parcelaPagamento && (
        <Modal
          titulo={`Receber parcela ${parcelaPagamento.numero_parcela}`}
          subtitulo={`Valor combinado: ${fmt(parcelaPagamento.valor)}`}
          onFechar={fecharPagamentoParcela}
          camada="z-60"
          rodape={
            <div className="flex gap-4 ml-auto">
              <button onClick={fecharPagamentoParcela} className="ol-botao">
                Voltar
              </button>
              <button
                onClick={handlePagarParcela}
                disabled={salvando || !formaPagamentoId}
                className="ol-botao-primario"
              >
                {salvando ? "Registrando..." : "Registrar recebimento"}
              </button>
            </div>
          }
        >
          <div className="space-y-5">
            <div>
              <label htmlFor="parcela-valor-pago" className="ol-rotulo">
                Valor recebido
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-tinta-3">
                  R$
                </span>
                <input
                  id="parcela-valor-pago"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={valorPago}
                  onChange={(e) => setValorPago(e.target.value)}
                  className="ol-campo ol-num pl-9!"
                />
              </div>
            </div>
            <div>
              <label htmlFor="parcela-forma" className="ol-rotulo">
                Forma de pagamento
              </label>
              <select
                id="parcela-forma"
                value={formaPagamentoId}
                onChange={(e) => setFormaPagamentoId(e.target.value)}
                className="ol-campo"
              >
                <option value="">Selecione</option>
                {formasPagamento.map((fp) => (
                  <option key={fp.id} value={fp.id}>
                    {fp.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Modal de quitação ── */}
      {quitando && parcelamentoSelecionado && (
        <Modal
          titulo="Quitar parcelamento"
          subtitulo={`Saldo restante: ${fmt(saldoRestante)}`}
          onFechar={fecharQuitacao}
          camada="z-60"
          rodape={
            <div className="flex gap-4 ml-auto">
              <button onClick={fecharQuitacao} className="ol-botao">
                Voltar
              </button>
              <button
                onClick={handleQuitar}
                disabled={salvando || !formaPagamentoId}
                className="ol-botao-primario"
              >
                {salvando ? "Quitando..." : `Quitar ${fmt(saldoRestante)}`}
              </button>
            </div>
          }
        >
          <div className="space-y-5">
            <p className="text-sm text-tinta-2 leading-relaxed">
              Todas as parcelas pendentes serão marcadas como pagas, cada uma
              pelo seu valor, e o recebimento entra na receita de hoje.
            </p>
            <div>
              <label htmlFor="quitacao-forma" className="ol-rotulo">
                Forma de pagamento
              </label>
              <select
                id="quitacao-forma"
                value={formaPagamentoId}
                onChange={(e) => setFormaPagamentoId(e.target.value)}
                className="ol-campo"
              >
                <option value="">Selecione</option>
                {formasPagamento.map((fp) => (
                  <option key={fp.id} value={fp.id}>
                    {fp.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── Peças visuais ─────────────────────────────────────────────────────────────

/**
 * Uma bolinha por parcela: cheia = paga, contorno vermelho = vencida, rebaixada
 * = ainda por vir. A lista só traz as contagens; como as vencidas são sempre
 * as mais antigas em aberto, a ordem pagas → vencidas → futuras é fiel.
 */
function TrilhoParcelas({
  total,
  pagas,
  vencidas,
}: {
  total: number;
  pagas: number;
  vencidas: number;
}) {
  const n = Math.max(0, Math.min(total, 48));
  const miuda = n > 18;
  return (
    <div
      role="img"
      aria-label={`${pagas} de ${total} parcelas pagas${
        vencidas > 0 ? `, ${vencidas} vencidas` : ""
      }`}
      className={`flex flex-wrap ${miuda ? "gap-1" : "gap-1.5"}`}
    >
      {Array.from({ length: n }).map((_, i) => (
        <span
          key={i}
          className={`rounded-full ${miuda ? "size-2" : "size-3"} ${
            i < pagas
              ? "bg-anil"
              : i < pagas + vencidas
                ? "bg-red-50 border-2 border-red-500"
                : "bg-slate-200"
          }`}
        />
      ))}
    </div>
  );
}

function Situacao({ rotulo, cor }: { rotulo: string; cor?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-tinta-2">
      <span
        aria-hidden="true"
        className={`size-1.5 rounded-full ${cor ?? "bg-tinta-3"}`}
      />
      {rotulo}
    </span>
  );
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs text-tinta-3">{rotulo}</dt>
      <dd className="mt-1 ol-num">{valor}</dd>
    </div>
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

function Modal({
  titulo,
  subtitulo,
  onFechar,
  rodape,
  children,
  largura = "max-w-md",
  camada = "z-50",
  escapeAtivo = true,
}: {
  titulo: string;
  subtitulo?: string;
  onFechar: () => void;
  rodape?: React.ReactNode;
  children: React.ReactNode;
  largura?: string;
  camada?: string;
  /** Desligado quando outro modal está aberto por cima deste. */
  escapeAtivo?: boolean;
}) {
  useEffect(() => {
    if (!escapeAtivo) return;
    const fechar = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    document.addEventListener("keydown", fechar);
    return () => document.removeEventListener("keydown", fechar);
  }, [onFechar, escapeAtivo]);

  return (
    <div
      className={`fixed inset-0 ${camada} flex items-center justify-center p-4 bg-slate-900/40`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className={`ol-cartao shadow-xl! w-full ${largura} max-h-[90vh] flex flex-col overflow-hidden`}
      >
        <div className="px-6 sm:px-8 pt-6 pb-4 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-800">{titulo}</h3>
            {subtitulo && (
              <p className="mt-1 text-sm text-tinta-3">{subtitulo}</p>
            )}
          </div>
          <button
            onClick={onFechar}
            aria-label="Fechar"
            className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-anil"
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
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-4">
          {children}
        </div>
        {rodape && (
          <div className="px-6 sm:px-8 pt-4 pb-6 flex flex-wrap items-center gap-4">
            {rodape}
          </div>
        )}
      </div>
    </div>
  );
}
