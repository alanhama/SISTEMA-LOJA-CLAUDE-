import { hexToRgb, mix } from './format';
import type { ModoEfeitos, TemaVisual } from './types';

type RGB = [number, number, number];

const rgbStr = (c: RGB) => c.join(' ');

/** Luminância relativa (WCAG 2.x). */
export function luminance([r, g, b]: RGB) {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

export function contrastRatio(a: RGB, b: RGB) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const SURFACE_LIGHT: RGB = [255, 255, 255];
export const CANVAS_LIGHT: RGB = [245, 245, 247];
export const SURFACE_DARK: RGB = [0, 0, 0];
export const CANVAS_DARK: RGB = [0, 0, 0];
const SURFACE2_LIGHT: RGB = [242, 242, 247];
const SURFACE2_DARK: RGB = [22, 22, 24];
const WHITE: RGB = [255, 255, 255];
const NEAR_BLACK: RGB = [17, 17, 19];

/**
 * Deriva todos os tons da marca a partir de qualquer cor escolhida pelo lojista,
 * garantindo legibilidade: texto sobre a cor (fg) e a cor usada como texto (ink)
 * sempre com contraste >= 4.5:1 (WCAG AA).
 */
export function brandTokens(hex: string, dark: boolean) {
  let rgb: RGB;
  try {
    rgb = hexToRgb(hex || '#0071e3');
  } catch {
    rgb = [0, 113, 227];
  }
  const fg = contrastRatio(WHITE, rgb) >= contrastRatio(NEAR_BLACK, rgb) ? WHITE : NEAR_BLACK;
  // tons médios (nem branco nem preto atingem 4.5:1): ajusta levemente o preenchimento
  const base = rgb;
  for (let i = 1; i <= 20 && contrastRatio(fg, rgb) < 4.5; i++) rgb = mix(base, fg === WHITE ? 0 : 255, i * 0.03);
  // cor da marca usada como texto: escurece (claro) ou clareia (escuro) até ficar legível,
  // inclusive sobre os fundos tingidos com a própria marca (chips, botões "tinted", seleções)
  const planos = dark ? [SURFACE_DARK, CANVAS_DARK, SURFACE2_DARK] : [SURFACE_LIGHT, CANVAS_LIGHT, SURFACE2_LIGHT];
  const tinta = (fundo: RGB, a: number) => fundo.map((v, i) => Math.round(rgb[i] * a + v * (1 - a))) as RGB;
  const surfaces = [...planos, ...planos.map((f) => tinta(f, 0.15))];
  let ink = base;
  for (let i = 1; i <= 20 && surfaces.some((s) => contrastRatio(ink, s) < 4.6); i++) ink = mix(base, dark ? 255 : 0, i * 0.04);
  return {
    brand: rgb,
    fg,
    ink,
    b50: mix(rgb, dark ? 0 : 255, 0.9),
    b100: mix(rgb, dark ? 0 : 255, 0.8),
    b600: mix(rgb, 0, 0.1),
    b700: mix(rgb, 0, 0.24),
  };
}

let mql: MediaQueryList | null = null;
let current: { cor: string; tema: TemaVisual } = { cor: '#0071e3', tema: 'light' };

function render() {
  const root = document.documentElement;
  const dark = current.tema === 'dark' || (current.tema === 'system' && !!mql?.matches);
  const t = brandTokens(current.cor, dark);
  root.classList.toggle('dark', dark);
  root.style.setProperty('--brand', rgbStr(t.brand));
  root.style.setProperty('--brand-fg', rgbStr(t.fg));
  root.style.setProperty('--brand-ink', rgbStr(t.ink));
  root.style.setProperty('--brand-50', rgbStr(t.b50));
  root.style.setProperty('--brand-100', rgbStr(t.b100));
  root.style.setProperty('--brand-600', rgbStr(t.b600));
  root.style.setProperty('--brand-700', rgbStr(t.b700));
}

/** Aplica a cor da marca (white-label) e o tema claro/escuro/automático em toda a interface. */
export function applyTheme(corPrimaria: string, tema: TemaVisual) {
  current = { cor: corPrimaria, tema };
  if (!mql && typeof window !== 'undefined' && window.matchMedia) {
    mql = window.matchMedia('(prefers-color-scheme: dark)');
    mql.addEventListener?.('change', render);
  }
  render();
}

/** O computador é modesto? (poucos núcleos ou pouca memória) */
export function computadorModesto() {
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.hardwareConcurrency || 8) <= 4 || (n.deviceMemory || 8) <= 4;
}

/**
 * Modo de efeitos: "leve" desliga desfoques (backdrop-filter), a cascata e os movimentos de escala,
 * mantendo apenas transições curtas de opacidade — roda liso em qualquer PC.
 */
export function aplicarEfeitos(modo: ModoEfeitos = 'auto') {
  const leve = modo === 'leve' || (modo === 'auto' && computadorModesto());
  document.documentElement.classList.toggle('fx-leve', leve);
  return leve;
}

/**
 * Troca claro/escuro com revelação circular a partir do ponto clicado (View Transitions),
 * como a troca de aparência do macOS/iOS. Sem suporte ou com "reduzir movimento", troca direto.
 */
export function trocarTemaAnimado(corPrimaria: string, tema: TemaVisual, origem: { x: number; y: number } | null, salvar: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduzir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const aplicar = () => {
    applyTheme(corPrimaria, tema);
    salvar();
  };
  if (!doc.startViewTransition || reduzir) return aplicar();
  const raiz = document.documentElement;
  raiz.style.setProperty('--vt-x', `${origem?.x ?? window.innerWidth - 60}px`);
  raiz.style.setProperty('--vt-y', `${origem?.y ?? 30}px`);
  doc.startViewTransition(aplicar);
}

/** Cor de texto legível sobre a cor informada. */
export function contrastOn(hex: string) {
  let rgb: RGB;
  try {
    rgb = hexToRgb(hex);
  } catch {
    return '#ffffff';
  }
  return contrastRatio(WHITE, rgb) >= contrastRatio(NEAR_BLACK, rgb) ? '#ffffff' : '#111113';
}

export const PALETA_SUGERIDA = ['#0071e3', '#5856d6', '#8944ab', '#d6246e', '#d70015', '#c93400', '#ffcc00', '#248a3d', '#0071a4', '#1d1d1f'];
