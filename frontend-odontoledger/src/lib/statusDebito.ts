// Estados do enum `status_debito` do banco. As telas usavam "pendente" e
// "cancelado", que não existem no enum.

export type StatusDebito =
  | "aberto"
  | "parcialmente_pago"
  | "vencido"
  | "pago"
  | "parcelado";

export const ROTULO_STATUS_DEBITO: Record<StatusDebito, string> = {
  aberto: "Em aberto",
  parcialmente_pago: "Parcialmente pago",
  vencido: "Vencido",
  pago: "Pago",
  parcelado: "Parcelado",
};

export const BADGE_STATUS_DEBITO: Record<StatusDebito, string> = {
  aberto: "bg-yellow-100 text-yellow-800",
  parcialmente_pago: "bg-amber-100 text-amber-800",
  vencido: "bg-red-100 text-red-700",
  pago: "bg-green-100 text-green-700",
  parcelado: "bg-emerald-100 text-emerald-800",
};

/** Estados que a edição manual pode definir (`parcelado` só via parcelamento). */
export const STATUS_DEBITO_EDITAVEIS: StatusDebito[] = [
  "aberto",
  "parcialmente_pago",
  "vencido",
  "pago",
];

export function rotuloStatusDebito(status: string): string {
  return ROTULO_STATUS_DEBITO[status as StatusDebito] ?? status;
}

export function badgeStatusDebito(status: string): string {
  return (
    BADGE_STATUS_DEBITO[status as StatusDebito] ?? "bg-slate-100 text-slate-600"
  );
}

/** Débito com saldo em aberto — pode receber pagamento ou ser parcelado. */
export function debitoPendente(d: {
  status: string;
  saldo_devedor: number;
}): boolean {
  return (
    ["aberto", "parcialmente_pago", "vencido"].includes(d.status) &&
    Number(d.saldo_devedor) > 0
  );
}
