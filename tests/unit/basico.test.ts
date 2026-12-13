import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import {
  money, maskPhone, maskCPFCNPJ, maskCEP, imeiValido, whatsappLink, fillTemplate, toCSV, matches, padNum, onlyDigits, addDays, daysBetween, escapeHtml, bytes, hexToRgb, diaLocal,
} from '../../src/lib/format';
import { parcelamento, liquidoCartao } from '../../src/lib/pdv';
import { defaultSettings } from '../../src/lib/defaults';
import { gerarChave, validarChave, statusLicenca, SEGREDO, DIAS_TESTE } from '../../src/lib/licenca';
import { analisarPanic, KB_BASE, PANIC_RULES } from '../../src/lib/kb';
import { brandTokens, contrastRatio, PALETA_SUGERIDA, contrastOn } from '../../src/lib/theme';
import { extrairJSON } from '../../src/ai/llm';
import { suportaEsforco, suportaFallback, PROVEDORES } from '../../src/ai/providers';

describe('formatação', () => {
  it('formata moeda brasileira', () => {
    expect(money(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
    expect(money(undefined).replace(/\s/g, ' ')).toBe('R$ 0,00');
  });
  it('aplica máscaras', () => {
    expect(maskPhone('11987654321')).toBe('(11) 98765-4321');
    expect(maskPhone('1133334444')).toBe('(11) 3333-4444');
    expect(maskCPFCNPJ('12345678909')).toBe('123.456.789-09');
    expect(maskCPFCNPJ('12345678000190')).toBe('12.345.678/0001-90');
    expect(maskCEP('01310100')).toBe('01310-100');
    expect(onlyDigits('a1b2-3')).toBe('123');
    expect(padNum(42)).toBe('000042');
  });
  it('dia local de uma venda gravada em UTC (venda às 21h30 continua em "Hoje")', () => {
    const tz = process.env.TZ;
    process.env.TZ = 'America/Sao_Paulo';
    try {
      expect(diaLocal('2026-10-27T00:30:00.000Z')).toBe('2026-10-26');
      expect(diaLocal('2026-10-26T15:00:00.000Z')).toBe('2026-10-26');
      expect(diaLocal('2026-11-01T02:59:00.000Z')).toBe('2026-10-31');
      expect(diaLocal('2026-10-26')).toBe('2026-10-26');
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });
  it('valida IMEI pelo algoritmo de Luhn', () => {
    expect(imeiValido('356789123456780')).toBe(true);
    expect(imeiValido('356789123456783')).toBe(false);
    expect(imeiValido('12345')).toBe(false);
    expect(imeiValido('35-678912-345678-0')).toBe(true);
  });
  it('monta link do WhatsApp com DDI e sem telefone', () => {
    expect(whatsappLink('(11) 98765-4321', 'Olá')).toBe('https://wa.me/5511987654321?text=Ol%C3%A1');
    expect(whatsappLink('5511987654321', 'x')).toBe('https://wa.me/5511987654321?text=x');
    expect(whatsappLink('', 'x')).toBe('https://wa.me/?text=x');
  });
  it('preenche modelos de mensagem e mantém variáveis desconhecidas', () => {
    expect(fillTemplate('Oi {cliente}, OS {os} {x}', { cliente: 'Ana', os: '001' })).toBe('Oi Ana, OS 001 {x}');
  });
  it('gera CSV com BOM, separador ; e aspas escapadas', () => {
    const csv = toCSV([['a', 'b"c'], [1, 2]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('"a";"b""c"\n"1";"2"');
  });
  it('busca sem acentos e por múltiplos termos', () => {
    expect(matches('joao silva', 'João da Silva')).toBe(true);
    expect(matches('joao maria', 'João da Silva')).toBe(false);
    expect(matches('', 'qualquer')).toBe(true);
  });
  it('datas, escape e bytes', () => {
    expect(daysBetween('2026-01-01T00:00:00Z', addDays('2026-01-01T00:00:00Z', 90))).toBe(90);
    expect(escapeHtml('<b>"x"&</b>')).toBe('&lt;b&gt;&quot;x&quot;&amp;&lt;/b&gt;');
    expect(bytes(1536)).toBe('1.5 KB');
    expect(hexToRgb('#0071e3')).toEqual([0, 113, 227]);
    expect(hexToRgb('#fff')).toEqual([255, 255, 255]);
  });
});

describe('parcelamento no cartão', () => {
  const s = defaultSettings();
  it('1x sem juros e repasse correto da taxa nas demais', () => {
    const p = parcelamento(s, 1000);
    expect(p).toHaveLength(12);
    expect(p[0]).toMatchObject({ n: 1, total: 1000, semJuros: true });
    // total = valor / (1 - taxa): a loja recebe o líquido integral
    const p10 = p[9];
    expect(p10.total).toBeCloseTo(1000 / (1 - s.pdv.taxasCredito[9] / 100), 1);
    expect(p10.total * (1 - s.pdv.taxasCredito[9] / 100)).toBeCloseTo(1000, 0);
    expect(p10.parcela).toBeCloseTo(p10.total / 10, 1);
  });
  it('sem repasse de juros o total não muda', () => {
    const p = parcelamento({ ...s, pdv: { ...s.pdv, repassarJuros: false } }, 500);
    expect(p.every((x) => x.total === 500)).toBe(true);
  });
  it('respeita parcelas sem juros e o máximo de parcelas', () => {
    const p = parcelamento({ ...s, pdv: { ...s.pdv, parcelasSemJuros: 3 } }, 300, 6);
    expect(p).toHaveLength(6);
    expect(p[2]).toMatchObject({ total: 300, parcela: 100 });
    expect(p[3].total).toBeGreaterThan(300);
    expect(parcelamento(s, 0)).toEqual([]);
  });
  it('calcula líquido do cartão', () => {
    expect(liquidoCartao(s, 100, 'debito')).toBeCloseTo(100 - s.pdv.taxaDebito, 5);
  });
});

describe('licença', () => {
  it('gera a mesma chave do script do fornecedor (SHA-256 do Node)', () => {
    const doc = '12345678000190';
    const hex = crypto.createHash('sha256').update(`${doc}|${SEGREDO}`).digest('hex');
    const ALF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 20; i++) out += ALF[parseInt(hex.slice(i * 2, i * 2 + 2), 16) % ALF.length];
    expect(gerarChave('12.345.678/0001-90')).toBe(`CTP-${out.match(/.{5}/g)!.join('-')}`);
  });
  it('valida e expira avaliação', () => {
    const chave = gerarChave('12345678909');
    expect(validarChave('123.456.789-09', chave.toLowerCase())).toBe(true);
    expect(validarChave('12345678900', chave)).toBe(false);
    expect(statusLicenca('12345678909', chave, '2000-01-01').ativa).toBe(true);
    const velho = new Date(Date.now() - (DIAS_TESTE + 1) * 86400000).toISOString();
    expect(statusLicenca('', '', velho).expirada).toBe(true);
    expect(statusLicenca('', '', new Date().toISOString())).toMatchObject({ ativa: false, expirada: false, diasRestantes: DIAS_TESTE });
  });
});

describe('analisador de panic log', () => {
  it('identifica sensor ausente mic1 e o modelo', () => {
    const r = analisarPanic('panic(cpu 1 caller 0x1): userspace watchdog timeout: no successful checkins from com.apple.thermalmonitord\nMissing sensor(s): mic1\nproduct: iPhone11,8');
    expect(r.resultados[0].regra.id).toBe('mic1');
    expect(r.resultados.map((x) => x.regra.id)).toContain('thermal-wdt');
    expect(r.sensores).toEqual(['mic1']);
    expect(r.produto).toBe('iPhone11,8');
  });
  it('lê o panicString de arquivos .ips (JSON)', () => {
    const ips = JSON.stringify({ bug_type: '210', product: 'iPhone12,1', panicString: 'panic(cpu 0): SEP Panic: something\nMissing sensor(s): TG0B\n' });
    const ids = analisarPanic(ips).resultados.map((x) => x.regra.id);
    expect(ids).toEqual(expect.arrayContaining(['sep', 'tg0b']));
  });
  it('ignora a lista de kexts carregados (evita falso positivo)', () => {
    const r = analisarPanic('panic(cpu 0): Kernel data abort.\nloaded kexts:\ncom.apple.driver.AppleSMC\ncom.apple.driver.AppleARMPMU\ncom.apple.driver.AppleHPM');
    expect(r.resultados.map((x) => x.regra.id)).toEqual(['kernel-abort']);
  });
  it('base e regras bem formadas', () => {
    expect(PANIC_RULES.length).toBeGreaterThan(15);
    for (const e of KB_BASE) {
      expect(e.titulo).toBeTruthy();
      expect(e.causas.length).toBeGreaterThan(0);
      expect(e.solucoes.length).toBeGreaterThan(0);
    }
    expect(new Set(KB_BASE.map((e) => e.id)).size).toBe(KB_BASE.length);
  });
});

describe('cores da marca (contraste WCAG)', () => {
  const superficies = { claro: [[255, 255, 255], [245, 245, 247], [242, 242, 247]], escuro: [[0, 0, 0], [22, 22, 24]] } as const;
  type C = [number, number, number];
  const tinta = (marca: C, fundo: C, a: number) => fundo.map((v, i) => marca[i] * a + v * (1 - a)) as C;
  const verificar = (hex: string) => {
    for (const dark of [false, true]) {
      const t = brandTokens(hex, dark);
      expect(contrastRatio(t.fg, t.brand), `texto sobre ${hex}`).toBeGreaterThanOrEqual(4.5);
      for (const s of superficies[dark ? 'escuro' : 'claro']) {
        expect(contrastRatio(t.ink, s as C), `${hex} como texto (${dark ? 'escuro' : 'claro'})`).toBeGreaterThanOrEqual(4.5);
        // chips e botões "tinted" (marca a 10–15% sobre o fundo)
        for (const a of [0.1, 0.15]) expect(contrastRatio(t.ink, tinta(t.brand, s as C, a)), `${hex} sobre tinta ${a}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  };
  it('todas as cores da paleta sugerida são legíveis nos dois temas', () => PALETA_SUGERIDA.forEach(verificar));
  it('qualquer cor escolhida pelo lojista vira tons legíveis (500 cores aleatórias)', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 500; i++) verificar('#' + Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0'));
    ['#ffffff', '#000000', '#ffff00', '#00ff00', '#808080'].forEach(verificar);
  });
  it('cor inválida cai no padrão sem quebrar', () => {
    expect(brandTokens('xyz', false).brand).toEqual([0, 113, 227]);
    expect(contrastOn('#ffcc00')).toBe('#111113');
    expect(contrastOn('#0071e3')).toBe('#ffffff');
  });
});

describe('utilitários de IA', () => {
  it('extrai JSON de respostas com texto ao redor e cercas de código', () => {
    expect(extrairJSON('Claro! ```json\n{"a": {"b": "x}y"}, "c": [1,2]}\n``` fim')).toEqual({ a: { b: 'x}y' }, c: [1, 2] });
    expect(extrairJSON('sem json')).toBeNull();
    expect(extrairJSON('{quebrado')).toBeNull();
  });
  it('identifica recursos por modelo', () => {
    expect(suportaEsforco('claude-opus-5-5')).toBe(true);
    expect(suportaEsforco('claude-haiku-4-5')).toBe(false);
    expect(suportaEsforco('gpt-teste')).toBe(false);
    expect(suportaFallback('claude-opus-5-5')).toBe(true);
    expect(suportaFallback('claude-haiku-5-5')).toBe(false);
  });
  it('catálogo de provedores consistente', () => {
    expect(new Set(PROVEDORES.map((p) => p.id)).size).toBe(PROVEDORES.length);
    expect(PROVEDORES.find((p) => p.id === 'anthropic')!.modeloPadrao).toBe('claude-opus-5-5');
    for (const p of PROVEDORES) if (p.id !== 'custom') expect(p.baseUrl).toMatch(/^https?:\/\//);
  });
});

describe('garantia gerada pelo checklist de entrada', () => {
  const ordem = ['Liga', 'Tela / Display', 'Conector de carga', 'Wi-Fi / Bluetooth'];
  it('aparelho ligado: separa funcionando, com defeito e não testado', async () => {
    const { resumoEntrada, clausulasEntrada } = await import('../../src/lib/checklist');
    const r = resumoEntrada({ checklist: { Liga: 'ok', 'Tela / Display': 'ok', 'Conector de carga': 'ok', 'Wi-Fi / Bluetooth': 'defeito' } }, ordem);
    expect(r).toMatchObject({ condicao: 'ligado', ok: ['Liga', 'Tela / Display', 'Conector de carga'], defeito: ['Wi-Fi / Bluetooth'], naoTestado: [] });
    const c = clausulasEntrada(r, ['Troca de tela']);
    expect(c.alerta).toBeUndefined();
    expect(c.clausulas[0]).toBe('A garantia cobre exclusivamente: Troca de tela.');
    expect(c.clausulas.join(' ')).toContain('defeito na entrada: Wi-Fi / Bluetooth');
  });
  it('aparelho desligado: nada conta como testado e a garantia traz a ressalva', async () => {
    const { resumoEntrada, clausulasEntrada, checklistParaCondicao } = await import('../../src/lib/checklist');
    const checklist = checklistParaCondicao({ Liga: 'ok', 'Tela / Display': 'ok', 'Conector de carga': 'defeito', 'Wi-Fi / Bluetooth': 'nt' }, 'desligado');
    expect(checklist).toEqual({ Liga: 'defeito', 'Tela / Display': 'nt', 'Conector de carga': 'defeito', 'Wi-Fi / Bluetooth': 'nt' });
    const r = resumoEntrada({ checklist: { ...checklist, 'Tela / Display': 'ok' }, entrada: 'desligado' }, ordem);
    expect(r.ok).toEqual([]); // mesmo um "ok" salvo não vale sem teste possível
    expect(r.naoTestado).toEqual(['Tela / Display', 'Wi-Fi / Bluetooth']);
    const c = clausulasEntrada(r, ['Troca do conector de carga'], 'sem imagem');
    expect(c.alerta).toContain('Aparelho recebido DESLIGADO');
    expect(c.alerta).toContain('(sem imagem)');
    expect(c.alerta).toContain('não se responsabiliza');
    expect(c.clausulas.at(-1)).toContain('O serviço executado e as peças substituídas continuam cobertos');
  });
  it('OS antigas sem condição de entrada são tratadas como ligadas', async () => {
    const { resumoEntrada } = await import('../../src/lib/checklist');
    expect(resumoEntrada({ checklist: { Liga: 'ok' } }, ordem).condicao).toBe('ligado');
  });
});
