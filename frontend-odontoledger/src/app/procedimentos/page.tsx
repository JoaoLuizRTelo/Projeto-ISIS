"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { odontoledgerApi } from "@/lib/api";
import { usePermissoes } from "@/store/auth";

interface Procedimento {
  id: number;
  nome: string;
  descricao: string | null;
  valor_padrao: number;
  tempo_estimado_minutos: number | null;
  ativo: boolean;
}

const CAMPO =
  "w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500";

function mensagemDeErro(e: unknown, padrao: string): string {
  if (axios.isAxiosError(e)) {
    return (e.response?.data as { erro?: string })?.erro ?? padrao;
  }
  return padrao;
}

function formatarMoeda(valor: number | string | null | undefined) {
  return Number(valor ?? 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatarDuracao(minutos: number | null) {
  if (!minutos) return "—";
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto ? `${horas}h ${resto}min` : `${horas}h`;
}

export default function ProcedimentosPage() {
  const { podeFinanceiro } = usePermissoes();

  const [procedimentos, setProcedimentos] = useState<Procedimento[]>([]);
  const [incluirInativos, setIncluirInativos] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [emEdicao, setEmEdicao] = useState<Procedimento | null>(null);
  const [criando, setCriando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const resp = await odontoledgerApi.procedimentos.listar({
        incluir_inativos: incluirInativos,
      });
      setProcedimentos(resp.data.procedimentos ?? []);
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível carregar o catálogo."));
    } finally {
      setCarregando(false);
    }
  }, [incluirInativos]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const alternarAtivo = async (proc: Procedimento) => {
    setErro("");
    setAviso("");
    try {
      if (proc.ativo) {
        await odontoledgerApi.procedimentos.desativar(proc.id);
        setAviso(`${proc.nome} foi desativado.`);
      } else {
        await odontoledgerApi.procedimentos.atualizar(proc.id, { ativo: true });
        setAviso(`${proc.nome} foi reativado.`);
      }
      carregar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível alterar o status."));
    }
  };

  const ativos = procedimentos.filter((p) => p.ativo).length;

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-5xl mx-auto">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Procedimentos</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Catálogo de procedimentos e valores de referência da clínica.
              {ativos > 0 && ` ${ativos} ativo(s).`}
            </p>
          </div>
          {podeFinanceiro && (
            <button
              onClick={() => {
                setCriando(true);
                setEmEdicao(null);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors"
            >
              + Novo procedimento
            </button>
          )}
        </div>

        {!podeFinanceiro && (
          <p className="mb-4 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Seu perfil consulta o catálogo, mas não altera valores. Cadastro e
            edição são atribuição da secretaria ou do administrador.
          </p>
        )}
        {erro && (
          <p className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {erro}
          </p>
        )}
        {aviso && (
          <p className="mb-4 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            {aviso}
          </p>
        )}

        <label className="mb-3 flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={incluirInativos}
            onChange={(e) => setIncluirInativos(e.target.checked)}
            className="rounded border-slate-300"
          />
          Mostrar procedimentos inativos
        </label>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  <th className="px-4 py-3">Procedimento</th>
                  <th className="px-4 py-3 text-right">Valor padrão</th>
                  <th className="px-4 py-3">Duração</th>
                  <th className="px-4 py-3">Status</th>
                  {podeFinanceiro && (
                    <th className="px-4 py-3 text-right">Ações</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {carregando && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Carregando…
                    </td>
                  </tr>
                )}
                {!carregando && procedimentos.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Nenhum procedimento no catálogo.
                    </td>
                  </tr>
                )}
                {procedimentos.map((p) => (
                  <tr
                    key={p.id}
                    className={p.ativo ? "" : "bg-slate-50/60 text-slate-400"}
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800">{p.nome}</p>
                      {p.descricao && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          {p.descricao}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-700 whitespace-nowrap">
                      {formatarMoeda(p.valor_padrao)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {formatarDuracao(p.tempo_estimado_minutos)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-medium ${p.ativo ? "text-emerald-600" : "text-slate-400"}`}
                      >
                        {p.ativo ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    {podeFinanceiro && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => {
                            setEmEdicao(p);
                            setCriando(false);
                          }}
                          className="text-xs font-medium text-indigo-600 hover:underline"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => alternarAtivo(p)}
                          className={`ml-3 text-xs font-medium hover:underline ${
                            p.ativo ? "text-red-600" : "text-emerald-600"
                          }`}
                        >
                          {p.ativo ? "Desativar" : "Reativar"}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {(criando || emEdicao) && (
        <FormularioProcedimento
          procedimento={emEdicao}
          onFechar={() => {
            setCriando(false);
            setEmEdicao(null);
          }}
          onSalvo={(mensagem) => {
            setCriando(false);
            setEmEdicao(null);
            setAviso(mensagem);
            carregar();
          }}
        />
      )}
    </div>
  );
}

function FormularioProcedimento({
  procedimento,
  onFechar,
  onSalvo,
}: {
  procedimento: Procedimento | null;
  onFechar: () => void;
  onSalvo: (mensagem: string) => void;
}) {
  const editando = procedimento !== null;
  const [nome, setNome] = useState(procedimento?.nome ?? "");
  const [descricao, setDescricao] = useState(procedimento?.descricao ?? "");
  const [valorPadrao, setValorPadrao] = useState(
    procedimento ? String(procedimento.valor_padrao) : "",
  );
  const [tempo, setTempo] = useState(
    procedimento?.tempo_estimado_minutos
      ? String(procedimento.tempo_estimado_minutos)
      : "",
  );
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const enviar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      const payload = {
        nome,
        descricao,
        valor_padrao: valorPadrao,
        tempo_estimado_minutos: tempo ? Number(tempo) : null,
      };
      if (editando) {
        await odontoledgerApi.procedimentos.atualizar(procedimento.id, payload);
        onSalvo(`${nome} foi atualizado.`);
      } else {
        await odontoledgerApi.procedimentos.criar(payload);
        onSalvo(`${nome} foi adicionado ao catálogo.`);
      }
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível salvar o procedimento."));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={onFechar}
        aria-hidden
      />
      <div className="relative w-full max-w-sm bg-white rounded-xl shadow-2xl p-6">
        <h2 className="text-base font-bold text-slate-900">
          {editando ? "Editar procedimento" : "Novo procedimento"}
        </h2>

        <form onSubmit={enviar} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Nome
            </label>
            <input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className={CAMPO}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Descrição
            </label>
            <textarea
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Valor padrão (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={valorPadrao}
                onChange={(e) => setValorPadrao(e.target.value)}
                className={CAMPO}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Duração (min)
              </label>
              <input
                type="number"
                min="1"
                value={tempo}
                onChange={(e) => setTempo(e.target.value)}
                className={CAMPO}
              />
            </div>
          </div>

          {erro && (
            <p className="text-xs text-red-600 bg-red-50 rounded-md px-3 py-2">
              {erro}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onFechar}
              className="flex-1 h-10 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={enviando}
              className="flex-1 h-10 rounded-lg bg-indigo-600 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {enviando ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
