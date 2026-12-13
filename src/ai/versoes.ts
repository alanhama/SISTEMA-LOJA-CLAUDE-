/**
 * Versões de modelos: reconhece quando o provedor lança uma versão nova do mesmo modelo
 * (claude-opus-5-5 → claude-opus-5-6, gpt-5.1 → gpt-5.2, gemini-2.5-flash → gemini-3-flash).
 * Modelos de teste (preview, experimental, beta, datados…) nunca entram na troca automática.
 */

const INSTAVEL = /(preview|experimental|\bexp\b|-exp-|beta|alpha|nightly|latest|test|\d{8}|\d{4}-\d{2}-\d{2}|realtime|audio|tts|transcribe|whisper|embed|moderation|image|dall-e|search|guard)/i;

/** Família e número de versão do modelo, ou null quando não dá para comparar com segurança. */
export function versaoModelo(id: string): { familia: string; versao: number[] } | null {
  const s = id.toLowerCase().trim();
  if (!s || INSTAVEL.test(s)) return null;
  const versao: number[] = [];
  const marcado = s.replace(/(^|[-._/:])(\d+)(?=$|[-._/:])/g, (_m, sep: string, n: string) => {
    versao.push(Number(n));
    return `${sep}#`;
  });
  if (!versao.length) return null;
  return { familia: marcado.replace(/#(?:[-.]#)+/g, '#'), versao };
}

export function compararVersao(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** A versão mais nova do mesmo modelo que está na lista (ou null se o atual já é o mais novo). */
export function versaoMaisNova(atual: string, lista: string[]): string | null {
  const a = versaoModelo(atual);
  if (!a) return null;
  let melhor: { id: string; versao: number[] } | null = null;
  for (const id of lista) {
    if (id === atual) continue;
    const v = versaoModelo(id);
    if (!v || v.familia !== a.familia || compararVersao(v.versao, a.versao) <= 0) continue;
    if (!melhor || compararVersao(v.versao, melhor.versao) > 0) melhor = { id, versao: v.versao };
  }
  return melhor?.id ?? null;
}

/** Modelos que apareceram desde a última lista (vazio na primeira vez). */
export function modelosNovos(antes: string[] | undefined, depois: string[]): string[] {
  if (!antes?.length) return [];
  const velhos = new Set(antes);
  return depois.filter((m) => !velhos.has(m));
}

/** Modelo leve da lista para uma medição rápida do limite (gasta quase nada). */
export function modeloLeve(lista: string[]): string | undefined {
  const estaveis = lista.filter((m) => !INSTAVEL.test(m));
  return estaveis.find((m) => /haiku|mini|flash|lite|small|nano|8b|instant/i.test(m)) || estaveis[0] || lista[0];
}
