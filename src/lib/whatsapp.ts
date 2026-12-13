import type { MensagemTipo, OS } from './types';
import { useStore, totalOS } from './store';
import { fillTemplate, money, padNum, whatsappLink } from './format';
import { openExternal } from './bridge';
import { toast } from '../components/ui';

export function enviarWhatsOS(os: OS, tipo: MensagemTipo) {
  const s = useStore.getState();
  const c = s.clientes.find((x) => x.id === os.clienteId);
  if (!c?.telefone) return toast.error('Cliente sem telefone cadastrado.');
  const texto = fillTemplate(s.settings.mensagens[tipo], {
    cliente: c.nome.split(' ')[0],
    os: padNum(os.numero),
    aparelho: `${os.aparelho.marca} ${os.aparelho.modelo}`.trim(),
    valor: money(totalOS(os)),
    servicos: os.itens.map((i) => i.descricao).join(', ') || os.laudo || '-',
    garantia: os.garantiaDias,
    loja: s.settings.loja.nome,
  });
  s.addInteracao(c.id, { tipo: 'whatsapp', texto: `[OS ${padNum(os.numero)}] ${texto}` });
  openExternal(whatsappLink(c.telefone, texto));
}

export function enviarWhatsCliente(clienteId: string, tipo: MensagemTipo, extra: Record<string, string> = {}) {
  const s = useStore.getState();
  const c = s.clientes.find((x) => x.id === clienteId);
  if (!c?.telefone) return toast.error('Cliente sem telefone cadastrado.');
  const texto = fillTemplate(s.settings.mensagens[tipo], { cliente: c.nome.split(' ')[0], loja: s.settings.loja.nome, ...extra });
  s.addInteracao(c.id, { tipo: 'whatsapp', texto });
  openExternal(whatsappLink(c.telefone, texto));
}
