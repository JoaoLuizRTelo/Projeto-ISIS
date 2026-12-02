"use client";

import { useCallback, useEffect, useState } from "react";
import { odontoledgerApi } from "@/lib/api";
import { abrirBlob, mensagemDeErro, nomeDoArquivo } from "@/lib/download";
import { usePermissoes } from "@/store/auth";

// Privacidade e LGPD do paciente: consentimentos por finalidade, exportação
// dos dados (art. 18, II e V), inativação e anonimização (art. 18, VI).

interface Finalidade {
  descricao: string;
  concedido: boolean;
  registrado: boolean;
  data_registro: string | null;
  registrado_por_nome: string | null;
}

interface Props {
  pacienteId: number;
  ativo: boolean;
  anonimizado: boolean;
  motivoInativacao: string | null;
  onAtualizado: () => void;
}

const dataHora = (d: string) =>
  new Date(d).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export function PrivacidadePacienteSecao({
  pacienteId,
  ativo,
  anonimizado,
  motivoInativacao,
  onAtualizado,
}: Props) {
  const { perfil, isAdmin } = usePermissoes();
  const podeExportar = perfil === "admin" || perfil === "dentista";
  const [finalidades, setFinalidades] = useState<Record<string, Finalidade>>({});
  const [versao, setVersao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [inativando, setInativando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [confirmandoAnonimizacao, setConfirmandoAnonimizacao] = useState(false);

  const carregar = useCallback(() => {
    odontoledgerApi.pacientes
      .consentimentos(pacienteId)
      .then((r) => {
        setFinalidades(r.data.finalidades);
        setVersao(r.data.versao_termo);
      })
      .catch(() => setErro("Não foi possível carregar os consentimentos."));
  }, [pacienteId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const executar = async (chave: string, acao: () => Promise<unknown>, ok: string) => {
    setOcupado(chave);
    setErro(null);
    setAviso(null);
    try {
      await acao();
      setAviso(ok);
    } catch (err: any) {
      setErro(await mensagemDeErro(err, "Não foi possível concluir a operação."));
    } finally {
      setOcupado(null);
    }
  };

  const alternarConsentimento = (finalidade: string, concedido: boolean) =>
    executar(
      finalidade,
      async () => {
        await odontoledgerApi.pacientes.registrarConsentimento(pacienteId, {
          finalidade,
          concedido,
        });
        carregar();
      },
      concedido ? "Consentimento registrado." : "Revogação registrada.",
    );

  const exportar = () =>
    executar(
      "exportar",
      async () => {
        const r = await odontoledgerApi.pacientes.exportar(pacienteId);
        abrirBlob(
          r.data,
          nomeDoArquivo(
            r.headers["content-disposition"],
            `dados_paciente_${pacienteId}.json`,
          ),
        );
      },
      "Arquivo gerado. A exportação ficou registrada na auditoria.",
    );

  const inativar = () =>
    executar(
      "inativar",
      async () => {
        await odontoledgerApi.pacientes.inativar(pacienteId, motivo);
        setInativando(false);
        setMotivo("");
        onAtualizado();
      },
      "Paciente inativado.",
    );

  const reativar = () =>
    executar(
      "reativar",
      async () => {
        await odontoledgerApi.pacientes.reativar(pacienteId);
        onAtualizado();
      },
      "Paciente reativado.",
    );

  const anonimizar = () =>
    executar(
      "anonimizar",
      async () => {
        await odontoledgerApi.pacientes.anonimizar(pacienteId);
        setConfirmandoAnonimizacao(false);
        onAtualizado();
      },
      "Dados identificadores apagados.",
    );

  const botao =
    "px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50";

  return (
    <section className="bg-white rounded-xl shadow p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide">
          Privacidade e LGPD
        </h2>
        {versao && (
          <span className="text-xs text-slate-400">Termo versão {versao}</span>
        )}
      </div>

      {erro && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
          {erro}
        </p>
      )}
      {aviso && (
        <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2">
          {aviso}
        </p>
      )}

      {/* Consentimentos */}
      {!anonimizado && (
        <div>
          <p className="text-xs text-slate-500 mb-2">
            O atendimento e o prontuário não dependem de consentimento (tutela
            da saúde, art. 11, II, f). As finalidades abaixo, sim.
          </p>
          <ul className="divide-y divide-slate-100">
            {Object.entries(finalidades).map(([chave, f]) => (
              <li key={chave} className="py-2.5 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm text-slate-800">{f.descricao}</p>
                  <p className="text-xs text-slate-400">
                    {f.registrado && f.data_registro
                      ? `${f.concedido ? "Concedido" : "Revogado"} em ${dataHora(f.data_registro)}${f.registrado_por_nome ? ` por ${f.registrado_por_nome}` : ""}`
                      : "Nunca registrado"}
                  </p>
                </div>
                <button
                  onClick={() => alternarConsentimento(chave, !f.concedido)}
                  disabled={ocupado === chave}
                  role="switch"
                  aria-checked={f.concedido}
                  aria-label={f.descricao}
                  className={`shrink-0 relative w-11 h-6 rounded-full transition-colors disabled:opacity-50 ${
                    f.concedido ? "bg-emerald-600" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      f.concedido ? "translate-x-5" : ""
                    }`}
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Direitos do titular */}
      <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
        {podeExportar && (
          <button
            onClick={exportar}
            disabled={ocupado === "exportar"}
            className={`${botao} border-slate-300 text-slate-700 hover:bg-slate-50 mt-3`}
          >
            {ocupado === "exportar" ? "Gerando..." : "Exportar dados (JSON)"}
          </button>
        )}
        {!anonimizado &&
          (ativo ? (
            <button
              onClick={() => setInativando((v) => !v)}
              className={`${botao} border-amber-300 text-amber-800 hover:bg-amber-50 mt-3`}
            >
              Inativar cadastro
            </button>
          ) : (
            <button
              onClick={reativar}
              disabled={ocupado === "reativar"}
              className={`${botao} border-emerald-300 text-emerald-800 hover:bg-emerald-50 mt-3`}
            >
              Reativar cadastro
            </button>
          ))}
        {isAdmin && !anonimizado && (
          <button
            onClick={() => setConfirmandoAnonimizacao(true)}
            className={`${botao} border-red-300 text-red-700 hover:bg-red-50 mt-3`}
          >
            Anonimizar (pedido de exclusão)
          </button>
        )}
      </div>

      {!ativo && motivoInativacao && !anonimizado && (
        <p className="text-xs text-slate-500">
          Motivo da inativação: {motivoInativacao}
        </p>
      )}

      {inativando && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
          <label className="block text-xs text-amber-900">
            Motivo da inativação
            <input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: mudou de cidade"
              className="mt-1 block w-full rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-sm"
            />
          </label>
          <p className="text-xs text-amber-900">
            O cadastro some das listas, mas prontuário e financeiro continuam
            guardados. Débitos em aberto continuam em cobrança.
          </p>
          <div className="flex gap-2">
            <button
              onClick={inativar}
              disabled={!motivo.trim() || ocupado === "inativar"}
              className={`${botao} border-amber-600 bg-amber-600 text-white hover:bg-amber-700`}
            >
              Confirmar inativação
            </button>
            <button
              onClick={() => setInativando(false)}
              className={`${botao} border-transparent text-slate-600`}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {confirmandoAnonimizacao && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
          <p className="text-sm text-red-900 font-medium">
            Apagar nome, CPF, contatos e endereço deste paciente?
          </p>
          <p className="text-xs text-red-900">
            Não pode ser desfeito. Só é permitido sem prontuário (guarda
            obrigatória de 20 anos, Lei 13.787/2018) e sem pendência
            financeira. Os pagamentos continuam no caixa, sem identificação.
          </p>
          <div className="flex gap-2">
            <button
              onClick={anonimizar}
              disabled={ocupado === "anonimizar"}
              className={`${botao} border-red-600 bg-red-600 text-white hover:bg-red-700`}
            >
              {ocupado === "anonimizar" ? "Anonimizando..." : "Anonimizar"}
            </button>
            <button
              onClick={() => setConfirmandoAnonimizacao(false)}
              className={`${botao} border-transparent text-slate-600`}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
