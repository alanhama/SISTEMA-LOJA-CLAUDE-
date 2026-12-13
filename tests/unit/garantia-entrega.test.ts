import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore, pagoOS } from '../../src/lib/store';
import { emptyDB } from '../../src/lib/defaults';
import type { OS, Usuario } from '../../src/lib/types';
import { nowISO, todayISO, uid } from '../../src/lib/format';

vi.mock('../../src/print/engine', () => ({ imprimir: vi.fn(), imprimirDireto: vi.fn(async () => undefined) }));
import { entregarEImprimirGarantia } from '../../src/print/acoes';
import { imprimirDireto } from '../../src/print/engine';

const admin: Usuario = { id: 'u1', nome: 'Admin', pin: '', role: 'admin', comissaoVenda: 0, comissaoServico: 0, ativo: true };
const S = () => useStore.getState();
const os = (p: Partial<OS> = {}): OS => ({
  id: uid(), numero: 0, criadaEm: nowISO(), atualizadaEm: nowISO(), clienteId: 'c1',
  aparelho: { tipo: 'celular', marca: 'Apple', modelo: 'iPhone 11', cor: '', imei: '', serial: '', senhaTipo: 'nenhuma', senha: '', padrao: [], acessorios: '', estado: '' },
  checklist: {}, defeito: 'Tela', laudo: '', observacoes: '', itens: [{ id: 'i1', tipo: 'servico', descricao: 'Troca de tela', qtd: 1, preco: 300, custo: 0 }], desconto: 0, status: 'em_reparo', prioridade: 'normal', previsao: todayISO(),
  garantiaDias: 90, pagamentos: [], sinal: 0, historico: [], fotos: [], ...p,
});

beforeEach(() => {
  S().replaceAll({ ...emptyDB(), usuarios: [admin] });
  S().login('u1');
});

describe('botão Garantia', () => {
  it('marca a OS como entregue, registra o que faltava pagar e imprime direto', async () => {
    const o = S().salvarOS(os({ sinal: 100 }));
    await entregarEImprimirGarantia(o);
    const fim = S().ordens.find((x) => x.id === o.id)!;
    expect(fim.status).toBe('entregue');
    expect(pagoOS(fim)).toBe(300);
    expect(imprimirDireto).toHaveBeenCalledWith('garantia', expect.stringContaining('Garantia OS'), expect.any(Function), ['a4', 'termica']);
    // reimprimir não cobra de novo
    await entregarEImprimirGarantia(fim);
    expect(pagoOS(S().ordens.find((x) => x.id === o.id)!)).toBe(300);
  });
  it('OS cancelada não imprime garantia', async () => {
    const o = S().salvarOS(os({ status: 'cancelada' }));
    vi.mocked(imprimirDireto).mockClear();
    await entregarEImprimirGarantia(o);
    expect(imprimirDireto).not.toHaveBeenCalled();
    expect(S().ordens.find((x) => x.id === o.id)!.status).toBe('cancelada');
  });
});
