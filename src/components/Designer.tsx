import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  ArrowDownToLine, ArrowUpToLine, Barcode, Bold, BoxSelect, Braces, Copy, Eye, EyeOff, Image, Italic, KeyRound, Minus, MousePointer2, Move, Plus, Printer, QrCode,
  RectangleHorizontal, RectangleVertical, Redo2, RotateCcw, Scaling, Square, Trash2, Type, Underline, Undo2, ZoomIn, ZoomOut,
} from 'lucide-react';
import type { Alinhamento, DocModelo, ElementoModelo, ModeloImpressao, OS, TipoElemento } from '../lib/types';
import { useStore } from '../lib/store';
import { uid } from '../lib/format';
import { previsaoEm } from '../lib/prazo';
import { paginaDe, imprimir } from '../print/engine';
import * as T from '../print/templates';
import { CSS_MODELO, FONTES, VARIAVEIS, ajustarNoDOM, dadosDaOS, estiloElemento, htmlElemento, linhaVertical, modeloPadrao, novoElemento, recursosDaOS, rotacaoEfetiva, type Recursos } from '../print/modelo';
import { BotoesAlinhamento } from './EditorImpressao';
import { Toggle, confirmDialog, cx, toast } from './ui';

/**
 * Editor livre de impressão, como um editor de imagem: cada linha/elemento é uma caixa que se arrasta,
 * redimensiona pelas alças e muda de letra, tamanho, negrito, alinhamento e texto. Salva sozinho.
 */

const PX_MM = 96 / 25.4;
const passo = (v: number) => Math.round(v * 2) / 2; // grade de 0,5 mm
const arred = (v: number) => +v.toFixed(1);

const NOME_DOC: Record<DocModelo, string> = { etiqueta: 'Etiqueta da OS', garantia: 'Termo de garantia', os: 'Ordem de serviço' };

const TIPOS: { tipo: TipoElemento; rotulo: string; icon: typeof Type }[] = [
  { tipo: 'texto', rotulo: 'Texto', icon: Type },
  { tipo: 'senha', rotulo: 'Senha', icon: KeyRound },
  { tipo: 'codigoBarras', rotulo: 'Código de barras', icon: Barcode },
  { tipo: 'qrcode', rotulo: 'QR Code', icon: QrCode },
  { tipo: 'logo', rotulo: 'Logo', icon: Image },
  { tipo: 'linha', rotulo: 'Linha', icon: Minus },
  { tipo: 'caixa', rotulo: 'Caixa', icon: Square },
];
const ICONE: Record<TipoElemento, typeof Type> = Object.fromEntries(TIPOS.map((t) => [t.tipo, t.icon])) as Record<TipoElemento, typeof Type>;

/** "left:1mm;top:2mm" → objeto de estilo do React. */
function estiloReact(css: string): CSSProperties {
  const out: Record<string, string> = {};
  for (const parte of css.split(';')) {
    const i = parte.indexOf(':');
    if (i < 0) continue;
    const k = parte.slice(0, i).trim().replace(/-([a-z])/g, (_m, l: string) => l.toUpperCase());
    out[k] = parte.slice(i + 1).trim();
  }
  return out as CSSProperties;
}

/** OS para a prévia: a mais recente, ou um exemplo completo. */
function osDeExemplo(ordens: OS[]): OS {
  const ultima = [...ordens].sort((a, b) => b.criadaEm.localeCompare(a.criadaEm))[0];
  if (ultima) return ultima;
  const agora = new Date().toISOString();
  return {
    id: 'exemplo', numero: 1024, clienteId: 'cliente-exemplo', criadaEm: agora, atualizadaEm: agora, previsao: previsaoEm(120), status: 'aberta', prioridade: 'normal',
    aparelho: { tipo: 'celular', marca: 'Apple', modelo: 'iPhone 12', cor: 'Azul', imei: '356789123456780', serial: '', senhaTipo: 'pin', senha: '1234', padrao: [], acessorios: 'Capinha', estado: 'Riscos leves' },
    defeito: 'Tela quebrada, touch falhando', laudo: '', checklist: {}, itens: [{ id: 'i', tipo: 'peca', descricao: 'Troca de tela', qtd: 1, preco: 389, custo: 0, qualidade: 'OLED' }],
    desconto: 0, sinal: 0, pagamentos: [], garantiaDias: 90, historico: [], fotos: [], observacoes: '',
  } as unknown as OS;
}

type Arrasto = {
  modo: string; // 'mover' | 'laco' | direção da alça (n, s, e, w, ne…)
  x0: number;
  y0: number;
  origs: ElementoModelo[];
  inicioMm?: { x: number; y: number };
  somar?: boolean;
  clicado?: string;
};
type Guia = { eixo: 'x' | 'y'; pos: number };
type Giro = 0 | 90 | 180 | 270;

