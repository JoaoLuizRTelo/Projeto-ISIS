"use client";

import {
  DebitoDuplicado,
  DecisaoDebitoDuplicado,
} from "@/lib/debitoDuplicado";
import { badgeStatusDebito, rotuloStatusDebito } from "@/lib/statusDebito";

const fmt = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    v,
  );

const fmtData = (d: string) => {
  if (!d) return "—";
  const [ano, mes, dia] = d.split("T")[0].split("-");
  return `${dia}/${mes}/${ano}`;
};

/**
 * Confirmação do passo 6 da Fig. 3: o paciente já tem débito pendente, então
 * o usuário escolhe entre aumentar um dos existentes ou abrir um separado.
 */
export function DebitoDuplicadoDialog({
  dados,
  valorNovo,
  salvando,
  onDecidir,
  onCancelar,
}: {
  dados: DebitoDuplicado | null;
  valorNovo: number;
  salvando: boolean;
  onDecidir: (decisao: DecisaoDebitoDuplicado) => void;
  onCancelar: () => void;
}) {
  if (!dados) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={salvando ? undefined : onCancelar}
        aria-hidden
      />
      <div className="relative w-full max-w-lg bg-white rounded-xl shadow-2xl p-6">
        <h2 className="text-base font-bold text-slate-900">
          {dados.paciente_nome} já possui débito pendente
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Saldo devedor atual: {fmt(dados.valor_total_debito)}. Somar ao débito
          existente mantém uma única cobrança para o paciente.
        </p>

        <ul className="mt-4 space-y-2 max-h-64 overflow-y-auto">
          {dados.debitos_pendentes.map((d) => (
            <li
              key={d.id}
              className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-800">
                  {d.descricao}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Vence em {fmtData(d.data_vencimento)} · saldo{" "}
                  {fmt(d.saldo_devedor)}{" "}
                  <span
                    className={`ml-1 rounded-full px-2 py-0.5 ${badgeStatusDebito(
                      d.status,
                    )}`}
                  >
                    {rotuloStatusDebito(d.status)}
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] text-indigo-600">
                  Somando: {fmt(d.saldo_devedor + valorNovo)}
                </p>
              </div>
              <button
                type="button"
                disabled={salvando}
                onClick={() => onDecidir({ somar_ao_debito_id: d.id })}
                className="shrink-0 h-9 px-3 rounded-lg bg-indigo-600 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Somar a este
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onCancelar}
            disabled={salvando}
            className="flex-1 h-10 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onDecidir({ forcar_novo: true })}
            disabled={salvando}
            className="flex-1 h-10 rounded-lg border border-indigo-300 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
          >
            Registrar débito separado
          </button>
        </div>
      </div>
    </div>
  );
}
