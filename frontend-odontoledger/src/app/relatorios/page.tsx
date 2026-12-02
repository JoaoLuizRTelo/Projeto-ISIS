"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { odontoledgerApi } from "@/lib/api";
import { baixarCsv } from "@/lib/csv";
import { rotuloStatusDebito } from "@/lib/statusDebito";
import { usePermissoes } from "@/store/auth";

// Relatórios gerenciais: recebimentos e débitos, filtráveis por período,
// situação do débito, método de recebimento e tipo de procedimento.

type Aba = "recebimentos" | "debitos";

interface Opcao {
  id: number;
  nome: string;
}

interface Grupo {
  nome: string;
  quantidade: number;
  total: number;
}

interface LinhaRecebimento {
  id: number;
  data_pagamento: string;
  paciente_id: number;
  paciente_nome: string;
  valor_pagamento: number;
  forma_pagamento: string;
  origem: string;
  procedimento: string | null;
  is_permuta: boolean;
  recebido_por: string | null;
  observacoes: string | null;
}

interface LinhaDebito {
  id: number;
  data_criacao: string;
  data_vencimento: string;
  paciente_id: number;
  paciente_nome: string;
  descricao: string | null;
  procedimento: string | null;
  valor_total: number;
  saldo_devedor: number;
  status: string;
  em_atraso: boolean;
}

const ROTULO_ORIGEM: Record<string, string> = {
  debito: "Pagamento de débito",
  entrada: "Entrada de parcelamento",
  parcela: "Parcela",
  avulso: "Avulso",
};

const STATUS = ["aberto", "parcialmente_pago", "vencido", "parcelado", "pago"];

const moeda = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    v,
  );

const fmtData = (d: string) => {
  const [ano, mes, dia] = d.split("T")[0].split("-");
  return `${dia}/${mes}/${ano}`;
};

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const inicioDoMes = () => {
  const d = new Date();
  return iso(new Date(d.getFullYear(), d.getMonth(), 1));
};

const campo =
  "block mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white";

