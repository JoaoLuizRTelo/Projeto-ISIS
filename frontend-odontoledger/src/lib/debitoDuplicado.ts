// Passo 6 da Fig. 3 do TCC: antes de gravar, o backend recusa o cadastro com
// 409 quando o paciente já tem débito pendente. A decisão volta na segunda
// requisição — somar ao existente (`aumentar`) ou registrar um débito à parte.

import axios from "axios";

export const CODIGO_DEBITO_DUPLICADO = "debito_pendente_existente";

export interface DebitoPendente {
  id: number;
  descricao: string;
  valor_total: number;
  saldo_devedor: number;
  data_vencimento: string;
  status: string;
}

export interface DebitoDuplicado {
  paciente_id: number;
  paciente_nome: string;
  debitos_pendentes: DebitoPendente[];
  /** `valorTotalDebito` da Fig. 4 — derivado de SUM(saldo_devedor). */
  valor_total_debito: number;
}

export type DecisaoDebitoDuplicado =
  | { somar_ao_debito_id: number }
  | { forcar_novo: true };

/** Devolve o payload do 409 de duplicidade, ou null se o erro for outro. */
export function extrairDebitoDuplicado(erro: unknown): DebitoDuplicado | null {
  if (!axios.isAxiosError(erro) || erro.response?.status !== 409) return null;
  const corpo = erro.response.data as {
    codigo?: string;
    detalhes?: DebitoDuplicado;
  };
  if (corpo?.codigo !== CODIGO_DEBITO_DUPLICADO || !corpo.detalhes) return null;
  return corpo.detalhes;
}
