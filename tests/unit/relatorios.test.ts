import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  comentarioRepeticao, corpoIssue, desofuscar, ignorarErro, impressaoDigital, limparDadosPessoais, normalizarMensagem, primeiroQuadro, tituloIssue, type Ocorrencia,
} from '../../electron/relatorios-nucleo';

const amb = { versao: '1.2.3', sistema: 'Windows 10.0.19045 x64', electron: '33.0.0', instalacao: '0f1e2d3c-aaaa-bbbb-cccc-1234567890ab' };

describe('relatórios de erro: dados pessoais', () => {
  it('remove e-mail, telefone, CPF, CNPJ, IMEI, chaves e pasta do usuário', () => {
    const t = limparDadosPessoais(
      'Cliente maria.silva@gmail.com (11) 98765-4321 CPF 123.456.789-09 CNPJ 12.345.678/0001-90 IMEI 356789012345678 ' +
        'chave sk-ant-api03-abcdefghijklmnop token ghp_abcdefghijklmnopqrstuvwxyz123456 Authorization: Bearer abc.def.ghijklmnop ' +
        'C:\\Users\\Joao\\AppData\\Roaming\\CellTech Pro /home/maria/app /Users/ana/Library ?key=segredo123&x=1',
    );
    for (const proibido of ['maria.silva', '98765', '123.456.789', '12.345.678', '356789012345678', 'abcdefghijklmnop', 'ghp_abc', 'Joao', '/home/maria', '/Users/ana', 'segredo123'])
      expect(t).not.toContain(proibido);
    expect(t).toContain('<email>');
    expect(t).toContain('<telefone>');
    expect(t).toContain('<cpf>');
    expect(t).toContain('<cnpj>');
    expect(t).toContain('C:\\Users\\<usuário>\\AppData');
    expect(t).toContain('/home/<usuário>/app');
    expect(t).toContain('?key=<oculto>&x=1');
  });

  it('mantém o texto técnico legível', () => {
    expect(limparDadosPessoais("TypeError: Cannot read properties of undefined (reading 'aparelho')")).toBe("TypeError: Cannot read properties of undefined (reading 'aparelho')");
    expect(limparDadosPessoais('at OSDetalhe (index-Bk3dE9.js:12:345)')).toBe('at OSDetalhe (index-Bk3dE9.js:12:345)');
  });
});

describe('relatórios de erro: agrupamento', () => {
  const pilha = (linha: number) => `TypeError: x\n    at salvarOS (file:///C:/Program%20Files/CellTech/resources/app.asar/dist/assets/index-AbC123xy.js:${linha}:17)\n    at onClick (x.js:1:1)`;

  it('o mesmo erro com números/ids diferentes e outra compilação gera a mesma impressão digital', () => {
    const a = impressaoDigital({ tipo: 'erro', mensagem: "OS 001234 não encontrada (id 'a1b2c3d4e5')", pilha: pilha(10) });
    const b = impressaoDigital({ tipo: 'erro', mensagem: "OS 004321 não encontrada (id 'ffee99887766')", pilha: pilha(999).replace('AbC123xy', 'ZzT987qq') });
    expect(a).toMatch(/^[0-9a-f]{8}$/);
    expect(a).toBe(b);
    expect(impressaoDigital({ tipo: 'erro', mensagem: 'Outro erro', pilha: pilha(10) })).not.toBe(a);
    expect(normalizarMensagem('Falha 123 em "Ana Lima" tel (11) 91234-5678')).toBe('Falha # em "…" tel #');
    expect(primeiroQuadro(pilha(10))).toBe('at salvarOS index');
  });

  it('relatos diferentes viram issues diferentes', () => {
    const r1 = impressaoDigital({ tipo: 'relato', mensagem: '', titulo: 'Botão imprimir', descricao: 'não faz nada' });
    const r2 = impressaoDigital({ tipo: 'relato', mensagem: '', titulo: 'Botão imprimir', descricao: 'imprime em branco' });
    expect(r1).not.toBe(r2);
  });

  it('ignora erros que não são defeito do programa', () => {
    expect(ignorarErro('ResizeObserver loop completed with undelivered notifications.')).toBe(true);
    expect(ignorarErro('AbortError: The user aborted a request.')).toBe(true);
    expect(ignorarErro("TypeError: Cannot read properties of undefined (reading 'x')")).toBe(false);
  });
});

