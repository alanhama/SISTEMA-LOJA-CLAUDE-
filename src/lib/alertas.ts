import { formatarPrevisao, osAtrasada } from './prazo';
import type { DB } from './types';
import { daysBetween, nowISO, padNum, todayISO } from './format';

export interface Alerta {
  id: string;
  tipo: 'os' | 'estoque' | 'crm' | 'aniversario';
  titulo: string;
  texto: string;
  link: string;
  gravidade: 'info' | 'aviso' | 'critico';
}

export function calcularAlertas(db: Pick<DB, 'ordens' | 'produtos' | 'clientes'> & Partial<Pick<DB, 'pedidos'>>): Alerta[] {
  const out: Alerta[] = [];
  const hoje = todayISO();
  const agora = nowISO();
  for (const os of db.ordens) {
    if (os.status === 'pronta') {
      const dias = daysBetween(os.atualizadaEm, agora);
      if (dias >= 7)
        out.push({ id: 'osp' + os.id, tipo: 'os', titulo: `OS ${padNum(os.numero)} pronta há ${dias} dias`, texto: `${os.aparelho.marca} ${os.aparelho.modelo} aguardando retirada`, link: `/os/${os.id}`, gravidade: dias > 30 ? 'critico' : 'aviso' });
    } else if (osAtrasada(os)) {
      out.push({ id: 'osa' + os.id, tipo: 'os', titulo: `OS ${padNum(os.numero)} atrasada`, texto: `Previsão era ${formatarPrevisao(os.previsao)}`, link: `/os/${os.id}`, gravidade: 'critico' });
    }
  }
  const baixos = db.produtos.filter((p) => p.ativo && p.categoria !== 'servico' && p.categoria !== 'aparelho' && p.estoqueMin > 0 && p.estoque <= p.estoqueMin);
  if (baixos.length)
    out.push({ id: 'est', tipo: 'estoque', titulo: `${baixos.length} item(ns) com estoque baixo`, texto: baixos.slice(0, 3).map((p) => p.nome).join(', '), link: '/estoque?filtro=baixo', gravidade: 'aviso' });
  const aPedir = (db.pedidos || []).filter((p) => p.status === 'falta');
  if (aPedir.length)
    out.push({ id: 'ped', tipo: 'estoque', titulo: `${aPedir.length} peça(s) para pedir`, texto: aPedir.slice(0, 3).map((p) => p.descricao).join(', '), link: '/estoque?s=pedidos', gravidade: 'aviso' });
  const mmdd = hoje.slice(5);
  for (const c of db.clientes) {
    if (c.nascimento && c.nascimento.slice(5) === mmdd)
      out.push({ id: 'niver' + c.id, tipo: 'aniversario', titulo: `Aniversário de ${c.nome.split(' ')[0]} 🎂`, texto: 'Envie uma mensagem com um cupom especial', link: `/clientes/${c.id}`, gravidade: 'info' });
    for (const i of c.interacoes || [])
      if (i.tipo === 'lembrete' && !i.concluido && i.lembreteEm && i.lembreteEm <= hoje)
        out.push({ id: 'lem' + i.id, tipo: 'crm', titulo: `Lembrete: ${c.nome.split(' ')[0]}`, texto: i.texto, link: `/clientes/${c.id}`, gravidade: 'info' });
  }
  return out;
}