/** Caixa que envolve vários elementos. */
const caixaDe = (els: ElementoModelo[]) => {
  const x = Math.min(...els.map((e) => e.x));
  const y = Math.min(...els.map((e) => e.y));
  return { x, y, w: Math.max(...els.map((e) => e.x + e.w)) - x, h: Math.max(...els.map((e) => e.y + e.h)) - y };
};
const mmTxt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export function Designer({ doc }: { doc: DocModelo }) {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const ordens = useStore((s) => s.ordens);
  const clientes = useStore((s) => s.clientes);
  const usuarios = useStore((s) => s.usuarios);
  const impressoras = useStore((s) => s.impressoras);

  // papel: o da impressora configurada para o documento (etiqueta) ou A4
  const imp = impressoras.find((i) => i.ativa && i.documentos.includes(doc) && (doc === 'etiqueta' ? i.tipo === 'etiqueta' : i.tipo === 'a4'));
  const pg = paginaDe(imp, doc === 'etiqueta' ? 'etiqueta' : 'a4');
  const papelW = pg.widthMm;
  const papelH = pg.heightMm || (doc === 'etiqueta' ? 30 : 297);
  const salvo = settings.modelos?.[doc];
  // etiqueta nova começa deitada (horizontal); na impressão gira sozinha se o papel estiver em pé
  const modelo = useMemo(
    () => salvo || (doc === 'etiqueta' ? modeloPadrao(doc, Math.max(papelW, papelH), Math.min(papelW, papelH)) : modeloPadrao(doc)),
    [salvo, doc, papelW, papelH],
  );
  const W = modelo.larguraMm;
  const H = modelo.alturaMm;
  const horizontal = W >= H;

  /* ------------------------------ histórico e gravação ------------------------------ */
  const passado = useRef<ModeloImpressao[]>([]);
  const futuro = useRef<ModeloImpressao[]>([]);
  const ultimaChave = useRef<{ chave: string; t: number } | null>(null);
  const [, setVersao] = useState(0);

  const gravar = useCallback(
    (novo: ModeloImpressao) => setSettings((s) => ({ ...s, modelos: { ...(s.modelos || {}), [doc]: novo } })),
    [setSettings, doc],
  );
  /** Aplica uma mudança. "chave" junta digitações seguidas no mesmo campo num só passo do desfazer. */
  const aplicar = (novo: ModeloImpressao, chave?: string) => {
    const agora = Date.now();
    const junta = chave && ultimaChave.current?.chave === chave && agora - ultimaChave.current.t < 1500;
    if (!junta) {
      passado.current = [...passado.current.slice(-79), modelo];
      futuro.current = [];
    }
    ultimaChave.current = chave ? { chave, t: agora } : null;
    // ao mexer no modelo A4 pela primeira vez, ele passa a valer na impressão em folha
    gravar(doc !== 'etiqueta' && !salvo ? { ...novo, ativo: true } : novo);
    setVersao((v) => v + 1);
  };
  const desfazer = () => {
    const ant = passado.current.pop();
    if (!ant) return;
    futuro.current.push(modelo);
    ultimaChave.current = null;
    gravar(ant);
    setVersao((v) => v + 1);
  };
  const refazer = () => {
    const prox = futuro.current.pop();
    if (!prox) return;
    passado.current.push(modelo);
    ultimaChave.current = null;
    gravar(prox);
    setVersao((v) => v + 1);
  };

  /* ------------------------------------ seleção ------------------------------------ */
  const [selIds, setSelIds] = useState<string[]>([]);
  const [temp, setTemp] = useState<Record<string, ElementoModelo> | null>(null); // itens sendo arrastados (ainda não gravados)
  const [guias, setGuias] = useState<Guia[]>([]);
  const [laco, setLaco] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [contornos, setContornos] = useState(true);
  // espelhos do estado para o soltar do mouse (pode chegar antes da tela redesenhar)
  const tempRef = useRef<Record<string, ElementoModelo> | null>(null);
  const lacoRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const elementos = modelo.elementos.map((el) => temp?.[el.id] || el);
  const selSet = new Set(selIds);
  const selecionados = elementos.filter((e) => selSet.has(e.id));
  const sel = selecionados.length === 1 ? selecionados[0] : null;

  const mudarVarios = (ids: Set<string>, fn: (el: ElementoModelo) => Partial<ElementoModelo>, chave?: string) =>
    aplicar({ ...modelo, elementos: modelo.elementos.map((e) => (ids.has(e.id) ? { ...e, ...fn(e) } : e)) }, chave);
  const mudarElemento = (id: string, p: Partial<ElementoModelo>, chave?: string) => mudarVarios(new Set([id]), () => p, chave);
  const mudarSel = (p: Partial<ElementoModelo>, chave?: string) => sel && mudarElemento(sel.id, p, chave ? `${sel.id}:${chave}` : undefined);

  const adicionar = (els: ElementoModelo[]) => {
    aplicar({ ...modelo, elementos: [...modelo.elementos, ...els] });
    setSelIds(els.map((e) => e.id));
  };
  const excluir = (ids: Set<string>) => {
    aplicar({ ...modelo, elementos: modelo.elementos.filter((e) => !ids.has(e.id)) });
    setSelIds([]);
  };
  const duplicar = (ids: Set<string>) =>
    adicionar(modelo.elementos.filter((e) => ids.has(e.id)).map((el) => ({ ...el, id: uid(), nome: `${el.nome} (cópia)`, x: arred(Math.min(W - el.w, el.x + 2)), y: arred(Math.min(H - el.h, el.y + 2)) })));
  const camada = (ids: Set<string>, para: 'frente' | 'tras') => {
    const mexe = modelo.elementos.filter((e) => ids.has(e.id));
    const resto = modelo.elementos.filter((e) => !ids.has(e.id));
    aplicar({ ...modelo, elementos: para === 'frente' ? [...resto, ...mexe] : [...mexe, ...resto] });
  };
  /** Alinha os selecionados entre si (ou, com um só, na folha). */
  const alinhar = (como: 'esq' | 'centroH' | 'dir' | 'topo' | 'meio' | 'base') => {
    const c = selecionados.length > 1 ? caixaDe(selecionados) : { x: 0, y: 0, w: W, h: H };
    mudarVarios(selSet, (el) => {
      if (como === 'esq') return { x: arred(c.x) };
      if (como === 'centroH') return { x: arred(c.x + c.w / 2 - el.w / 2) };
      if (como === 'dir') return { x: arred(c.x + c.w - el.w) };
      if (como === 'topo') return { y: arred(c.y) };
      if (como === 'meio') return { y: arred(c.y + c.h / 2 - el.h / 2) };
      return { y: arred(c.y + c.h - el.h) };
    });
  };

  /* -------------------------------------- dados -------------------------------------- */
  const [verCampos, setVerCampos] = useState(false);
  const [senhaExemplo, setSenhaExemplo] = useState<'real' | 'numero' | 'padrao'>('real');
  const osBase = useMemo(() => osDeExemplo(ordens), [ordens]);
  const os = useMemo<OS>(() => {
    if (senhaExemplo === 'numero') return { ...osBase, aparelho: { ...osBase.aparelho, senhaTipo: 'pin', senha: '1234', padrao: [] } };
    if (senhaExemplo === 'padrao') return { ...osBase, aparelho: { ...osBase.aparelho, senhaTipo: 'padrao', senha: '', padrao: [1, 4, 7, 8, 9, 6, 3] } };
    return osBase;
  }, [osBase, senhaExemplo]);
  const ctx = useMemo(() => ({
    settings,
    clientes: os.id === 'exemplo' ? [...clientes, { id: 'cliente-exemplo', nome: 'Maria Souza', telefone: '11987654321', cpf: '' } as (typeof clientes)[number]] : clientes,
    usuarios,
  }), [settings, clientes, usuarios, os.id]);
  const dados = useMemo(() => (verCampos ? {} : dadosDaOS(ctx, os)), [ctx, os, verCampos]);
  const [rec, setRec] = useState<Recursos>({ numeroOS: '001024' });
  useEffect(() => {
    let vivo = true;
    void recursosDaOS(ctx, os, true).then((r) => vivo && setRec(r));
    return () => {
      vivo = false;
    };
  }, [ctx, os]);

  // como a etiqueta sai no papel da impressora (com o giro)
  const [papelHtml, setPapelHtml] = useState('');
  useEffect(() => {
    if (doc !== 'etiqueta') return;
    let vivo = true;
    void T.docEtiquetaOS(ctx, os, { widthMm: papelW, heightMm: papelH, margemMm: 0 }).then((h) => vivo && setPapelHtml(h));
    return () => {
      vivo = false;
    };
  }, [doc, ctx, os, papelW, papelH]);

  /* -------------------------------------- zoom -------------------------------------- */
  const areaRef = useRef<HTMLDivElement>(null);
  const folhaRef = useRef<HTMLDivElement>(null);
  const pagRef = useRef<HTMLDivElement>(null);
  const [larguraArea, setLarguraArea] = useState(600);
  const [zoomManual, setZoomManual] = useState<number | null>(null);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLarguraArea(el.clientWidth));
    ro.observe(el);
    setLarguraArea(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  // a etiqueta inteira cabe na altura da janela (sem rolar a área da folha)
  const alturaUtil = Math.min(460, Math.max(200, window.innerHeight - 520));
  const zoomAuto = Math.max(0.3, Math.min(doc === 'etiqueta' ? 6 : 1.4, (larguraArea - 96) / (W * PX_MM), doc === 'etiqueta' ? alturaUtil / (H * PX_MM) : 99));
  const zoom = zoomManual ?? zoomAuto;
  const k = PX_MM * zoom; // px por mm na tela

  useLayoutEffect(() => {
    const raiz = folhaRef.current;
    if (!raiz) return;
    // volta todos ao tamanho escolhido (o ajuste automático mexe direto na página) e reajusta só os marcados
    raiz.querySelectorAll<HTMLElement>('.me[data-pt]').forEach((el) => (el.style.fontSize = `${el.dataset.pt}pt`));
    ajustarNoDOM(raiz);
  });

  /* ------------------------ arrastar, redimensionar, laço e guias ------------------------ */
  const arrasto = useRef<Arrasto | null>(null);
  const movido = useRef(false);
  const mmDe = (cx: number, cy: number) => {
    const r = pagRef.current?.getBoundingClientRect();
    return r ? { x: (cx - r.left) / k, y: (cy - r.top) / k } : { x: 0, y: 0 };
  };

  /** Clique num item: escolhe (Ctrl/Shift soma à seleção) e começa a mover tudo o que está escolhido. */
  const pegarItem = (e: RPointerEvent, el: ElementoModelo) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    areaRef.current?.focus({ preventScroll: true });
    const somar = e.ctrlKey || e.shiftKey || e.metaKey;
    let ids: string[];
    if (somar) {
      ids = selSet.has(el.id) ? selIds.filter((i) => i !== el.id) : [...selIds, el.id];
      setSelIds(ids);
      if (!ids.includes(el.id)) return;
    } else {
      ids = selSet.has(el.id) ? selIds : [el.id];
      setSelIds(ids);
    }
    movido.current = false;
    arrasto.current = { modo: 'mover', x0: e.clientX, y0: e.clientY, origs: modelo.elementos.filter((x) => ids.includes(x.id)), clicado: somar ? undefined : el.id };
  };
  /** Alça ou borda da moldura: redimensiona o item escolhido. */
  const pegarAlca = (e: RPointerEvent, el: ElementoModelo, dir: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    areaRef.current?.focus({ preventScroll: true });
    movido.current = false;
    arrasto.current = { modo: dir, x0: e.clientX, y0: e.clientY, origs: [modelo.elementos.find((x) => x.id === el.id) || el] };
  };
  /** Clique no vazio: laço de seleção (arraste para pegar vários). */
  const pegarVazio = (e: RPointerEvent) => {
    if (e.button !== 0) return;
    movido.current = false;
    arrasto.current = { modo: 'laco', x0: e.clientX, y0: e.clientY, origs: [], inicioMm: mmDe(e.clientX, e.clientY), somar: e.ctrlKey || e.shiftKey || e.metaKey };
  };

  useEffect(() => {
    const limiar = 5 / k; // ímã: 5 px na tela
    const encaixar = (vals: number[], alvos: number[]) => {
      let melhor: { d: number; alvo: number } | null = null;
      vals.forEach((v) => alvos.forEach((a) => {
        const d = a - v;
        if (Math.abs(d) <= limiar && (!melhor || Math.abs(d) < Math.abs(melhor.d))) melhor = { d, alvo: a };
      }));
      return melhor as { d: number; alvo: number } | null;
    };
    const mover = (ev: PointerEvent) => {
      const a = arrasto.current;
      if (!a) return;
      if (!movido.current && Math.abs(ev.clientX - a.x0) < 3 && Math.abs(ev.clientY - a.y0) < 3) return; // clique simples não move
      movido.current = true;
      if (a.modo === 'laco') {
        const p = mmDe(ev.clientX, ev.clientY);
        const i = a.inicioMm!;
        lacoRef.current = { x: Math.min(i.x, p.x), y: Math.min(i.y, p.y), w: Math.abs(p.x - i.x), h: Math.abs(p.y - i.y) };
        setLaco(lacoRef.current);
        return;
      }
      const dx = (ev.clientX - a.x0) / k;
      const dy = (ev.clientY - a.y0) / k;
      const ids = new Set(a.origs.map((o) => o.id));
      const outros = modelo.elementos.filter((x) => !ids.has(x.id) && !x.oculto);
      const alvosX = [0, W / 2, W, ...outros.flatMap((x) => [x.x, x.x + x.w / 2, x.x + x.w])];
      const alvosY = [0, H / 2, H, ...outros.flatMap((x) => [x.y, x.y + x.h / 2, x.y + x.h])];
      const novasGuias: Guia[] = [];
      const novos: Record<string, ElementoModelo> = {};
      if (a.modo === 'mover') {
        const c = caixaDe(a.origs);
        let x = c.x + dx;
        let y = c.y + dy;
        const sx = ev.altKey ? null : encaixar([x, x + c.w / 2, x + c.w], alvosX);
        const sy = ev.altKey ? null : encaixar([y, y + c.h / 2, y + c.h], alvosY);
        if (sx) { x += sx.d; novasGuias.push({ eixo: 'x', pos: sx.alvo }); } else x = passo(x);
        if (sy) { y += sy.d; novasGuias.push({ eixo: 'y', pos: sy.alvo }); } else y = passo(y);
        x = Math.min(Math.max(x, -c.w + 1), W - 1);
        y = Math.min(Math.max(y, -c.h + 1), H - 1);
        for (const o of a.origs) novos[o.id] = { ...o, x: arred(o.x + x - c.x), y: arred(o.y + y - c.y) };
      } else {
        const o = a.origs[0];
        const min = o.tipo === 'linha' ? 0.2 : 1;
        let { x, y, w, h } = o;
        const ajusta = (v: number, alvos: number[], eixo: 'x' | 'y') => {
          if (ev.altKey) return passo(v);
          const s = encaixar([v], alvos);
          if (s) { novasGuias.push({ eixo, pos: s.alvo }); return v + s.d; }
          return passo(v);
        };
        if (a.modo.includes('e')) w = Math.max(min, ajusta(o.x + o.w + dx, alvosX, 'x') - o.x);
        if (a.modo.includes('s')) h = Math.max(min, ajusta(o.y + o.h + dy, alvosY, 'y') - o.y);
        if (a.modo.includes('w')) { const nx = Math.min(ajusta(o.x + dx, alvosX, 'x'), o.x + o.w - min); w = o.x + o.w - nx; x = nx; }
        if (a.modo.includes('n')) { const ny = Math.min(ajusta(o.y + dy, alvosY, 'y'), o.y + o.h - min); h = o.y + o.h - ny; y = ny; }
        const n: ElementoModelo = { ...o, x: arred(x), y: arred(y), w: arred(w), h: arred(h) };
        // pelos cantos a letra acompanha a caixa (como num editor de imagem); pelos lados só a caixa muda
        if (a.modo.length === 2 && (o.tipo === 'texto' || o.tipo === 'senha')) n.tamanho = Math.max(4, Math.min(96, +((o.tamanho || 9) * (n.h / o.h)).toFixed(1)));
        novos[o.id] = n;
      }
      setGuias(novasGuias);
      tempRef.current = novos;
      setTemp(novos);
    };
    const soltar = () => {
      const a = arrasto.current;
      arrasto.current = null;
      if (!a) return;
      setGuias([]);
      const laco = lacoRef.current;
      const temp = tempRef.current;
      lacoRef.current = null;
      tempRef.current = null;
      if (a.modo === 'laco') {
        if (laco && movido.current) {
          const dentro = modelo.elementos.filter((el) => el.x < laco.x + laco.w && el.x + el.w > laco.x && el.y < laco.y + laco.h && el.y + el.h > laco.y).map((el) => el.id);
          setSelIds(a.somar ? [...new Set([...selIds, ...dentro])] : dentro);
        } else if (!a.somar) setSelIds([]);
        setLaco(null);
        return;
      }
      if (movido.current && temp) {
        aplicar({ ...modelo, elementos: modelo.elementos.map((e) => (temp[e.id] ? { ...e, x: temp[e.id].x, y: temp[e.id].y, w: temp[e.id].w, h: temp[e.id].h, tamanho: temp[e.id].tamanho } : e)) });
      } else if (!movido.current && a.clicado) setSelIds([a.clicado]); // clique sem arrastar num grupo: fica só este
      setTemp(null);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
    return () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
    };
  });

  /* ------------------------------------- teclado ------------------------------------- */
  const tecla = (e: React.KeyboardEvent) => {
    const ctrl = e.ctrlKey || e.metaKey;
    const t = e.key.toLowerCase();
    if (ctrl && t === 'z' && !e.shiftKey) { e.preventDefault(); desfazer(); return; }
    if (ctrl && (t === 'y' || (t === 'z' && e.shiftKey))) { e.preventDefault(); refazer(); return; }
    if (ctrl && t === 'a') { e.preventDefault(); setSelIds(modelo.elementos.map((x) => x.id)); return; }
    if (e.key === 'Escape') { setSelIds([]); return; }
    if (!selecionados.length) return;
    const d = e.shiftKey ? 5 : 0.5;
    const setas: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
    if (setas[e.key]) {
      e.preventDefault();
      const [dx, dy] = setas[e.key];
      mudarVarios(selSet, (el) => ({ x: arred(el.x + dx), y: arred(el.y + dy) }), `setas:${selIds.join()}`);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      excluir(selSet);
    } else if (ctrl && t === 'd') {
      e.preventDefault();
      duplicar(selSet);
    }
  };

  /* ------------------------------------- ações ------------------------------------- */
  const restaurar = async () => {
    if (!(await confirmDialog({ title: `Voltar ${NOME_DOC[doc].toLowerCase()} ao modelo padrão?`, text: 'As mudanças feitas aqui serão trocadas pelo modelo inicial. Dá para desfazer em seguida (Ctrl+Z).', confirm: 'Voltar ao padrão' }))) return;
    const [pw, ph] = horizontal ? [Math.max(papelW, papelH), Math.min(papelW, papelH)] : [Math.min(papelW, papelH), Math.max(papelW, papelH)];
    aplicar({ ...(doc === 'etiqueta' ? modeloPadrao(doc, pw, ph) : modeloPadrao(doc)), ativo: modelo.ativo, rotacao: modelo.rotacao });
    setSelIds([]);
  };
  /** Leva os itens para um novo tamanho de folha, na mesma proporção. */
  const redimensionarFolha = (nw: number, nh: number, extra: Partial<ModeloImpressao> = {}) => {
    const fx = nw / W;
    const fy = nh / H;
    const ft = Math.min(fx, fy);
    aplicar({
      ...modelo, ...extra, larguraMm: nw, alturaMm: nh,
      elementos: modelo.elementos.map((el) => ({ ...el, x: arred(el.x * fx), y: arred(el.y * fy), w: arred(el.w * fx), h: arred(el.h * fy), tamanho: el.tamanho ? +(el.tamanho * ft).toFixed(1) : el.tamanho })),
    });
  };
  const maior = Math.max(papelW, papelH);
  const menor = Math.min(papelW, papelH);
  const alvoW = horizontal ? maior : menor;
  const alvoH = horizontal ? menor : maior;
  const ajustarAoPapel = () => {
    redimensionarFolha(alvoW, alvoH);
    toast.success(`Modelo ajustado para ${alvoW}×${alvoH} mm.`);
  };
  /** Vira a etiqueta (deitada ↔ em pé). Sem mudanças feitas, monta o modelo padrão no novo sentido. */
  const mudarSentido = (deitada: boolean) => {
    if (deitada === horizontal) return;
    const [nw, nh] = deitada ? [Math.max(W, H), Math.min(W, H)] : [Math.min(W, H), Math.max(W, H)];
    if (!salvo) aplicar({ ...modeloPadrao('etiqueta', nw, nh), rotacao: modelo.rotacao });
    else {
      redimensionarFolha(nw, nh);
      toast.info('Itens reposicionados no novo sentido. Se preferir, use "Padrão" para montar de novo.');
    }
    setSelIds([]);
  };
  const giro = rotacaoEfetiva(modelo, papelW, papelH);
  const imprimirTeste = () => {
    const titulo = `Teste — ${NOME_DOC[doc].toLowerCase()}`;
    if (doc === 'etiqueta') imprimir('etiqueta', titulo, (_f, p) => T.docEtiquetaOS(ctx, os, p), ['etiqueta']);
    else if (doc === 'garantia') imprimir('garantia', titulo, (f, p) => T.docGarantiaOS(ctx, os, f, p), ['a4']);
    else imprimir('os', titulo, (f, p) => T.docOS(ctx, os, f, p), ['a4']);
  };
  const textoRef = useRef<HTMLTextAreaElement>(null);
  const inserirInformacao = (chave: string) => {
    if (!sel || sel.tipo !== 'texto') return;
    const ta = textoRef.current;
    const atual = sel.texto || '';
    const ini = ta?.selectionStart ?? atual.length;
    const fim = ta?.selectionEnd ?? atual.length;
    const novo = `${atual.slice(0, ini)}{${chave}}${atual.slice(fim)}`;
    mudarSel({ texto: novo });
    requestAnimationFrame(() => {
      ta?.focus();
      const p = ini + chave.length + 2;
      ta?.setSelectionRange(p, p);
    });
  };

  const grupos = useMemo(() => [...new Set(VARIAVEIS.map((v) => v.grupo))], []);
  const tamanhoDiferente = doc === 'etiqueta' && !!salvo && (Math.abs(W - alvoW) > 0.1 || Math.abs(H - alvoH) > 0.1);
  const htmlDe = (el: ElementoModelo) => htmlElemento(el, dados, rec, true);
  const margem = doc === 'etiqueta' ? pg.margemMm : 0;

  // moldura de "janela" do item escolhido: aba com o nome em cima, bordas e cantos para puxar
  const moldura = (el: ElementoModelo) => {
    const lv = linhaVertical(el);
    const lh = el.tipo === 'linha' && !lv;
    const lados = lv ? ['n', 's'] : lh ? ['w', 'e'] : ['n', 's', 'e', 'w'];
    const cantos = el.tipo === 'linha' ? [] : ['nw', 'ne', 'se', 'sw'];
    const L = Math.max(2, el.w * k);
    const A = Math.max(2, el.h * k);
    return (
      <div className="absolute pointer-events-none" style={{ left: el.x * k, top: el.y * k, width: L, height: A }} data-moldura>
        <div className="absolute -inset-[2px] border-2 border-brand rounded-[2px]" />
        {/* aba da janela: segura para arrastar */}
        <div className="absolute left-[-2px] bottom-full mb-[2px] pointer-events-auto cursor-move select-none whitespace-nowrap rounded-t-md bg-brand text-brand-fg text-[11px] font-semibold px-2 py-[3px] shadow flex items-center gap-1.5"
          onPointerDown={(e) => pegarItem(e, el)} data-aba title="Arraste por aqui para mover">
          <Move className="h-3 w-3" /> {el.nome} <span className="opacity-90 font-normal tabular-nums" data-medida>{mmTxt(el.w)} × {mmTxt(el.h)} mm</span>
        </div>
        {lados.map((d) => (
          <div key={d} data-redimensionar={d} onPointerDown={(e) => pegarAlca(e, el, d)} title="Puxe para aumentar ou diminuir"
            className="absolute pointer-events-auto group/borda"
            style={{
              cursor: `${d}-resize`,
              ...(d === 'n' || d === 's' ? { left: 6, right: 6, height: 12, [d === 'n' ? 'top' : 'bottom']: -7 } : { top: 6, bottom: 6, width: 12, [d === 'w' ? 'left' : 'right']: -7 }),
            }}>
            {/* barrinha no meio de cada lado */}
            <span className={cx('absolute rounded-full bg-white border-2 border-brand shadow-sm group-hover/borda:bg-brand',
              d === 'n' || d === 's' ? 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-[8px] w-[22px]' : 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[8px] h-[22px]')} />
          </div>
        ))}
        {cantos.map((d) => (
          <div key={d} data-redimensionar={d} onPointerDown={(e) => pegarAlca(e, el, d)} title="Puxe o canto: a caixa e a letra crescem juntas"
            className="absolute pointer-events-auto h-3.5 w-3.5 rounded-[3px] bg-white border-2 border-brand shadow hover:bg-brand"
            style={{ cursor: `${d}-resize`, left: d.includes('w') ? -8 : undefined, right: d.includes('e') ? -8 : undefined, top: d.includes('n') ? -8 : undefined, bottom: d.includes('s') ? -8 : undefined }} />
        ))}
      </div>
    );
  };

  return (
    <div className="card overflow-hidden" data-designer={doc}>
      <style>{CSS_MODELO + DESIGNER_CSS}</style>

      {/* barra de ferramentas */}
      <div className="flex flex-wrap items-center gap-1.5 px-4 py-3 border-b border-line/70">
        {TIPOS.map(({ tipo, rotulo, icon: I }) => (
          <button key={tipo} type="button" className="btn-ghost btn-sm !px-2" title={`Adicionar ${rotulo.toLowerCase()}`} data-adicionar={tipo} onClick={() => adicionar([novoElemento(tipo, modelo)])}>
            <I className="h-3.5 w-3.5" /> {rotulo}
          </button>
        ))}
        <label className="flex items-center gap-1.5">
          <Braces className="h-3.5 w-3.5 text-muted" />
          <select className="input !h-8 !py-0 !text-[12.5px] w-auto" value="" aria-label="Adicionar informação da OS" data-adicionar-info
            onChange={(e) => {
              const v = VARIAVEIS.find((x) => x.chave === e.target.value);
              if (v) adicionar([novoElemento('texto', modelo, `{${v.chave}}`, v.rotulo)]);
            }}>
            <option value="">Informação da OS…</option>
            {grupos.map((g) => (
              <optgroup key={g} label={g}>
                {VARIAVEIS.filter((v) => v.grupo === g).map((v) => <option key={v.chave} value={v.chave}>{v.rotulo}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="flex-1" />
        <button type="button" className="btn-icon btn-ghost !h-8 !w-8" title="Desfazer (Ctrl+Z)" aria-label="Desfazer" data-desfazer disabled={!passado.current.length} onClick={desfazer}><Undo2 className="h-4 w-4" /></button>
        <button type="button" className="btn-icon btn-ghost !h-8 !w-8" title="Refazer (Ctrl+Y)" aria-label="Refazer" data-refazer disabled={!futuro.current.length} onClick={refazer}><Redo2 className="h-4 w-4" /></button>
        <button type="button" className="btn-icon btn-ghost !h-8 !w-8" title="Diminuir zoom" aria-label="Diminuir zoom" data-zoom-menos onClick={() => setZoomManual(Math.max(0.3, +(zoom / 1.2).toFixed(2)))}><ZoomOut className="h-4 w-4" /></button>
        <button type="button" className="btn-ghost btn-sm tabular-nums w-14" title="Ajustar à tela" onClick={() => setZoomManual(null)} data-zoom>{Math.round(zoom * 100)}%</button>
        <button type="button" className="btn-icon btn-ghost !h-8 !w-8" title="Aumentar zoom" aria-label="Aumentar zoom" data-zoom-mais onClick={() => setZoomManual(Math.min(8, +(zoom * 1.2).toFixed(2)))}><ZoomIn className="h-4 w-4" /></button>
        <button type="button" className={cx('btn-icon !h-8 !w-8', contornos ? 'btn-tinted' : 'btn-ghost')} title="Mostrar a área de cada item" aria-label="Mostrar a área de cada item" aria-pressed={contornos} onClick={() => setContornos(!contornos)} data-contornos><BoxSelect className="h-4 w-4" /></button>
        <button type="button" className="btn-ghost btn-sm" onClick={restaurar} data-modelo-padrao><RotateCcw className="h-3.5 w-3.5" /> Padrão</button>
        <button type="button" className="btn-outline btn-sm" onClick={imprimirTeste} title="Imprimir teste" data-imprimir-teste><Printer className="h-3.5 w-3.5" /> Testar</button>
      </div>

      {doc === 'etiqueta' && (
        <div className="px-4 py-2.5 border-b border-line/70 bg-surface-2/50 flex flex-wrap items-center gap-x-5 gap-y-2" data-sentido-etiqueta>
          <div>
            <div className="text-[11px] font-semibold text-muted mb-1">Sentido da etiqueta</div>
            <div className="flex gap-1.5" role="radiogroup" aria-label="Sentido da etiqueta">
              {([[true, 'Horizontal (deitada)', RectangleHorizontal], [false, 'Vertical (em pé)', RectangleVertical]] as const).map(([v, l, I]) => (
                <button key={l} type="button" role="radio" aria-checked={horizontal === v} onClick={() => mudarSentido(v)} data-sentido={v ? 'horizontal' : 'vertical'}
                  className={cx('btn btn-sm border', horizontal === v ? 'border-brand bg-brand/5 text-brand-ink' : 'border-line')}><I className="h-4 w-4" /> {l}</button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="text-[11px] font-semibold text-muted">Girar na impressão</span>
            <select className="input !h-8 !py-0 !text-[12.5px] mt-1 w-auto" value={modelo.rotacao === undefined ? 'auto' : String(modelo.rotacao)} data-rotacao aria-label="Girar na impressão"
              onChange={(e) => aplicar({ ...modelo, rotacao: e.target.value === 'auto' ? undefined : (Number(e.target.value) as Giro) })}>
              <option value="auto">Automático ({giro === 0 ? 'sem girar' : `${giro}°`})</option>
              <option value="0">Não girar</option>
              <option value="90">90° (para a direita)</option>
              <option value="180">180° (de cabeça para baixo)</option>
              <option value="270">270° (para a esquerda)</option>
            </select>
          </label>
          <div className="flex items-center gap-3 ml-auto">
            <div className="text-[12px] text-muted text-right leading-snug">
              Papel da impressora: <b className="text-ink">{papelW}×{papelH} mm</b><br />
              Etiqueta: <b className="text-ink">{mmTxt(W)}×{mmTxt(H)} mm</b> · {giro ? `sai girada ${giro}°` : 'sai sem girar'}
            </div>
            <PapelPrevia html={papelHtml} w={papelW} h={papelH} />
          </div>
        </div>
      )}
      {doc !== 'etiqueta' && (
        <div className="px-4 py-3 border-b border-line/70 bg-surface-2/50" data-usar-modelo>
          <Toggle checked={!!modelo.ativo} onChange={(v) => gravar({ ...modelo, ativo: v })} label="Usar este modelo na impressão em folha (A4)"
            desc="Ligado: a folha sai exatamente como aqui. Desligado: usa o modelo automático em blocos (subaba “Blocos”). A impressora térmica (bobina) sempre usa os blocos." />
        </div>
      )}
      {tamanhoDiferente && (
        <div className="px-4 py-2.5 border-b border-line/70 bg-amber-500/10 text-[13px] flex flex-wrap items-center gap-2" data-aviso-tamanho>
          <span className="flex-1 min-w-[220px]">O papel da impressora de etiquetas é <b>{papelW}×{papelH} mm</b> e este modelo foi feito para <b>{mmTxt(W)}×{mmTxt(H)} mm</b>. Na impressão ele é reduzido para caber.</span>
          <button type="button" className="btn-tinted btn-sm" onClick={ajustarAoPapel} data-ajustar-papel><Scaling className="h-3.5 w-3.5" /> Ajustar para {alvoW}×{alvoH} mm</button>
        </div>
      )}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_280px] 2xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* folha */}
        <div className="min-w-0 border-b lg:border-b-0 lg:border-r border-line/70">
          <div ref={areaRef} tabIndex={0} onKeyDown={tecla} onPointerDown={pegarVazio} aria-label={`Folha da ${NOME_DOC[doc].toLowerCase()}: clique num item para editar, arraste para mover`}
            className="relative overflow-auto bg-surface-2 outline-none focus-visible:ring-2 focus-visible:ring-brand/40 touch-none" style={{ maxHeight: doc === 'etiqueta' ? 'max(300px, calc(100vh - 25rem))' : 'max(340px, calc(100vh - 27.5rem))' }} data-area-folha>
            <div className="px-12 pt-12 pb-10" style={{ width: W * k + 96, minWidth: '100%' }}>
              <div ref={pagRef} className="relative mx-auto shadow-pop bg-white" style={{ width: W * k, height: H * k }}>
                <div ref={folhaRef} className={cx('mdl de-folha', contornos && 'de-contornos')} data-folha style={{ width: `${W}mm`, height: `${H}mm`, transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
                  {elementos.map((el) => (
                    <div key={el.id} className={cx('me', `me-${el.tipo}`, 'de-el', el.oculto && 'de-oculto', selSet.has(el.id) && 'de-sel')} data-elemento={el.id} data-nome={el.nome}
                      data-ajustar={el.ajustar ? '' : undefined} data-pt={el.tamanho || 9} data-selecionado={selSet.has(el.id) || undefined}
                      style={estiloReact(estiloElemento(el))} onPointerDown={(e) => pegarItem(e, el)}
                      onDoubleClick={() => el.tipo === 'texto' && textoRef.current?.focus()}
                      dangerouslySetInnerHTML={{ __html: htmlDe(el) }} />
                  ))}
                </div>
                {/* margem da impressora (área segura) */}
                {margem > 0 && (
                  <div className="absolute pointer-events-none border border-dashed border-sky-500/70" style={{ left: margem * k, top: margem * k, right: margem * k, bottom: margem * k }} title="Área segura de impressão" data-area-segura />
                )}
                {/* guias de alinhamento */}
                {guias.map((g, i) => (
                  <div key={i} className="absolute pointer-events-none bg-fuchsia-500" style={g.eixo === 'x' ? { left: g.pos * k, top: 0, width: 1, height: H * k } : { top: g.pos * k, left: 0, height: 1, width: W * k }} data-guia={g.eixo} />
                ))}
                {/* vários escolhidos: contorno de cada um e do grupo */}
                {selecionados.length > 1 && (
                  <>
                    {selecionados.map((el) => <div key={el.id} className="absolute pointer-events-none border-2 border-brand/70" style={{ left: el.x * k - 1, top: el.y * k - 1, width: el.w * k + 2, height: el.h * k + 2 }} />)}
                    {(() => { const c = caixaDe(selecionados); return <div className="absolute pointer-events-none border border-dashed border-brand" style={{ left: c.x * k - 4, top: c.y * k - 4, width: c.w * k + 8, height: c.h * k + 8 }} data-grupo />; })()}
                  </>
                )}
                {sel && moldura(sel)}
                {laco && <div className="absolute pointer-events-none border border-brand bg-brand/10" style={{ left: laco.x * k, top: laco.y * k, width: laco.w * k, height: laco.h * k }} data-laco />}
              </div>
            </div>
          </div>
          <div className="px-4 py-2.5 flex flex-wrap items-center gap-2">
            <button type="button" className={cx('btn-sm border whitespace-nowrap', verCampos ? 'border-brand bg-brand/5 text-brand-ink' : 'border-line')} aria-pressed={verCampos} onClick={() => setVerCampos(!verCampos)} data-ver-campos>
              <Braces className="h-3.5 w-3.5" /> {verCampos ? 'Mostrando os campos' : 'Ver nomes dos campos'}
            </button>
            <span className="text-[12px] text-muted">Senha na prévia:</span>
            {([['real', 'Da OS'], ['numero', 'Número'], ['padrao', 'Desenho (padrão)']] as const).map(([v, l]) => (
              <button key={v} type="button" className={cx('btn-sm border', senhaExemplo === v ? 'border-brand bg-brand/5 text-brand-ink' : 'border-line')} aria-pressed={senhaExemplo === v} onClick={() => setSenhaExemplo(v)} data-exemplo-senha={v}>{l}</button>
            ))}
            <span className="flex-1" />
            <span className="text-[12px] text-muted" title="Em cinza: vazio nesta OS (não sai na impressão)">{mmTxt(W)}×{mmTxt(H)} mm · prévia com {os.id === 'exemplo' ? 'dados de exemplo' : `a OS ${String(os.numero).padStart(6, '0')}`}</span>
          </div>
        </div>

        {/* propriedades e camadas */}
        <div className="min-w-0 flex flex-col">
          {sel ? (
            <Propriedades el={sel} doc={doc} onChange={mudarSel} textoRef={textoRef} grupos={grupos} onInserir={inserirInformacao} onAlinhar={alinhar}
              onDuplicar={() => duplicar(selSet)} onExcluir={() => excluir(selSet)} onFrente={() => camada(selSet, 'frente')} onTras={() => camada(selSet, 'tras')} />
          ) : selecionados.length > 1 ? (
            <div className="p-4 border-b border-line/70 space-y-3" data-varios={selecionados.length}>
              <div className="flex items-center gap-2">
                <span className="flex-1 font-semibold text-[14px]">{selecionados.length} itens escolhidos</span>
                <button type="button" className="btn-icon btn-ghost !h-7 !w-7" title="Duplicar (Ctrl+D)" aria-label="Duplicar" onClick={() => duplicar(selSet)} data-duplicar><Copy className="h-3.5 w-3.5" /></button>
                <button type="button" className="btn-icon btn-ghost !h-7 !w-7 text-rose-600 dark:text-rose-400" title="Apagar (Delete)" aria-label="Apagar itens" onClick={() => excluir(selSet)} data-excluir><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              <BotoesAlinhar onAlinhar={alinhar} rotulo="Alinhar entre si" />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted mr-1">Letra de todos</span>
                <button type="button" className="btn-ghost btn-sm" onClick={() => mudarVarios(selSet, (el) => ({ tamanho: Math.max(4, +((el.tamanho || 9) - 0.5).toFixed(1)) }))} data-varios-menor><Minus className="h-3.5 w-3.5" /> Menor</button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => mudarVarios(selSet, (el) => ({ tamanho: Math.min(96, +((el.tamanho || 9) + 0.5).toFixed(1)) }))} data-varios-maior><Plus className="h-3.5 w-3.5" /> Maior</button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => { const todos = selecionados.every((e) => e.negrito); mudarVarios(selSet, () => ({ negrito: !todos })); }} data-varios-negrito><Bold className="h-3.5 w-3.5" /> Negrito</button>
              </div>
              <p className="text-[12px] text-muted">Arraste qualquer um deles para mover o grupo; as setas também movem todos.</p>
            </div>
          ) : (
            <div className="p-4 text-[13px] text-muted border-b border-line/70" data-sem-selecao>
              Clique em um item da folha (ou na lista abaixo) para editar.
              <details className="mt-1.5 group">
                <summary className="cursor-pointer text-brand-ink text-[12.5px] list-none">Como editar ›</summary>
                <div className="mt-1.5 space-y-1.5 text-[12.5px]">
                  <p>O item escolhido ganha uma moldura como uma janela, com uma aba para arrastar e barrinhas nos lados e cantos para puxar.</p>
                  <p className="flex gap-1.5"><MousePointer2 className="h-3.5 w-3.5 mt-0.5 shrink-0" /><span>Ctrl/Shift: vários (ou arraste no vazio para laçar) · cantos aumentam caixa e letra · setas movem 0,5 mm (Shift: 5 mm) · Delete apaga · Ctrl+D duplica · em cinza: vazio nesta OS.</span></p>
                  {doc === 'etiqueta' && <p>A <b>senha</b> sai escrita quando é número ou letra, e desenhada quando é padrão (os números mostram a ordem: o verde é o início e o de anel duplo é o fim).</p>}
                </div>
              </details>
            </div>
          )}
          <div className="p-4 flex-1 min-h-0">
            <div className="text-[12px] font-semibold text-muted mb-2">Itens da folha ({modelo.elementos.length})</div>
            <div className="space-y-0.5 max-h-[max(200px,calc(100vh-30rem))] overflow-auto -mx-1 px-1" data-camadas>
              {[...elementos].reverse().map((el) => {
                const I = ICONE[el.tipo];
                return (
                  <div key={el.id} className={cx('flex items-center gap-2 rounded-lg px-2 py-1.5 cursor-pointer text-[13px]', selSet.has(el.id) ? 'bg-brand/10 text-brand-ink' : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]')}
                    onClick={(e) => setSelIds(e.ctrlKey || e.shiftKey || e.metaKey ? (selSet.has(el.id) ? selIds.filter((i) => i !== el.id) : [...selIds, el.id]) : [el.id])} data-camada={el.id}>
                    <I className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    <span className={cx('flex-1 truncate', el.oculto && 'line-through opacity-70')}>{el.nome}</span>
                    <button type="button" className="btn-icon btn-ghost !h-6 !w-6" aria-label={el.oculto ? `Mostrar ${el.nome}` : `Esconder ${el.nome}`} title={el.oculto ? 'Mostrar' : 'Esconder'}
                      onClick={(e) => { e.stopPropagation(); mudarElemento(el.id, { oculto: !el.oculto }); }} data-ocultar>
                      {el.oculto ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Miniatura de como a etiqueta sai no papel da impressora (com o giro aplicado). */
function PapelPrevia({ html, w, h }: { html: string; w: number; h: number }) {
  const esc = Math.min(90 / (w * PX_MM), 56 / (h * PX_MM));
  return (
    <div className="rounded-lg bg-surface p-1.5 border border-line" title="Como sai no papel da impressora">
      <div className="bg-white shadow-sm overflow-hidden" style={{ width: w * PX_MM * esc, height: h * PX_MM * esc }}>
        <iframe title="Como sai no papel" srcDoc={html} tabIndex={-1} scrolling="no" style={{ width: Math.ceil(w * PX_MM) + 1, height: Math.ceil(h * PX_MM) + 1, border: 0, transform: `scale(${esc})`, transformOrigin: 'top left', pointerEvents: 'none' }} data-previa-papel />
      </div>
    </div>
  );
}

function BotoesAlinhar({ onAlinhar, rotulo }: { onAlinhar: (c: 'esq' | 'centroH' | 'dir' | 'topo' | 'meio' | 'base') => void; rotulo: string }) {
  const B = ([['esq', AlignStartVertical, 'Pela esquerda'], ['centroH', AlignCenterVertical, 'Centro (lado a lado)'], ['dir', AlignEndVertical, 'Pela direita'],
    ['topo', AlignStartHorizontal, 'Por cima'], ['meio', AlignCenterHorizontal, 'Meio (altura)'], ['base', AlignEndHorizontal, 'Por baixo']] as const);
  return (
    <div>
      <span className="text-[11px] text-muted">{rotulo}</span>
      <div className="flex flex-wrap gap-0.5 mt-0.5">
        {B.map(([c, I, l]) => (
          <button key={c} type="button" className="btn-icon btn-ghost !h-8 !w-8" title={l} aria-label={`${rotulo}: ${l}`} onClick={() => onAlinhar(c)} data-alinhar-item={c}><I className="h-4 w-4" /></button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------ Propriedades ------------------------------------ */

function Num({ rotulo, valor, onChange, passo: p = 0.5, min, max, unidade = 'mm', prop }: { rotulo: string; valor: number; onChange: (v: number) => void; passo?: number; min?: number; max?: number; unidade?: string; prop: string }) {
  return (
    <label className="block min-w-0">
      <span className="text-[11px] text-muted">{rotulo}</span>
      <div className="flex items-center rounded-lg border border-line bg-surface focus-within:border-brand">
        <input type="number" className="w-full min-w-0 bg-transparent px-2 py-1 text-[13px] outline-none tabular-nums" value={Math.round(valor * 100) / 100} step={p} min={min} max={max} data-prop={prop}
          onChange={(e) => { const v = parseFloat(e.target.value); if (!Number.isNaN(v)) onChange(min !== undefined ? Math.max(min, max !== undefined ? Math.min(max, v) : v) : v); }} />
        <span className="pr-2 text-[11px] text-muted">{unidade}</span>
      </div>
    </label>
  );
}

function Estilo({ ativo, onChange, rotulo, icon: I, nome }: { ativo: boolean; onChange: (v: boolean) => void; rotulo: string; icon: typeof Bold; nome: string }) {
  return (
    <button type="button" aria-pressed={ativo} aria-label={rotulo} title={rotulo} onClick={() => onChange(!ativo)} data-estilo={nome}
      className={cx('h-8 w-8 rounded-md grid place-items-center', ativo ? 'bg-brand text-brand-fg' : 'text-muted hover:bg-black/[0.05] dark:hover:bg-white/10')}>
      <I className="h-4 w-4" />
    </button>
  );
}

function Propriedades({ el, doc, onChange, textoRef, grupos, onInserir, onAlinhar, onDuplicar, onExcluir, onFrente, onTras }: {
  el: ElementoModelo; doc: DocModelo; onChange: (p: Partial<ElementoModelo>, chave?: string) => void; textoRef: React.RefObject<HTMLTextAreaElement>; grupos: string[];
  onInserir: (chave: string) => void; onAlinhar: (c: 'esq' | 'centroH' | 'dir' | 'topo' | 'meio' | 'base') => void; onDuplicar: () => void; onExcluir: () => void; onFrente: () => void; onTras: () => void;
}) {
  const temLetra = el.tipo === 'texto' || el.tipo === 'senha' || el.tipo === 'codigoBarras';
  const tamanho = el.tamanho || 9;
  return (
    <div className="p-4 border-b border-line/70 space-y-3" data-propriedades={el.id}>
      <div className="flex items-center gap-2">
        <input className="flex-1 min-w-0 bg-transparent font-semibold text-[14px] outline-none border-b border-transparent focus:border-brand" value={el.nome} aria-label="Nome do item"
          onChange={(e) => onChange({ nome: e.target.value }, 'nome')} data-prop="nome" />
        <button type="button" className="btn-icon btn-ghost !h-7 !w-7" title="Duplicar (Ctrl+D)" aria-label="Duplicar" onClick={onDuplicar} data-duplicar><Copy className="h-3.5 w-3.5" /></button>
        <button type="button" className="btn-icon btn-ghost !h-7 !w-7" title="Trazer para frente" aria-label="Trazer para frente" onClick={onFrente} data-frente><ArrowUpToLine className="h-3.5 w-3.5" /></button>
        <button type="button" className="btn-icon btn-ghost !h-7 !w-7" title="Enviar para trás" aria-label="Enviar para trás" onClick={onTras} data-tras><ArrowDownToLine className="h-3.5 w-3.5" /></button>
        <button type="button" className="btn-icon btn-ghost !h-7 !w-7 text-rose-600 dark:text-rose-400" title="Apagar (Delete)" aria-label="Apagar item" onClick={onExcluir} data-excluir><Trash2 className="h-3.5 w-3.5" /></button>
      </div>

      {el.tipo === 'texto' && (
        <div>
          <span className="text-[11px] text-muted">Texto (as informações entre chaves trocam pelos dados da OS)</span>
          <textarea ref={textoRef} className="input !min-h-[72px] !text-[13px] font-mono" rows={3} value={el.texto || ''} onChange={(e) => onChange({ texto: e.target.value }, 'texto')} data-prop="texto" aria-label="Texto do item" />
          <select className="input !h-8 !py-0 !text-[12.5px] mt-1.5" value="" onChange={(e) => e.target.value && onInserir(e.target.value)} aria-label="Inserir informação no texto" data-inserir-info>
            <option value="">+ Inserir informação no texto…</option>
            {grupos.map((g) => (
              <optgroup key={g} label={g}>
                {VARIAVEIS.filter((v) => v.grupo === g).map((v) => <option key={v.chave} value={v.chave}>{v.rotulo}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
      )}
      {el.tipo === 'senha' && <p className="text-[12px] text-muted">Número ou letra: sai escrita. Padrão: sai o desenho com a ordem dos pontos (verde = início, anel duplo = fim).</p>}
      {el.tipo === 'codigoBarras' && (
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={!!el.mostrarNumero} onChange={(e) => onChange({ mostrarNumero: e.target.checked })} data-estilo="numero" /> Mostrar o número embaixo</label>
      )}

      {temLetra && el.tipo !== 'codigoBarras' && (
        <>
          <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
            <label className="block min-w-0">
              <span className="text-[11px] text-muted">Letra</span>
              <select className="input !h-8 !py-0 !text-[12.5px]" value={el.fonte || FONTES[0].valor} onChange={(e) => onChange({ fonte: e.target.value === FONTES[0].valor ? undefined : e.target.value })} data-prop="fonte" aria-label="Letra (fonte)">
                {FONTES.map((f) => <option key={f.valor} value={f.valor} style={{ fontFamily: f.valor }}>{f.rotulo}</option>)}
              </select>
            </label>
            <div>
              <span className="text-[11px] text-muted">Tamanho</span>
              <div className="flex items-center gap-0.5">
                <button type="button" className="btn-icon btn-ghost !h-8 !w-7" aria-label="Diminuir letra" onClick={() => onChange({ tamanho: Math.max(4, +(tamanho - 0.5).toFixed(1)) }, 'tamanho')} data-letra-menor><Minus className="h-3.5 w-3.5" /></button>
                <input type="number" className="w-12 rounded-md border border-line bg-surface px-1 py-1 text-center text-[13px] tabular-nums outline-none focus:border-brand" value={Math.round(tamanho * 10) / 10} step={0.5} min={4} max={96}
                  onChange={(e) => { const v = parseFloat(e.target.value); if (!Number.isNaN(v)) onChange({ tamanho: Math.max(4, Math.min(96, v)) }, 'tamanho'); }} data-prop="tamanho" aria-label="Tamanho da letra (pt)" />
                <button type="button" className="btn-icon btn-ghost !h-8 !w-7" aria-label="Aumentar letra" onClick={() => onChange({ tamanho: Math.min(96, +(tamanho + 0.5).toFixed(1)) }, 'tamanho')} data-letra-maior><Plus className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Estilo nome="negrito" rotulo="Negrito" icon={Bold} ativo={!!el.negrito} onChange={(v) => onChange({ negrito: v })} />
            <Estilo nome="italico" rotulo="Itálico" icon={Italic} ativo={!!el.italico} onChange={(v) => onChange({ italico: v })} />
            <Estilo nome="sublinhado" rotulo="Sublinhado" icon={Underline} ativo={!!el.sublinhado} onChange={(v) => onChange({ sublinhado: v })} />
            <span className="w-px h-5 bg-line mx-1" />
            <BotoesAlinhamento nome={el.nome} valor={el.alinhamento} onChange={(v: Alinhamento) => onChange({ alinhamento: v })} />
            <span className="w-px h-5 bg-line mx-1" />
            <div className="flex" role="radiogroup" aria-label="Posição na altura">
              {([['topo', 'Em cima'], ['meio', 'No meio'], ['base', 'Embaixo']] as const).map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={(el.vertical || 'topo') === v} title={l} aria-label={l} onClick={() => onChange({ vertical: v })} data-vertical={v}
                  className={cx('h-7 px-1.5 rounded-md text-[11px]', (el.vertical || 'topo') === v ? 'bg-brand/10 text-brand-ink font-semibold' : 'text-muted hover:bg-black/[0.05] dark:hover:bg-white/10')}>{l}</button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={!!el.ajustar} onChange={(e) => onChange({ ajustar: e.target.checked })} data-estilo="ajustar" />
            Diminuir a letra sozinho se não couber
          </label>
        </>
      )}

      {(el.tipo === 'texto' || el.tipo === 'caixa' || el.tipo === 'senha') && (
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={!!el.invertido} onChange={(e) => onChange({ invertido: e.target.checked })} data-estilo="invertido" />
          Fundo preto com letra branca
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        {el.tipo !== 'logo' && el.tipo !== 'qrcode' && el.tipo !== 'codigoBarras' && (
          <Num rotulo={el.tipo === 'linha' ? 'Espessura' : 'Borda'} prop="borda" unidade="" valor={el.borda || 0} passo={1} min={0} max={6} onChange={(v) => onChange({ borda: v }, 'borda')} />
        )}
        {(el.tipo === 'texto' || el.tipo === 'caixa' || el.tipo === 'senha') && <Num rotulo="Cantos arredondados" prop="raio" valor={el.raio || 0} passo={0.5} min={0} max={20} onChange={(v) => onChange({ raio: v }, 'raio')} />}
      </div>

      <div>
        <span className="text-[11px] font-semibold text-muted">Posição e tamanho (mm, a partir do canto de cima à esquerda)</span>
        <div className="grid grid-cols-2 gap-1.5 mt-1">
          <Num rotulo="X (lado)" prop="x" valor={el.x} onChange={(v) => onChange({ x: v }, 'x')} />
          <Num rotulo="Y (altura)" prop="y" valor={el.y} onChange={(v) => onChange({ y: v }, 'y')} />
          <Num rotulo="Largura" prop="w" valor={el.w} min={0.2} onChange={(v) => onChange({ w: v }, 'w')} />
          <Num rotulo="Altura" prop="h" valor={el.h} min={0.2} onChange={(v) => onChange({ h: v }, 'h')} />
        </div>
      </div>
      <BotoesAlinhar onAlinhar={onAlinhar} rotulo={`Posicionar na ${doc === 'etiqueta' ? 'etiqueta' : 'folha'}`} />
      {doc === 'etiqueta' && el.tipo === 'texto' && <p className="text-[11.5px] text-muted">Dica: se a informação vier vazia na OS (ex.: sem qualidade da peça), a linha não é impressa.</p>}
    </div>
  );
}

const DESIGNER_CSS = `
.de-folha { position: absolute; left: 0; top: 0; user-select: none; }
.de-el { cursor: move; outline: 1px dashed transparent; outline-offset: 0; }
.de-contornos .de-el { outline-color: rgba(0, 113, 227, .35); }
.de-el:hover { outline: 1px solid rgba(0, 113, 227, .8); }
.de-el.me-linha, .de-el.me-caixa { min-height: 1px; min-width: 1px; }
.de-oculto { opacity: .25; }
.de-folha .me-vazio { color: #5f5f5f; opacity: 1; }
`;
