"use client";

import { useState } from "react";
import axios from "axios";
import { odontoledgerApi } from "@/lib/api";
import { usePermissoes } from "@/store/auth";

export interface RegistroHistorico {
  id: number;
  data_consulta: string;
  dentista_id?: number;
  dentista_nome?: string | null;
  queixa_principal: string | null;
  diagnostico: string | null;
  odontograma?: string | null;
  tratamento_realizado: string | null;
  medicacoes: string | null;
  observacoes: string | null;
  proxima_consulta: string | null;
}

function formatarData(data: string | null) {
  if (!data) return "—";
  const [ano, mes, dia] = data.split("T")[0].split("-");
  return `${dia}/${mes}/${ano}`;
}

function mensagemDeErro(e: unknown, padrao: string): string {
  if (axios.isAxiosError(e)) {
    return (e.response?.data as { erro?: string })?.erro ?? padrao;
  }
  return padrao;
}

// Rótulo, chave e se o campo usa textarea. A ordem segue a do prontuário.
const CAMPOS_CLINICOS = [
  ["queixa_principal", "Queixa principal", false],
  ["diagnostico", "Diagnóstico", false],
  ["odontograma", "Odontograma", true],
  ["tratamento_realizado", "Tratamento realizado", true],
  ["medicacoes", "Medicações", true],
  ["observacoes", "Observações", true],
] as const;

type ChaveClinica = (typeof CAMPOS_CLINICOS)[number][0];

const CAMPO =
  "w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500";

export function HistoricoClinicoSecao({
  pacienteId,
  historico,
  onAtualizado,
}: {
  pacienteId: number;
  historico: RegistroHistorico[];
  onAtualizado: () => void;
}) {
  const { podeProntuario } = usePermissoes();
  const [formAberto, setFormAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<RegistroHistorico | null>(null);

  const abrirNovo = () => {
    setEmEdicao(null);
    setFormAberto(true);
  };

  const abrirEdicao = (registro: RegistroHistorico) => {
    setEmEdicao(registro);
    setFormAberto(true);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-slate-700">
          Histórico clínico ({historico.length})
        </h2>
        {podeProntuario && (
          <button
            onClick={abrirNovo}
            className="text-xs font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
          >
            + Novo registro
          </button>
        )}
      </div>

      {historico.length === 0 && (
        <p className="text-sm text-slate-400 py-4 text-center">
          {podeProntuario
            ? "Nenhum registro clínico ainda. Use “Novo registro” para começar o prontuário."
            : "Nenhum registro clínico ainda."}
        </p>
      )}

      <div className="space-y-2">
        {historico.map((h) => (
          <div
            key={h.id}
            className="flex gap-3 p-3 rounded-lg bg-slate-50 border border-slate-100"
          >
            <div className="shrink-0 w-20 pt-0.5">
              <p className="text-xs text-slate-400">
                {formatarData(h.data_consulta)}
              </p>
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              {h.queixa_principal && (
                <p className="text-sm font-medium text-slate-700">
                  {h.queixa_principal}
                </p>
              )}
              {CAMPOS_CLINICOS.filter(
                ([chave]) => chave !== "queixa_principal",
              ).map(([chave, rotulo]) =>
                h[chave] ? (
                  <p key={chave} className="text-sm text-slate-500">
                    <span className="font-medium text-slate-400">
                      {rotulo}:{" "}
                    </span>
                    <span className="whitespace-pre-wrap">{h[chave]}</span>
                  </p>
                ) : null,
              )}
              <div className="flex flex-wrap items-center gap-x-3 pt-0.5">
                {h.dentista_nome && (
                  <p className="text-xs text-slate-400">{h.dentista_nome}</p>
                )}
                {h.proxima_consulta && (
                  <p className="text-xs text-slate-400">
                    Próxima consulta: {formatarData(h.proxima_consulta)}
                  </p>
                )}
                {podeProntuario && (
                  <button
                    onClick={() => abrirEdicao(h)}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Editar
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {formAberto && (
        <FormularioHistorico
          pacienteId={pacienteId}
          registro={emEdicao}
          onFechar={() => setFormAberto(false)}
          onSalvo={() => {
            setFormAberto(false);
            onAtualizado();
          }}
        />
      )}
    </div>
  );
}

function FormularioHistorico({
  pacienteId,
  registro,
  onFechar,
  onSalvo,
}: {
  pacienteId: number;
  registro: RegistroHistorico | null;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const editando = registro !== null;
  const hoje = new Date().toISOString().slice(0, 10);

  const [dataConsulta, setDataConsulta] = useState(
    registro?.data_consulta?.slice(0, 10) ?? hoje,
  );
  const [proximaConsulta, setProximaConsulta] = useState(
    registro?.proxima_consulta?.slice(0, 10) ?? "",
  );
  const [campos, setCampos] = useState<Record<ChaveClinica, string>>(() => {
    const inicial = {} as Record<ChaveClinica, string>;
    for (const [chave] of CAMPOS_CLINICOS) {
      inicial[chave] = registro?.[chave] ?? "";
    }
    return inicial;
  });
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const atualizar = (chave: ChaveClinica, valor: string) =>
    setCampos((prev) => ({ ...prev, [chave]: valor }));

  const enviar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setErro("");

    if (!Object.values(campos).some((v) => v.trim())) {
      setErro("Preencha ao menos um campo clínico.");
      return;
    }

    setEnviando(true);
    try {
      const payload = {
        data_consulta: dataConsulta,
        proxima_consulta: proximaConsulta || null,
        ...campos,
      };
      if (editando) {
        await odontoledgerApi.historico.atualizar(registro.id, payload);
      } else {
        await odontoledgerApi.historico.criar(pacienteId, payload);
      }
      onSalvo();
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível salvar o registro."));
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
      <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-xl shadow-2xl p-6">
        <h2 className="text-base font-bold text-slate-900">
          {editando ? "Editar registro clínico" : "Novo registro clínico"}
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Preencha ao menos um campo clínico.
        </p>

        <form onSubmit={enviar} className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Data da consulta
              </label>
              <input
                type="date"
                value={dataConsulta}
                onChange={(e) => setDataConsulta(e.target.value)}
                className={CAMPO}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Próxima consulta
              </label>
              <input
                type="date"
                value={proximaConsulta}
                min={dataConsulta}
                onChange={(e) => setProximaConsulta(e.target.value)}
                className={CAMPO}
              />
            </div>
          </div>

          {CAMPOS_CLINICOS.map(([chave, rotulo, multilinha]) => (
            <div key={chave}>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {rotulo}
              </label>
              {multilinha ? (
                <textarea
                  value={campos[chave]}
                  onChange={(e) => atualizar(chave, e.target.value)}
                  rows={chave === "odontograma" ? 3 : 2}
                  placeholder={
                    chave === "odontograma"
                      ? "Ex.: 46: cárie oclusal / 47: hígido / 11: restauração"
                      : undefined
                  }
                  className={CAMPO}
                />
              ) : (
                <input
                  value={campos[chave]}
                  onChange={(e) => atualizar(chave, e.target.value)}
                  className={CAMPO}
                />
              )}
            </div>
          ))}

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
