"use client";

import { useEffect, useState } from "react";
import { odontoledgerApi } from "@/lib/api";

// Lembrete de cobrança (caso de uso da Fig. 1). O sistema monta o texto; o
// envio é feito pela equipe (copiar ou abrir no WhatsApp) e depois registrado,
// para ficar no histórico de cobrança do paciente.

interface Lembrete {
  paciente: { id: number; nome: string; telefone: string | null };
  texto: string;
  whatsapp_url: string | null;
  consentimento_comunicacao: boolean;
  total_vencido: number;
  total_a_vencer: number;
  lembretes_anteriores: {
    data_criacao: string;
    usuario_nome: string | null;
    dados_novos: { canal?: string } | null;
  }[];
}

const CANAIS = [
  { valor: "whatsapp", rotulo: "WhatsApp" },
  { valor: "telefone", rotulo: "Telefone" },
  { valor: "presencial", rotulo: "Presencial" },
  { valor: "email", rotulo: "E-mail" },
  { valor: "outro", rotulo: "Outro" },
];

const moeda = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    v,
  );

const dataHora = (d: string) =>
  new Date(d).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export function LembreteCobrancaDialog({
  pacienteId,
  onFechar,
  onRegistrado,
}: {
  pacienteId: number;
  onFechar: () => void;
  onRegistrado?: () => void;
}) {
  const [lembrete, setLembrete] = useState<Lembrete | null>(null);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [canal, setCanal] = useState("whatsapp");
  const [copiado, setCopiado] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [registrado, setRegistrado] = useState(false);

  useEffect(() => {
    odontoledgerApi.cobrancas
      .lembrete(pacienteId)
      .then((r) => {
        setLembrete(r.data);
        setTexto(r.data.texto);
        if (!r.data.whatsapp_url) setCanal("telefone");
      })
      .catch((err) =>
        setErro(err.response?.data?.erro ?? "Erro ao gerar o lembrete."),
      );
  }, [pacienteId]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setErro("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  };

  // O texto pode ter sido editado: o link usa o que está na caixa.
  const whatsappUrl =
    lembrete?.whatsapp_url &&
    lembrete.whatsapp_url.split("?")[0] + "?text=" + encodeURIComponent(texto);

  const registrar = async () => {
    setRegistrando(true);
    setErro(null);
    try {
      await odontoledgerApi.cobrancas.registrarEnvio(pacienteId, { canal });
      setRegistrado(true);
      onRegistrado?.();
    } catch (err: any) {
      setErro(err.response?.data?.erro ?? "Erro ao registrar o envio.");
    } finally {
      setRegistrando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-lembrete"
    >
      <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col">
        <div className="bg-linear-to-r from-amber-600 to-amber-500 px-6 py-4">
          <h3 id="titulo-lembrete" className="text-white font-semibold">
            Lembrete de cobrança
          </h3>
          {lembrete && (
            <p className="text-amber-100 text-sm">
              {lembrete.paciente.nome} · {moeda(lembrete.total_vencido)} em
              atraso
              {lembrete.total_a_vencer > 0 &&
                ` · ${moeda(lembrete.total_a_vencer)} a vencer`}
            </p>
          )}
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          {erro && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
              {erro}
            </p>
          )}
          {!lembrete && !erro && (
            <p className="text-sm text-slate-400">Gerando lembrete...</p>
          )}
          {lembrete && (
            <>
              {!lembrete.consentimento_comunicacao && (
                <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2">
                  O paciente não registrou consentimento para receber mensagens.
                  A cobrança de dívida tem base no contrato, mas prefira o
                  contato presencial ou por telefone e registre o consentimento
                  na ficha do paciente.
                </p>
              )}
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide">
                Mensagem (pode ser editada antes de enviar)
                <textarea
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  rows={12}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 normal-case tracking-normal font-normal"
                />
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={copiar}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
                >
                  {copiado ? "Copiado ✓" : "Copiar texto"}
                </button>
                {whatsappUrl ? (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm"
                  >
                    Abrir no WhatsApp
                  </a>
                ) : (
                  <span className="text-xs text-slate-500 self-center">
                    Sem celular válido no cadastro para abrir no WhatsApp.
                  </span>
                )}
              </div>

              {lembrete.lembretes_anteriores.length > 0 && (
                <div className="text-xs text-slate-500">
                  <p className="font-semibold mb-1">Lembretes anteriores</p>
                  <ul className="space-y-0.5">
                    {lembrete.lembretes_anteriores.map((l, i) => (
                      <li key={i}>
                        {dataHora(l.data_criacao)} ·{" "}
                        {l.dados_novos?.canal ?? "—"} ·{" "}
                        {l.usuario_nome ?? "usuário removido"}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-end gap-3">
          {lembrete && !registrado && (
            <>
              <label className="text-xs text-slate-500 flex items-center gap-2 mr-auto">
                Enviado por
                <select
                  value={canal}
                  onChange={(e) => setCanal(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white"
                >
                  {CANAIS.map((c) => (
                    <option key={c.valor} value={c.valor}>
                      {c.rotulo}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={registrar}
                disabled={registrando}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-sm font-medium disabled:opacity-50"
              >
                {registrando ? "Registrando..." : "Registrar envio"}
              </button>
            </>
          )}
          {registrado && (
            <span className="text-sm text-emerald-700 mr-auto">
              Envio registrado no histórico do paciente.
            </span>
          )}
          <button
            onClick={onFechar}
            className="px-4 py-2 text-slate-600 hover:text-slate-800 text-sm"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