describe('relatórios de erro: texto da issue', () => {
  const erro: Ocorrencia = {
    tipo: 'erro',
    origem: 'interface',
    mensagem: 'TypeError: falha ao salvar OS do cliente joao@x.com',
    pilha: 'at salvar (C:\\Users\\Joao\\app.js:1:2)',
    tela: '/os/abc',
    trilha: ['10:00 tela /os', '10:01 clique: Salvar'],
    data: '2026-10-16T12:00:00.000Z',
  };

  it('título com o código de agrupamento e corpo completo sem dados pessoais', () => {
    const fp = impressaoDigital(erro);
    const titulo = tituloIssue(erro, fp);
    expect(titulo).toMatch(new RegExp(`^\\[Erro automático\\] TypeError: falha ao salvar OS do cliente <email> \\(CT-${fp}\\)$`));
    const corpo = corpoIssue(erro, fp, amb);
    expect(corpo).toContain('| Versão do app | 1.2.3 |');
    expect(corpo).toContain('Windows 10.0.19045 x64 · Electron 33.0.0');
    expect(corpo).toContain('`/os/abc`');
    expect(corpo).toContain('- 10:01 clique: Salvar');
    expect(corpo).toContain('`0f1e2d3c`');
    expect(corpo).not.toContain('joao@x.com');
    expect(corpo).not.toContain('Joao');
    expect(corpo).not.toContain('1234567890ab');
  });

  it('relato traz descrição, passos e gravidade; repetição vira comentário curto', () => {
    const relato: Ocorrencia = { tipo: 'relato', origem: 'assistente', mensagem: 'Total errado', titulo: 'Total errado', descricao: 'Soma do PDV com desconto', passos: '1. PDV 2. desconto', gravidade: 'alta', data: erro.data };
    const fp = impressaoDigital(relato);
    expect(tituloIssue(relato, fp)).toBe(`[Relato] Total errado (CT-${fp})`);
    const corpo = corpoIssue(relato, fp, amb);
    expect(corpo).toContain('Relatado pelo assistente de IA');
    expect(corpo).toContain('| Gravidade | alta |');
    expect(corpo).toContain('### Como reproduzir');
    expect(comentarioRepeticao(erro, amb, 3, false)).toContain('3× desde o último aviso');
    expect(comentarioRepeticao(erro, amb, 1, true)).toContain('Voltou a ocorrer');
  });
});

describe('relatórios de erro: token do instalador', () => {
  it('o script de preparação grava o token ofuscado e o app recupera o original', () => {
    const raiz = path.resolve(__dirname, '..', '..');
    const destino = path.join(raiz, 'resources', 'relatorios', 'relatorios.json');
    const existia = fs.existsSync(destino) ? fs.readFileSync(destino) : null;
    try {
      const token = 'github_pat_TESTE1234567890abcdefghijklmnopqrstuvwxyz';
      execFileSync(process.execPath, [path.join(raiz, 'tools', 'preparar-relatorios.mjs')], { env: { ...process.env, CELLTECH_RELATORIOS_TOKEN: token, CELLTECH_RELATORIOS_REPO: 'dono/repo' }, cwd: os.tmpdir() });
      const j = JSON.parse(fs.readFileSync(destino, 'utf8'));
      expect(j.repo).toBe('dono/repo');
      expect(fs.readFileSync(destino, 'utf8')).not.toContain('github_pat_');
      expect(desofuscar(j.t)).toBe(token);
    } finally {
      if (existia) fs.writeFileSync(destino, existia);
      else fs.rmSync(destino, { force: true });
    }
  });
});
