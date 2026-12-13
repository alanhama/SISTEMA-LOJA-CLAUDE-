/**
 * Licenciamento simples para revenda do software (white-label).
 * A chave é derivada do CNPJ/CPF do comprador + segredo do fornecedor.
 * Gere chaves com: npm run licenca -- <CNPJ ou CPF>
 *
 * IMPORTANTE: troque o SEGREDO abaixo (e em tools/gerar-licenca.mjs) antes de vender.
 */
export const SEGREDO = 'TROQUE-ESTE-SEGREDO-ANTES-DE-VENDER';
export const DIAS_TESTE = 30;

function sha256(ascii: string): string {
  const rightRotate = (v: number, a: number) => (v >>> a) | (v << (32 - a));
  const bytes = new TextEncoder().encode(ascii);
  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;
  const isComposite: Record<number, number> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (Math.pow(candidate, 0.5) * 2 ** 32) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * 2 ** 32) | 0;
    }
  }
  const h = hash.slice(0, 8);
  const l = bytes.length * 8;
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 4, l >>> 0);
  dv.setUint32(padded.length - 8, Math.floor(l / 2 ** 32));
  for (let j = 0; j < padded.length; j += 64) {
    const w: number[] = [];
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(j + i * 4);
    const old = h.slice();
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      if (i >= 16)
        w[i] = (w[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0;
      const [a, b, c, d, e, f, g, hh] = h;
      const t1 = hh + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) + ((e & f) ^ (~e & g)) + k[i] + w[i];
      const t2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
      h.splice(0, 8, (t1 + t2) | 0, a, b, c, (d + t1) | 0, e, f, g);
    }
    for (let i = 0; i < 8; i++) h[i] = (h[i] + old[i]) | 0;
  }
  return h.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function gerarChave(documento: string) {
  const doc = documento.replace(/\D/g, '');
  const hex = sha256(`${doc}|${SEGREDO}`);
  let out = '';
  for (let i = 0; i < 20; i++) out += ALFABETO[parseInt(hex.slice(i * 2, i * 2 + 2), 16) % ALFABETO.length];
  return `CTP-${out.match(/.{5}/g)!.join('-')}`;
}

export function validarChave(documento: string, chave: string) {
  if (!documento.replace(/\D/g, '') || !chave) return false;
  return gerarChave(documento) === chave.trim().toUpperCase();
}

export function statusLicenca(documento: string, chave: string, instaladoEm: string) {
  if (validarChave(documento, chave)) return { ativa: true, diasRestantes: Infinity, expirada: false };
  const dias = DIAS_TESTE - Math.floor((Date.now() - new Date(instaladoEm).getTime()) / 86400000);
  return { ativa: false, diasRestantes: Math.max(0, dias), expirada: dias <= 0 };
}