function Resumo({ titulo, grupos }: { titulo: string; grupos: Grupo[] }) {
  return (
    <div className="rounded-2xl bg-white border border-slate-100 shadow-sm p-4">
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
        {titulo}
      </p>
      {grupos.length === 0 ? (
        <p className="text-sm text-slate-400">—</p>
      ) : (
        <ul className="space-y-1 text-sm tabular-nums">
          {grupos.map((g) => (
            <li key={g.nome} className="flex justify-between gap-3">
              <span className="text-slate-600 truncate">
                {ROTULO_ORIGEM[g.nome] ?? rotuloStatusDebito(g.nome) ?? g.nome}{" "}
                <span className="text-slate-400">({g.quantidade})</span>
              </span>
              <span className="font-medium text-slate-800">{moeda(g.total)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function RelatoriosPage() {
  const { podeFinanceiro } = usePermissoes();
  const [aba, setAba] = useState<Aba>("recebimentos");
  const [formas, setFormas] = useState<Opcao[]>([]);
  const [procedimentos, setProcedimentos] = useState<Opcao[]>([]);
  const [filtros, setFiltros] = useState({
    inicio: inicioDoMes(),
    fim: iso(new Date()),
    forma_pagamento_id: "",
    procedimento_id: "",
    origem: "",
    status: "",
  });
  const [recebimentos, setRecebimentos] = useState<any>(null);
  const [debitos, setDebitos] = useState<any>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!podeFinanceiro) return;
    odontoledgerApi.pagamentos
      .listarFormas()
      .then((r) => setFormas(r.data.formas ?? r.data ?? []))
      .catch(() => {});
    odontoledgerApi.procedimentos
      .listar({ incluir_inativos: true })
      .then((r) => setProcedimentos(r.data.procedimentos ?? r.data ?? []))
      .catch(() => {});
  }, [podeFinanceiro]);

  const gerar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    const comuns = {
      inicio: filtros.inicio,
      fim: filtros.fim,
      procedimento_id: filtros.procedimento_id || undefined,
    };
    try {
      if (aba === "recebimentos") {
        const r = await odontoledgerApi.relatorios.recebimentos({
          ...comuns,
          forma_pagamento_id: filtros.forma_pagamento_id || undefined,
          origem: filtros.origem || undefined,
        });
        setRecebimentos(r.data);
      } else {
        const r = await odontoledgerApi.relatorios.debitos({
          ...comuns,
          status: filtros.status || undefined,
        });
        setDebitos(r.data);
      }
    } catch (err: any) {
      setErro(err.response?.data?.erro ?? "Erro ao gerar o relatório.");
    } finally {
      setCarregando(false);
    }
  }, [aba, filtros]);

  useEffect(() => {
    if (podeFinanceiro) gerar();
    // Regera ao trocar de aba; filtros só com o botão.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aba, podeFinanceiro]);

  if (!podeFinanceiro) {
    return (
      <div className="p-8 text-sm text-slate-500">
        Os relatórios financeiros são restritos ao administrador e à secretaria.
      </div>
    );
  }

  const exportar = () => {
    const sufixo = `${filtros.inicio}_a_${filtros.fim}`;
    if (aba === "recebimentos" && recebimentos) {
      baixarCsv(
        `recebimentos_${sufixo}.csv`,
        ["Data", "Paciente", "Valor", "Forma", "Origem", "Procedimento", "Permuta", "Recebido por"],
        (recebimentos.linhas as LinhaRecebimento[]).map((l) => [
          fmtData(l.data_pagamento),
          l.paciente_nome,
          l.valor_pagamento,
          l.forma_pagamento,
          ROTULO_ORIGEM[l.origem] ?? l.origem,
          l.procedimento,
          l.is_permuta,
          l.recebido_por,
        ]),
      );
    } else if (aba === "debitos" && debitos) {
      baixarCsv(
        `debitos_${sufixo}.csv`,
        ["Criado em", "Vencimento", "Paciente", "Descrição", "Procedimento", "Valor", "Saldo", "Situação"],
        (debitos.linhas as LinhaDebito[]).map((l) => [
          fmtData(l.data_criacao),
          fmtData(l.data_vencimento),
          l.paciente_nome,
          l.descricao,
          l.procedimento,
          l.valor_total,
          l.saldo_devedor,
          rotuloStatusDebito(l.status),
        ]),
      );
    }
  };

  const dados = aba === "recebimentos" ? recebimentos : debitos;

  return (
    <div className="min-h-screen px-4 sm:px-6 py-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Relatórios</h1>
            <p className="text-sm text-slate-500 mt-1">
              Recebimentos e débitos por período, com filtros.
            </p>
          </div>
          <div className="flex gap-1 rounded-xl bg-white border border-slate-200 p-1">
            {(["recebimentos", "debitos"] as Aba[]).map((a) => (
              <button
                key={a}
                onClick={() => setAba(a)}
                aria-pressed={aba === a}
                className={`px-4 py-1.5 rounded-lg text-sm font-medium ${
                  aba === a
                    ? "bg-slate-800 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {a === "recebimentos" ? "Recebimentos" : "Débitos"}
              </button>
            ))}
          </div>
        </header>

        {/* Filtros */}
        <div className="rounded-2xl bg-white border border-slate-100 shadow-sm p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end">
          <label className="text-xs text-slate-500">
            {aba === "debitos" ? "Criados de" : "De"}
            <input
              type="date"
              value={filtros.inicio}
              onChange={(e) => setFiltros({ ...filtros, inicio: e.target.value })}
              className={campo}
            />
          </label>
          <label className="text-xs text-slate-500">
            Até
            <input
              type="date"
              value={filtros.fim}
              onChange={(e) => setFiltros({ ...filtros, fim: e.target.value })}
              className={campo}
            />
          </label>
          <label className="text-xs text-slate-500">
            Procedimento
            <select
              value={filtros.procedimento_id}
              onChange={(e) =>
                setFiltros({ ...filtros, procedimento_id: e.target.value })
              }
              className={campo}
            >
              <option value="">Todos</option>
              {procedimentos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
          {aba === "recebimentos" ? (
            <>
              <label className="text-xs text-slate-500">
                Forma de pagamento
                <select
                  value={filtros.forma_pagamento_id}
                  onChange={(e) =>
                    setFiltros({ ...filtros, forma_pagamento_id: e.target.value })
                  }
                  className={campo}
                >
                  <option value="">Todas</option>
                  {formas.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-500">
                Origem
                <select
                  value={filtros.origem}
                  onChange={(e) => setFiltros({ ...filtros, origem: e.target.value })}
                  className={campo}
                >
                  <option value="">Todas</option>
                  {Object.entries(ROTULO_ORIGEM).map(([valor, rotulo]) => (
                    <option key={valor} value={valor}>
                      {rotulo}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <label className="text-xs text-slate-500 lg:col-span-2">
              Situação do débito
              <select
                value={filtros.status}
                onChange={(e) => setFiltros({ ...filtros, status: e.target.value })}
                className={campo}
              >
                <option value="">Todas</option>
                {STATUS.map((s) => (
                  <option key={s} value={s}>
                    {rotuloStatusDebito(s)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex gap-2">
            <button
              onClick={gerar}
              disabled={carregando}
              className="flex-1 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium disabled:opacity-50"
            >
              {carregando ? "Gerando..." : "Gerar"}
            </button>
            <button
              onClick={exportar}
              disabled={!dados || dados.linhas.length === 0}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              title="Exportar para planilha (CSV)"
            >
              CSV
            </button>
          </div>
        </div>

        {erro && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            {erro}
          </p>
        )}

        {dados && (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              {aba === "recebimentos" ? (
                <>
                  <div className="rounded-2xl bg-white border border-slate-100 shadow-sm p-4">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                      Total recebido
                    </p>
                    <p className="text-2xl font-bold text-slate-800 tabular-nums mt-2">
                      {moeda(dados.resumo.total)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {dados.resumo.quantidade} recebimento(s)
                    </p>
                  </div>
                  <Resumo titulo="Por forma de pagamento" grupos={dados.resumo.por_forma} />
                  <Resumo titulo="Por origem" grupos={dados.resumo.por_origem} />
                </>
              ) : (
                <>
                  <div className="rounded-2xl bg-white border border-slate-100 shadow-sm p-4">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                      Valor lançado
                    </p>
                    <p className="text-2xl font-bold text-slate-800 tabular-nums mt-2">
                      {moeda(dados.resumo.valor_total)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {dados.resumo.quantidade} débito(s) · saldo em aberto{" "}
                      {moeda(dados.resumo.saldo_devedor)}
                    </p>
                  </div>
                  <Resumo titulo="Por situação" grupos={dados.resumo.por_status} />
                  <Resumo
                    titulo="Por procedimento"
                    grupos={dados.resumo.por_procedimento}
                  />
                </>
              )}
            </div>

            <div className="rounded-2xl bg-white border border-slate-100 shadow-sm overflow-x-auto">
              {dados.linhas.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">
                  Nada encontrado com esses filtros.
                </p>
              ) : aba === "recebimentos" ? (
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="text-left text-xs text-slate-500 border-b bg-slate-50">
                      <th className="px-4 py-3 font-medium">Data</th>
                      <th className="px-4 py-3 font-medium">Paciente</th>
                      <th className="px-4 py-3 font-medium">Origem</th>
                      <th className="px-4 py-3 font-medium">Procedimento</th>
                      <th className="px-4 py-3 font-medium">Forma</th>
                      <th className="px-4 py-3 font-medium text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(dados.linhas as LinhaRecebimento[]).map((l) => (
                      <tr key={l.id} className="border-b border-slate-50">
                        <td className="px-4 py-2.5">{fmtData(l.data_pagamento)}</td>
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/pacientes/${l.paciente_id}`}
                            className="text-blue-600 hover:text-blue-800"
                          >
                            {l.paciente_nome}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {ROTULO_ORIGEM[l.origem] ?? l.origem}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {l.procedimento ?? "—"}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {l.forma_pagamento}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium">
                          {moeda(l.valor_pagamento)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="text-left text-xs text-slate-500 border-b bg-slate-50">
                      <th className="px-4 py-3 font-medium">Criado em</th>
                      <th className="px-4 py-3 font-medium">Paciente</th>
                      <th className="px-4 py-3 font-medium">Descrição</th>
                      <th className="px-4 py-3 font-medium">Vencimento</th>
                      <th className="px-4 py-3 font-medium">Situação</th>
                      <th className="px-4 py-3 font-medium text-right">Valor</th>
                      <th className="px-4 py-3 font-medium text-right">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(dados.linhas as LinhaDebito[]).map((l) => (
                      <tr key={l.id} className="border-b border-slate-50">
                        <td className="px-4 py-2.5">{fmtData(l.data_criacao)}</td>
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/pacientes/${l.paciente_id}`}
                            className="text-blue-600 hover:text-blue-800"
                          >
                            {l.paciente_nome}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {l.procedimento ?? l.descricao ?? "—"}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {fmtData(l.data_vencimento)}
                          {l.em_atraso && (
                            <span className="ml-2 text-xs text-red-700 bg-red-50 rounded-full px-2 py-0.5">
                              em atraso
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {rotuloStatusDebito(l.status)}
                        </td>
                        <td className="px-4 py-2.5 text-right">{moeda(l.valor_total)}</td>
                        <td className="px-4 py-2.5 text-right font-medium">
                          {moeda(l.saldo_devedor)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
