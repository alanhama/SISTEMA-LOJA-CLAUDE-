/**
 * Tradução das respostas da SEFAZ/prefeitura/emissor para português simples, com o próximo passo.
 * Códigos da tabela "Motivos de Não Atendimento" do MOC (os mais comuns em lojas de celular).
 */

const REJEICOES: Record<string, string> = {
  '110': 'Uso denegado: a SEFAZ bloqueou esta nota por irregularidade cadastral (da loja ou do cliente). Fale com o contador.',
  '204': 'A SEFAZ já tem esta nota (duplicidade). Consulte a nota em vez de emitir outra.',
  '539': 'Este número de nota já foi usado com outro conteúdo. Consulte a nota; se precisar, o contador pode inutilizar a numeração.',
  '213': 'O CNPJ do certificado digital não é o mesmo da loja. Envie o certificado A1 do CNPJ que emite as notas.',
  '280': 'Certificado digital inválido. Confira se o certificado A1 enviado ao emissor é o correto e está dentro da validade.',
  '281': 'Certificado digital vencido ou ainda não válido. Renove o certificado A1 e envie de novo ao emissor.',
  '225': 'A nota foi montada com algum campo em formato errado. Confira os dados do produto e do cliente.',
  '778': 'O NCM informado não existe na tabela oficial. Corrija o NCM no cadastro do produto (o contador confirma o código).',
  '707': 'NFC-e só serve para venda dentro do estado. Para cliente de outro estado, emita NF-e.',
  '789': 'NFC-e não pode ser para cliente com inscrição estadual (empresa contribuinte). Emita NF-e.',
  '327': 'O CFOP não é de devolução. A nota de devolução precisa de CFOP de devolução (ex.: 1.202) — o contador confirma.',
  '462': 'O código de segurança da NFC-e (CSC) não está cadastrado para este ambiente. Gere o CSC no portal da SEFAZ e cadastre no emissor.',
  '464': 'O código de segurança da NFC-e (CSC) não confere. Confira o CSC e o ID cadastrados no emissor.',
  '704': 'A data/hora da NFC-e ficou atrasada. Confira o relógio do computador e emita de novo.',
  '217': 'A SEFAZ não encontrou esta nota.',
  '218': 'Esta nota já está cancelada na SEFAZ.',
  '302': 'Uso denegado: o cliente está com irregularidade fiscal na SEFAZ.',
  '598': 'O total da nota não bate com a soma dos itens. Confira descontos e valores.',
  '501': 'O prazo para cancelar esta nota já passou.',
};

export function traduzirMensagem(msg: string): string {
  const m = String(msg || '').trim();
  if (!m) return 'Sem detalhes do emissor.';
  const cod = /(?:rejei[cç][aã]o|c[oó]digo|cStat)\D{0,6}(\d{3})/i.exec(m)?.[1] || /^(\d{3})\s*[-:]/.exec(m)?.[1];
  if (cod && REJEICOES[cod]) return `${REJEICOES[cod]} (SEFAZ ${cod}: ${m.replace(/^\d{3}\s*[-:]\s*/, '')})`;
  if (/HTTP Basic: Access denied|n[aã]o autorizado|unauthorized|401/i.test(m)) return 'O emissor recusou o token de acesso. Confira se colou o token certo (homologação ou produção) desta empresa.';
  if (/certificado/i.test(m) && /venc|expir/i.test(m)) return `Certificado digital vencido. Renove o A1 e envie ao emissor. (${m})`;
  if (/empresa_nao_habilitada|n[aã]o habilitad/i.test(m)) return `A empresa ainda não está habilitada no emissor para este tipo de nota. Ative no painel do emissor ou no cadastro automático. (${m})`;
  if (/permissao_negada|403/i.test(m)) return `Este token não tem permissão para esta empresa. (${m})`;
  if (/429|rate.?limit|muitas requisi/i.test(m)) return 'O emissor pediu para esperar um pouco (muitas requisições). Tente de novo em um minuto.';
  if (/timeout|tempo esgotado|ETIMEDOUT|ECONNRESET|ENOTFOUND|EAI_AGAIN|network|fetch failed/i.test(m)) return 'Sem resposta do emissor (internet ou serviço fora do ar). Nada foi perdido: o app consulta antes de tentar de novo.';
  return m;
}

/** Explicação simples de cada situação para a tela. */
export const STATUS_TEXTO: Record<string, string> = {
  processando: 'Aguardando autorização',
  verificando: 'Verificando resultado do envio',
  autorizado: 'Autorizada',
  rejeitado: 'Rejeitada — corrigir e enviar de novo',
  denegado: 'Uso denegado',
  cancelamento_pendente: 'Cancelamento em andamento',
  cancelado: 'Cancelada',
  erro: 'Não enviada (nada foi emitido)',
};
