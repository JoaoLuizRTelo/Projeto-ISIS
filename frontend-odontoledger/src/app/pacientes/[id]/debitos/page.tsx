"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { odontoledgerApi } from "@/lib/api";
import {
  STATUS_DEBITO_EDITAVEIS,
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

interface Debito {
  id: number;
  descricao: string;
  valor_total: number;
  saldo_devedor: number;
  data_vencimento: string;
  status: string;
}

interface NovoDebito {
  descricao: string;
  valor_total: string;
  data_vencimento: string;
}

interface EdicaoDebito {
  descricao: string;
  valor_total: string;
  saldo_devedor: string;
  data_vencimento: string;
  status: string;
}

interface FormaPagamento {
  id: number;
  nome: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const formatarData = (data: string) => {
  if (!data) return "—";
  const [ano, mes, dia] = data.split("T")[0].split("-");
  return `${dia}/${mes}/${ano}`;
};

const formatarMoeda = (valor: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    valor,
  );

const novoDebitoVazio = (): NovoDebito => ({
  descricao: "",
  valor_total: "",
  data_vencimento: "",
});

// ── Componente ────────────────────────────────────────────────────────────────

export default function GerenciarDebitosPage() {
  const { podeFinanceiro } = usePermissoes();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [nomePaciente, setNomePaciente] = useState<string>("");
  const [debitos, setDebitos] = useState<Debito[]>([]);
  const [totalDevido, setTotalDevido] = useState(0);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);

  // Formulário de novo débito
  const [mostrarForm, setMostrarForm] = useState(false);
  const [novoDebito, setNovoDebito] = useState<NovoDebito>(novoDebitoVazio());
  const [salvandoNovo, setSalvandoNovo] = useState(false);
  const [duplicado, setDuplicado] = useState<DebitoDuplicado | null>(null);

  // Edição inline
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [edicao, setEdicao] = useState<EdicaoDebito | null>(null);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);

  // Pagamento
  const [pagandoId, setPagandoId] = useState<number | null>(null);
  const [valorPagamento, setValorPagamento] = useState("");
  const [descricaoPermuta, setDescricaoPermuta] = useState("");
  const [salvandoPagamento, setSalvandoPagamento] = useState(false);
  const [formasPagamento, setFormasPagamento] = useState<FormaPagamento[]>([]);
  const [formaPagamentoId, setFormaPagamentoId] = useState("");

  const carregarDebitos = useCallback(async () => {
    setLoading(true);
    try {
      const [resPac, resDebitos, resFormas] = await Promise.all([
        odontoledgerApi.pacientes.buscar(Number(id)),
        odontoledgerApi.debitos.listarPorPaciente(Number(id)),
        odontoledgerApi.pagamentos.listarFormas(),
      ]);
      setNomePaciente(resPac.data.paciente?.nome ?? "");
      setDebitos(resDebitos.data.debitos ?? []);
      // `valorTotalDebito` da Fig. 4: derivado no backend (SUM do saldo
      // devedor), não recalculado aqui.
      setTotalDevido(resDebitos.data.valor_total_debito ?? 0);
      setFormasPagamento(resFormas.data ?? []);
    } catch {
      setErro("Erro ao carregar dados.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    carregarDebitos();
  }, [carregarDebitos]);

  // ── Feedback temporário ────────────────────────────────────────────────────
  const mostrarSucesso = (msg: string) => {
    setSucesso(msg);
    setTimeout(() => setSucesso(null), 3000);
  };

  // ── Novo débito ────────────────────────────────────────────────────────────
  const handleNovoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNovoDebito((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  // Passo 6 da Fig. 3: o backend recusa com 409 quando o paciente já tem
  // pendência; a segunda tentativa leva a decisão (somar ou débito separado).
  const enviarNovoDebito = async (decisao?: DecisaoDebitoDuplicado) => {
    setSalvandoNovo(true);
    setErro(null);
    try {
      const { data } = await odontoledgerApi.debitos.criar({
        paciente_id: Number(id),
        descricao: novoDebito.descricao,
        valor_total: parseFloat(novoDebito.valor_total),
        data_vencimento: novoDebito.data_vencimento,
        ...(decisao ?? {}),
      });
      setDuplicado(null);
      setNovoDebito(novoDebitoVazio());
      setMostrarForm(false);
      mostrarSucesso(
        data?.incrementado
          ? "Débito existente aumentado com sucesso."
          : "Débito adicionado com sucesso.",
      );
      await carregarDebitos();
    } catch (err: any) {
      const pendencia = extrairDebitoDuplicado(err);
      if (pendencia) {
        setDuplicado(pendencia);
        return;
      }
      setDuplicado(null);
      setErro(err.response?.data?.erro ?? "Erro ao criar débito.");
    } finally {
      setSalvandoNovo(false);
    }
  };

  const salvarNovoDebito = (e: React.FormEvent) => {
    e.preventDefault();
    void enviarNovoDebito();
  };

  // ── Edição ─────────────────────────────────────────────────────────────────
  const iniciarEdicao = (d: Debito) => {
    cancelarPagamento();
    setEditandoId(d.id);
    setEdicao({
      descricao: d.descricao,
      valor_total: String(d.valor_total),
      saldo_devedor: String(d.saldo_devedor),
      data_vencimento: d.data_vencimento.split("T")[0],
      status: d.status,
    });
  };

  const cancelarEdicao = () => {
    setEditandoId(null);
    setEdicao(null);
  };

  // ── Pagamento ──────────────────────────────────────────────────────────────
  const iniciarPagamento = (d: Debito) => {
    cancelarEdicao();
    setPagandoId(d.id);
    setValorPagamento("");
    setFormaPagamentoId("");
  };

  const cancelarPagamento = () => {
    setPagandoId(null);
    setValorPagamento("");
    setDescricaoPermuta("");
    setFormaPagamentoId("");
  };

  const salvarPagamento = async (debitoId: number, saldoAtual: number) => {
    const pagamentoEhPermuta = formaPagamentoId === "7";
    const valor = parseFloat(valorPagamento);
    if (!valor || valor <= 0) {
      setErro("Informe um valor válido.");
      return;
    }
    if (valor > saldoAtual) {
      setErro("O valor pago não pode ser maior que o saldo devedor.");
      return;
    }
    if (!formaPagamentoId) {
      setErro("Selecione a forma de pagamento.");
      return;
    }
    if (pagamentoEhPermuta && !descricaoPermuta.trim()) {
      setErro("Informe a descrição da permuta.");
      return;
    }
    setSalvandoPagamento(true);
    setErro(null);
    try {
      await odontoledgerApi.debitos.registrarPagamento(
        debitoId,
        valor,
        pagamentoEhPermuta,
        pagamentoEhPermuta ? descricaoPermuta : "",
        Number(formaPagamentoId),
      );
      cancelarPagamento();
      mostrarSucesso(
        `Pagamento de ${formatarMoeda(valor)} registrado com sucesso.`,
      );
      await carregarDebitos();
    } catch (err: any) {
      setErro(err.response?.data?.erro ?? "Erro ao registrar pagamento.");
    } finally {
      setSalvandoPagamento(false);
    }
  };

  const quitarTotal = async (debitoId: number, saldo: number) => {
    if (!confirm("Confirmar quitação total do débito?")) return;
    const pagamentoEhPermuta = formaPagamentoId === "7";
    if (!formaPagamentoId) {
      setErro("Selecione a forma de pagamento.");
      return;
    }
    if (pagamentoEhPermuta && !descricaoPermuta.trim()) {
      setErro("Informe a descrição da permuta.");
      return;
    }
    setSalvandoPagamento(true);
    setErro(null);
    try {
      await odontoledgerApi.debitos.registrarPagamento(
        debitoId,
        saldo,
        pagamentoEhPermuta,
        pagamentoEhPermuta ? descricaoPermuta : "",
        Number(formaPagamentoId),
      );
      mostrarSucesso("Débito quitado com sucesso.");
      await carregarDebitos();
    } catch (err: any) {
      setErro(err.response?.data?.erro ?? "Erro ao quitar débito.");
    } finally {
      setSalvandoPagamento(false);
    }
  };

  const salvarEdicao = async (debitoId: number) => {
    if (!edicao) return;
    setSalvandoEdicao(true);
    setErro(null);
    try {
      await odontoledgerApi.debitos.atualizar(debitoId, {
        descricao: edicao.descricao,
        valor_total: parseFloat(edicao.valor_total),
        saldo_devedor: parseFloat(edicao.saldo_devedor),
        data_vencimento: edicao.data_vencimento,
        status: edicao.status,
      });
      cancelarEdicao();
      mostrarSucesso("Débito atualizado com sucesso.");
      await carregarDebitos();
    } catch (err: any) {
      setErro(err.response?.data?.erro ?? "Erro ao atualizar débito.");
    } finally {
      setSalvandoEdicao(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  if (loading)
    return (
      <div className="bg-slate-50 flex items-center justify-center text-slate-400 text-sm">
        Carregando...
      </div>
    );

  return (
    <div className="bg-slate-50 p-6">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.back()}
              className="text-slate-400 hover:text-slate-700 transition-colors"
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
              </svg>
            </button>
            <div>
              <h1 className="text-xl font-bold text-slate-800">Débitos</h1>
              {nomePaciente && (
                <p className="text-sm text-slate-400">{nomePaciente}</p>
              )}
            </div>
          </div>

          {/* Resumo + botão novo */}
          <div className="flex items-center gap-3">
            {totalDevido > 0 && (
              <span className="hidden sm:block text-sm font-semibold text-red-600">
                {formatarMoeda(totalDevido)} em aberto
              </span>
            )}
            <button
              onClick={() => {
                setMostrarForm((v) => !v);
                setErro(null);
              }}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
            >
              {mostrarForm ? "Cancelar" : "+ Novo Débito"}
            </button>
          </div>
        </div>

        {/* Feedback */}
        {sucesso && (
          <div className="p-3 bg-green-100 text-green-700 rounded-lg text-sm font-medium">
            ✓ {sucesso}
          </div>
        )}
        {erro && (
          <div className="p-3 bg-red-100 text-red-700 rounded-lg text-sm">
            {erro}
          </div>
        )}

        {/* Formulário de novo débito */}
        {mostrarForm && (
          <form
            onSubmit={salvarNovoDebito}
            className="bg-white rounded-xl shadow p-5 space-y-4 border-l-4 border-blue-500"
          >
            <h2 className="text-sm font-semibold text-slate-600">
              Novo débito
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Descrição <span className="text-red-500">*</span>
                </label>
                <input
                  name="descricao"
                  value={novoDebito.descricao}
                  onChange={handleNovoChange}
                  required
                  placeholder="Ex: Tratamento de canal"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Valor total (R$) <span className="text-red-500">*</span>
                </label>
                <input
                  name="valor_total"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={novoDebito.valor_total}
                  onChange={handleNovoChange}
                  required
                  placeholder="0,00"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Data de vencimento <span className="text-red-500">*</span>
                </label>
                <input
                  name="data_vencimento"
                  type="date"
                  value={novoDebito.data_vencimento}
                  onChange={handleNovoChange}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setMostrarForm(false);
                  setNovoDebito(novoDebitoVazio());
                }}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoNovo}
                className="px-4 py-2 rounded-lg bg-blue-600 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {salvandoNovo ? "Salvando..." : "Salvar Débito"}
              </button>
            </div>
          </form>
        )}

        {/* Lista de débitos */}
        {debitos.length === 0 ? (
          <div className="bg-white rounded-xl shadow p-10 flex flex-col items-center text-slate-400">
            <p className="text-sm">
              Nenhum débito cadastrado para este paciente.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {debitos.map((d) =>
              editandoId === d.id && edicao ? (
                // ── Linha em edição ────────────────────────────────────────
                <div
                  key={d.id}
                  className="bg-white rounded-xl shadow p-4 border-l-4 border-yellow-400 space-y-3"
                >
                  <p className="text-xs font-semibold text-slate-500 uppercase">
                    Editando débito #{d.id}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs text-slate-500 mb-1">
                        Descrição
                      </label>
                      <input
                        value={edicao.descricao}
                        onChange={(e) =>
                          setEdicao(
                            (v) => v && { ...v, descricao: e.target.value },
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">
                        Valor total (R$)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={edicao.valor_total}
                        onChange={(e) =>
                          setEdicao(
                            (v) => v && { ...v, valor_total: e.target.value },
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">
                        Saldo devedor (R$)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={edicao.saldo_devedor}
                        onChange={(e) =>
                          setEdicao(
                            (v) => v && { ...v, saldo_devedor: e.target.value },
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">
                        Data de vencimento
                      </label>
                      <input
                        type="date"
                        value={edicao.data_vencimento}
                        onChange={(e) =>
                          setEdicao(
                            (v) =>
                              v && { ...v, data_vencimento: e.target.value },
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">
                        Status
                      </label>
                      <select
                        value={edicao.status}
                        onChange={(e) =>
                          setEdicao(
                            (v) => v && { ...v, status: e.target.value },
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-yellow-400"
                      >
                        {STATUS_DEBITO_EDITAVEIS.map((s) => (
                          <option key={s} value={s}>
                            {rotuloStatusDebito(s)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      onClick={cancelarEdicao}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm text-slate-600 hover:bg-slate-50"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={() => salvarEdicao(d.id)}
                      disabled={salvandoEdicao}
                      className="px-3 py-1.5 rounded-lg bg-yellow-500 text-sm font-medium text-white hover:bg-yellow-600 disabled:opacity-50"
                    >
                      {salvandoEdicao ? "Salvando..." : "Salvar alterações"}
                    </button>
                  </div>
                </div>
              ) : (
                // ── Linha normal ───────────────────────────────────────────
                <div
                  key={d.id}
                  className="bg-white rounded-xl shadow p-4 space-y-3"
                >
                  {/* Info principal */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-slate-800 truncate">
                          {d.descricao}
                        </p>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full ${badgeStatusDebito(d.status)}`}
                        >
                          {rotuloStatusDebito(d.status)}
                        </span>
                      </div>
                      <div className="flex gap-4 mt-1.5 text-xs text-slate-400 flex-wrap">
                        <span>Vence {formatarData(d.data_vencimento)}</span>
                        <span>Total: {formatarMoeda(d.valor_total)}</span>
                        {d.saldo_devedor !== d.valor_total && (
                          <span className="text-red-500 font-medium">
                            Saldo: {formatarMoeda(d.saldo_devedor)}
                          </span>
                        )}
                      </div>
                    </div>
                    <p
                      className={`text-base font-bold shrink-0 ${
                        debitoPendente(d) ? "text-red-600" : "text-green-600"
                      }`}
                    >
                      {formatarMoeda(d.saldo_devedor)}
                    </p>
                  </div>

                  {d.status === "parcelado" && (
                    <p className="border-t border-slate-100 pt-2 text-xs text-slate-500">
                      O saldo deste débito foi para um acordo de parcelamento —{" "}
                      <Link
                        href="/parcelamentos"
                        className="font-medium text-emerald-700 hover:text-emerald-900"
                      >
                        ver parcelas
                      </Link>
                      .
                    </p>
                  )}

                  {/* Botões — ocultos se já pago/cancelado ou sem permissão */}
                  {podeFinanceiro &&
                    debitoPendente(d) &&
                    (pagandoId === d.id ? (
                      // Formulário inline de pagamento
                      <div className="border-t border-slate-100 pt-3 space-y-2">
                        <p className="text-xs font-semibold text-slate-500">
                          Registrar pagamento{" "}
                          <span className="font-normal text-slate-400">
                            (saldo: {formatarMoeda(d.saldo_devedor)})
                          </span>
                        </p>
                        <div className="flex gap-2 items-center flex-wrap">
                          <div className="relative flex-1 min-w-30">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                              R$
                            </span>
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              max={d.saldo_devedor}
                              placeholder="0,00"
                              value={valorPagamento}
                              onChange={(e) =>
                                setValorPagamento(e.target.value)
                              }
                              autoFocus
                              className="w-full pl-7 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                            />
                          </div>
                          <button
                            onClick={() =>
                              salvarPagamento(d.id, d.saldo_devedor)
                            }
                            disabled={salvandoPagamento}
                            className="px-3 py-1.5 rounded-lg bg-green-600 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50 whitespace-nowrap"
                          >
                            {salvandoPagamento ? "..." : "Confirmar"}
                          </button>
                          <button
                            onClick={() => quitarTotal(d.id, d.saldo_devedor)}
                            disabled={salvandoPagamento}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
                          >
                            Quitar total
                          </button>
                          <button
                            onClick={cancelarPagamento}
                            className="px-2 py-1.5 text-slate-400 hover:text-slate-600 text-sm"
                          >
                            ✕
                          </button>
                        </div>
                        <div className="w-full max-w-sm">
                          <label className="block text-xs font-medium text-slate-500 mb-1">
                            Forma de pagamento{" "}
                            <span className="text-red-500">*</span>
                          </label>
                          <select
                            value={formaPagamentoId}
                            onChange={(e) => {
                              const valor = e.target.value;
                              setFormaPagamentoId(valor);
                              if (valor !== "7") {
                                setDescricaoPermuta("");
                              }
                            }}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500"
                          >
                            <option value="">Selecione...</option>
                            {formasPagamento.map((forma) => (
                              <option key={forma.id} value={forma.id}>
                                {forma.nome}
                              </option>
                            ))}
                          </select>
                        </div>
                        {/* Permuta */}
                        {formaPagamentoId === "7" && (
                          <p className="text-sm text-slate-500">
                            Ao selecionar "Permuta", o pagamento e registrado
                            como troca de bens ou servicos. Descreva abaixo o
                            que foi trocado.
                          </p>
                        )}
                        {formaPagamentoId === "7" && (
                          <textarea
                            placeholder="Descreva o que foi trocado na permuta..."
                            value={descricaoPermuta}
                            onChange={(e) =>
                              setDescricaoPermuta(e.target.value)
                            }
                            rows={2}
                            className="w-full rounded-lg border border-green-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 resize-none"
                          />
                        )}
                      </div>
                    ) : (
                      // Botões normais
                      <div className="border-t border-slate-100 pt-2 flex gap-3 justify-end">
                        <button
                          onClick={() => iniciarEdicao(d)}
                          className="text-xs text-blue-600 hover:text-blue-800 transition-colors"
                        >
                          Editar
                        </button>
                        {/* CT-002: selecionar o débito → criar parcelamento */}
                        <button
                          onClick={() =>
                            router.push(
                              `/parcelamentos?paciente_id=${id}&debito_id=${d.id}`,
                            )
                          }
                          className="text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg transition-colors"
                        >
                          Parcelar
                        </button>
                        <button
                          onClick={() => iniciarPagamento(d)}
                          className="text-xs font-medium text-green-700 bg-green-50 hover:bg-green-100 px-2.5 py-1 rounded-lg transition-colors"
                        >
                          💵 Receber pagamento
                        </button>
                      </div>
                    ))}
                </div>
              ),
            )}
          </div>
        )}
      </div>

      <DebitoDuplicadoDialog
        dados={duplicado}
        valorNovo={parseFloat(novoDebito.valor_total) || 0}
        salvando={salvandoNovo}
        onDecidir={(decisao) => void enviarNovoDebito(decisao)}
        onCancelar={() => setDuplicado(null)}
      />
    </div>
  );
}
