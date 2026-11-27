"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { odontoledgerApi } from "@/lib/api";
import { usePermissoes } from "@/store/auth";
import { LembreteCobrancaDialog } from "@/components/LembreteCobrancaDialog";

interface Inadimplente {
  id: number;
  nome: string;
  telefone: string | null;
  total_devido: number;
  total_vencido: number;
  debitos_vencidos: number;
  ultimo_lembrete: string | null;
  vencimento_mais_antigo: string | null;
}

const moeda = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    v,
  );

const fmtData = (d: string | null) => {
  if (!d) return "—";
  const [ano, mes, dia] = d.split("T")[0].split("-");
  return `${dia}/${mes}/${ano}`;
};

const diasDesde = (d: string | null) => {
  if (!d) return null;
  const [ano, mes, dia] = d.split("T")[0].split("-").map(Number);
  const inicio = new Date(ano, mes - 1, dia).getTime();
  return Math.floor((Date.now() - inicio) / 86_400_000);
};

export default function CobrancasPage() {
  const { podeFinanceiro } = usePermissoes();
  const [pacientes, setPacientes] = useState<Inadimplente[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [lembreteDe, setLembreteDe] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const r = await odontoledgerApi.cobrancas.inadimplentes();
      setPacientes(r.data.pacientes ?? []);
    } catch (err: any) {
      setErro(err.response?.data?.erro ?? "Erro ao carregar os inadimplentes.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (podeFinanceiro) carregar();
  }, [podeFinanceiro, carregar]);

  if (!podeFinanceiro) {
    return (
      <div className="p-8 text-sm text-slate-500">
        A gestão de cobrança é restrita ao administrador e à secretaria.
      </div>
    );
  }

  const totalVencido = pacientes.reduce((s, p) => s + p.total_vencido, 0);

  return (
    <div className="min-h-screen px-4 sm:px-6 py-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header>
          <h1 className="text-2xl font-bold text-slate-800">Cobranças</h1>
          <p className="text-sm text-slate-500 mt-1">
            Pacientes com débitos ou parcelas vencidos. Gere o lembrete, envie
            e registre o envio para manter o histórico de cobrança.
          </p>
        </header>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-white border border-slate-100 shadow-sm p-5">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Pacientes em atraso
            </p>
            <p className="text-2xl font-bold text-slate-800 tabular-nums mt-2">
              {pacientes.length}
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-slate-100 shadow-sm p-5">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Total vencido
            </p>
            <p className="text-2xl font-bold text-slate-800 tabular-nums mt-2">
              {moeda(totalVencido)}
            </p>
          </div>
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
                <th className="px-4 py-3 font-medium">Paciente</th>
                <th className="px-4 py-3 font-medium text-right">Em atraso</th>
                <th className="px-4 py-3 font-medium text-right">Total devido</th>
                <th className="px-4 py-3 font-medium">Atraso desde</th>
                <th className="px-4 py-3 font-medium">Último lembrete</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {carregando ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Carregando...
                  </td>
                </tr>
              ) : pacientes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Nenhum paciente em atraso.
                  </td>
                </tr>
              ) : (
                pacientes.map((p) => {
                  const atraso = diasDesde(p.vencimento_mais_antigo);
                  const semLembrete = diasDesde(p.ultimo_lembrete);
                  return (
                    <tr key={p.id} className="border-b border-slate-50">
                      <td className="px-4 py-3">
                        <Link
                          href={`/pacientes/${p.id}`}
                          className="font-medium text-blue-600 hover:text-blue-800"
                        >
                          {p.nome}
                        </Link>
                        <p className="text-xs text-slate-400">
                          {p.telefone ?? "sem telefone"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-800">
                        {moeda(p.total_vencido)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">
                        {moeda(p.total_devido)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {fmtData(p.vencimento_mais_antigo)}
                        {atraso !== null && atraso > 0 && (
                          <span className="text-xs text-slate-400">
                            {" "}
                            ({atraso} dias)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {p.ultimo_lembrete ? (
                          <>
                            {fmtData(p.ultimo_lembrete)}
                            <span className="text-xs text-slate-400">
                              {" "}
                              (há {semLembrete} dias)
                            </span>
                          </>
                        ) : (
                          <span className="text-xs font-medium text-amber-700 bg-amber-50 rounded-full px-2 py-0.5">
                            nunca enviado
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => setLembreteDe(p.id)}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium whitespace-nowrap"
                        >
                          Gerar lembrete
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {lembreteDe !== null && (
        <LembreteCobrancaDialog
          pacienteId={lembreteDe}
          onFechar={() => setLembreteDe(null)}
          onRegistrado={carregar}
        />
      )}
    </div>
  );
}
