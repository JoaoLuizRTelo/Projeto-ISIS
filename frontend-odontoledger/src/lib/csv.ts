// Exportação CSV dos relatórios. Separador ";" e vírgula decimal porque é o
// que o Excel em pt-BR espera; o BOM faz o Excel ler os acentos em UTF-8.

type Celula = string | number | boolean | null | undefined;

function escapar(valor: Celula): string {
  if (valor === null || valor === undefined) return "";
  const texto =
    typeof valor === "number"
      ? valor.toFixed(2).replace(".", ",")
      : typeof valor === "boolean"
        ? valor
          ? "sim"
          : "não"
        : valor;
  return /[;"\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

export function baixarCsv(
  nomeArquivo: string,
  cabecalho: string[],
  linhas: Celula[][],
): void {
  const conteudo = [cabecalho, ...linhas]
    .map((linha) => linha.map(escapar).join(";"))
    .join("\r\n");
  const blob = new Blob(["\uFEFF" + conteudo], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
