// Downloads autenticados (contrato em PDF, exportações). Um <a href> comum não
// serve: a API exige o cabeçalho Authorization, então o arquivo vem por axios
// como Blob e é aberto por uma URL local.

/** Extrai o nome do arquivo do Content-Disposition (filename* ou filename). */
export function nomeDoArquivo(
  contentDisposition: string | undefined,
  padrao: string,
): string {
  if (!contentDisposition) return padrao;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition);
  if (utf8) return decodeURIComponent(utf8[1]);
  const simples = /filename="?([^";]+)"?/i.exec(contentDisposition);
  return simples ? simples[1] : padrao;
}

/**
 * Abre uma aba em branco. Precisa ser chamada direto no clique — depois de um
 * `await` o bloqueador de pop-ups do navegador barra o `window.open`.
 */
export function abrirJanelaDeEspera(mensagem: string): Window | null {
  const janela = window.open("", "_blank");
  if (janela) {
    janela.document.title = mensagem;
    janela.document.body.innerHTML = `<p style="font-family:system-ui,sans-serif;color:#475569;padding:24px">${mensagem}</p>`;
  }
  return janela;
}

/**
 * Mostra o arquivo na aba recebida; sem aba (pop-up bloqueado ou download
 * direto), baixa com o nome informado.
 */
export function abrirBlob(
  blob: Blob,
  nomeArquivo: string,
  janela?: Window | null,
): void {
  const url = URL.createObjectURL(blob);
  if (janela && !janela.closed) {
    janela.location.href = url;
  } else {
    const link = document.createElement("a");
    link.href = url;
    link.download = nomeArquivo;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
  // A aba nova ainda precisa ler a URL; libera só depois.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Mensagem de erro de uma requisição com `responseType: "blob"` — nesse caso o
 * corpo JSON do erro (`{ erro }`) também chega como Blob.
 */
export async function mensagemDeErro(
  err: unknown,
  padrao: string,
): Promise<string> {
  const dados = (err as { response?: { data?: unknown } })?.response?.data;
  if (dados instanceof Blob) {
    try {
      const json = JSON.parse(await dados.text());
      return json?.erro ?? padrao;
    } catch {
      return padrao;
    }
  }
  return (dados as { erro?: string } | undefined)?.erro ?? padrao;
}
