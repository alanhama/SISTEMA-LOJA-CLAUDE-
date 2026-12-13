import type { KBEntry } from './types';

/**
 * Base de conhecimento técnico embarcada.
 * Os códigos e causas são os mais comuns observados em bancada — sempre confirme com testes.
 */

const r = (codigo: string, titulo: string, descricao: string, causas: string[], solucoes: string[], gravidade: KBEntry['gravidade'] = 'media', tags: string[] = []): KBEntry => ({
  id: `rest-${codigo}`,
  categoria: 'restauracao',
  codigo,
  titulo,
  plataforma: 'ios',
  descricao,
  causas,
  solucoes,
  gravidade,
  tags: ['itunes', 'finder', '3utools', 'restauração', ...tags],
});

const USB = ['Trocar o cabo por um original/MFi', 'Usar porta USB traseira (direto na placa-mãe), sem hub', 'Testar em outro computador'];
const DFU = 'Colocar o aparelho em modo DFU e restaurar novamente';
const SERVIDOR = [
  'Verificar data/hora do computador',
  'Remover entradas "gs.apple.com" do arquivo hosts',
  'Desativar temporariamente antivírus/firewall/VPN',
  'Conferir se o firmware ainda está assinado pela Apple (aba Firmwares)',
];

export const KB_RESTAURACAO: KBEntry[] = [
  r('1', 'Erro 1 / -1 — Falha de baseband', 'Erro de comunicação com o modem (baseband) durante a restauração.', ['Firmware incompatível ou downgrade', 'Falha no chip de baseband/modem', 'Linhas de alimentação do baseband'], ['Restaurar com o firmware mais recente assinado', DFU, 'Persistindo: diagnóstico de placa (baseband)'], 'alta', ['baseband', 'placa']),
  r('2', 'Erro 2 — Firmware/hardware', 'Problema no arquivo IPSW ou em componentes de hardware.', ['IPSW corrompido ou modificado', 'Falha de hardware'], ['Baixar o IPSW novamente (verificação SHA1)', DFU], 'media'),
  r('3', 'Erro 3 — Modem / comunicação', 'Falha de comunicação com o modem, geralmente hardware.', ['Placa do modem', 'Oxidação na placa'], ['Restaurar em DFU com firmware atual', 'Inspecionar oxidação', 'Diagnóstico de placa'], 'alta', ['baseband']),
  r('4', 'Erro 4 — Conexão com servidores', 'Não foi possível se comunicar com os servidores da Apple.', ['Bloqueio de rede/firewall', 'Problema temporário nos servidores'], SERVIDOR),
  r('6', 'Erro 6 — Software de segurança / botões', 'Interferência de software de segurança ou botão travado.', ['Antivírus bloqueando', 'Botão power/home preso'], ['Desativar software de segurança', 'Verificar botões', DFU]),
  r('9', 'Erro 9 — Aparelho desconectou', 'O aparelho perdeu a conexão USB ou reiniciou inesperadamente durante a restauração (kernel panic).', ['Cabo/porta USB', 'Falha de NAND (memória)', 'Kernel panic durante o processo', 'Bateria fraca'], [...USB, DFU, 'Persistindo: suspeitar de NAND — teste de memória/reballing'], 'alta', ['nand', 'usb']),
  r('10', 'Erro 10 — Firmware de baixo nível ausente', 'O IPSW não contém o firmware de baixo nível necessário (tentativa de downgrade).', ['Tentativa de instalar versão antiga'], ['Restaurar com a versão mais recente assinada', 'Atualizar o iTunes/Finder/Apple Devices']),
  r('11', 'Erro 11 — Arquivos ausentes no IPSW', 'O arquivo IPSW está incompleto (BBFW ausente).', ['Download corrompido', 'IPSW modificado'], ['Excluir e baixar o IPSW novamente', 'Usar o download automático com verificação SHA1']),
  r('13', 'Erro 13 — USB / versão beta', 'Problema de comunicação USB ou tentativa de instalar beta em computador antigo.', ['Cabo/porta USB', 'Firmware beta incompatível'], [...USB, 'Atualizar o sistema do computador']),
  r('14', 'Erro 14 — Arquivo/conexão', 'IPSW corrompido, falta de espaço ou problema de cabo.', ['IPSW corrompido', 'Pouco espaço no disco do PC', 'Cabo USB', 'NAND com falha'], ['Baixar o IPSW novamente', 'Liberar espaço em disco', ...USB, DFU], 'media', ['nand']),
  r('17', 'Erro 17 — Servidor de atualização', 'Tentativa de atualizar para um firmware personalizado ou bloqueio de servidor.', ['Firmware não oficial', 'Hosts/firewall'], SERVIDOR),
  r('21', 'Erro 21 — DFU / hardware', 'Problema de hardware ou segurança durante a restauração.', ['Bateria', 'Software de segurança', 'Placa'], ['Restaurar em modo DFU', 'Testar com bateria em bom estado', 'Desativar segurança']),
  r('26', 'Erro 26 — Firmware incorreto', 'O IPSW não corresponde ao modelo do aparelho.', ['IPSW de outro modelo/identificador'], ['Conferir o identificador (ex.: iPhone14,2) e baixar o IPSW correto']),
  r('27', 'Erro 27 — Hardware', 'Problema de hardware detectado durante a restauração.', ['Placa', 'Bateria'], ['Trocar bateria para teste', DFU, 'Diagnóstico de placa'], 'alta'),
  r('29', 'Erro 29 — Bateria', 'Muito associado a bateria defeituosa ou paralela incompatível.', ['Bateria não original/defeituosa', 'Conector da bateria'], ['Substituir a bateria por uma de qualidade', 'Restaurar novamente'], 'media', ['bateria']),
  r('35', 'Erro 35 — Permissões (macOS)', 'Permissões incorretas na pasta de mídia do iTunes/Música.', ['Permissões da pasta'], ['Corrigir permissões da pasta de mídia', 'Usar outro usuário do macOS'], 'baixa'),
  r('40', 'Erro 40 — Memória NAND', 'Falha na memória interna do aparelho.', ['NAND danificada', 'Solda da NAND'], ['Restaurar em DFU', 'Persistindo: reparo/troca de NAND'], 'alta', ['nand']),
  r('47', 'Erro 47 — Hardware', 'Falha de hardware, frequentemente ligada a modem/placa.', ['Placa lógica'], ['Diagnóstico de placa'], 'alta'),
  r('53', 'Erro 53 — Touch ID', 'Falha de validação do sensor Touch ID (pareamento com a placa).', ['Botão/sensor Touch ID trocado ou danificado', 'Flex do Touch ID'], ['Reinstalar o sensor original', 'Verificar flex/conector do Touch ID'], 'alta', ['touch id']),
  r('56', 'Erro 56 — Touch ID / NFC', 'Problema de hardware relacionado a Touch ID ou NFC.', ['Sensor Touch ID', 'Chip NFC', 'Flex da tela/home'], ['Testar com sensor e flex originais', 'Diagnóstico NFC'], 'alta', ['nfc']),
  r('1015', 'Erro 1015 — Downgrade', 'Tentativa de instalar versão anterior ou baseband incompatível.', ['Downgrade não permitido'], ['Restaurar com a versão atual assinada', 'Sair do modo recovery e restaurar novamente']),
  r('1600', 'Erros 1600–1604 — DFU/Recovery', 'Falha ao entrar ou permanecer em DFU/Recovery durante o processo.', ['Cabo/porta', 'Driver USB', 'Firmware'], [...USB, 'Reinstalar drivers Apple Mobile Device', DFU]),
  r('1611', 'Erro 1611 — Comunicação', 'Comunicação interrompida em modo recovery.', ['Cabo/porta', 'Software de segurança'], [...USB, DFU]),
  r('1667', 'Erro 1667–1669 — Bateria/Hardware', 'Problemas de alimentação durante a restauração.', ['Bateria fraca ou defeituosa', 'Circuito de carga'], ['Carregar o aparelho por 30 min', 'Substituir bateria', DFU], 'media', ['bateria']),
  r('2005', 'Erros 2001–2011 — Conexão USB', 'Falha de comunicação USB entre aparelho e computador.', ['Cabo', 'Porta', 'Conector Lightning/USB-C sujo ou danificado', 'Driver'], [...USB, 'Limpar/trocar o conector de carga do aparelho', 'Reinstalar drivers']),
  r('3004', 'Erros 3000–3999 — Servidores Apple', 'Não foi possível acessar gs.apple.com/albert.apple.com.', ['Firewall/proxy', 'Hosts', 'Firmware não assinado (3194)'], SERVIDOR),
  r('3194', 'Erro 3194 — Firmware não assinado', 'A Apple não está mais assinando essa versão ou o servidor está bloqueado.', ['Versão não assinada', 'Hosts redirecionando gs.apple.com'], ['Usar a versão mais recente assinada', ...SERVIDOR]),
  r('4005', 'Erro 4005 — Falha crítica', 'Erro crítico durante a atualização/restauração.', ['Cabo/porta', 'Firmware', 'NAND ou placa'], [...USB, DFU, 'Persistindo: diagnóstico de NAND/placa'], 'alta', ['nand']),
  r('4013', 'Erro 4013 / 4014 — Aparelho desconectou', 'O aparelho desconectou ou não concluiu a atualização. Muito comum em falha de placa/NAND.', ['Cabo/porta USB', 'NAND', 'Falha de placa (alimentação)', 'Kernel panic durante a restauração'], [...USB, 'Atualizar o computador e o iTunes/Finder', DFU, 'Persistindo: análise de placa (curto, NAND, CPU)'], 'alta', ['nand', 'placa']),
  r('4000', 'Erro 4000 — Falha ao atualizar', 'A atualização não pôde ser concluída.', ['Pouco armazenamento', 'Bateria baixa', 'Senha/bloqueio'], ['Desbloquear o aparelho', 'Liberar armazenamento', 'Restaurar em modo recovery']),
  r('4037', 'Erro 4037 — Aparelho bloqueado', 'O aparelho está bloqueado com senha e não pode ser atualizado.', ['Senha ativa'], ['Desbloquear o aparelho ou usar restauração completa (apaga dados)'], 'baixa'),
  r('9006', 'Erro 9006 — Download do software', 'Falha ao baixar o firmware.', ['Firewall/proxy', 'Pasta temporária', 'Conexão instável'], ['Baixar o IPSW pela aba Firmwares e restaurar manualmente', 'Desativar firewall']),
  r('0xE8000015', 'Erro 0xE8000015 — Não reconhecido', 'O computador não reconhece o aparelho.', ['Driver Apple Mobile Device', 'Confiança não autorizada', 'Cabo'], ['Reinstalar drivers (Apple Devices/iTunes)', 'Tocar em "Confiar" no aparelho', ...USB], 'baixa'),
  r('0xE800000A', 'Erro 0xE800000A — Serviço de dispositivo', 'Problema no serviço Apple Mobile Device do computador.', ['Serviço parado', 'Driver corrompido'], ['Reiniciar o serviço Apple Mobile Device', 'Reinstalar Apple Devices/iTunes'], 'baixa'),
];

/* --------------------------------- Panic log --------------------------------- */

export interface PanicRule {
  id: string;
  padrao: RegExp;
  titulo: string;
  componente: string;
  explicacao: string;
  acoes: string[];
  gravidade: KBEntry['gravidade'];
}

export const PANIC_RULES: PanicRule[] = [
  {
    id: 'mic1',
    padrao: /missing sensor\(s\):[^\n]*\bmic1\b/i,
    titulo: 'Sensor ausente: mic1',
    componente: 'Flex do conector de carga (microfone inferior)',
    explicacao: 'O thermalmonitord não recebe leitura do mic1. Na maioria dos modelos (8 ao 11) o mic1 fica no flex do conector de carga. Aparelho reinicia a cada ~3 minutos.',
    acoes: ['Testar com flex de carga novo/original', 'Inspecionar o conector do flex na placa', 'Verificar oxidação no flex'],
    gravidade: 'media',
  },
  {
    id: 'mic2',
    padrao: /missing sensor\(s\):[^\n]*\bmic2\b/i,
    titulo: 'Sensor ausente: mic2',
    componente: 'Flex do power/volume ou flex superior (microfone superior)',
    explicacao: 'O microfone mic2 não responde. Normalmente está no flex dos botões/power ou flex superior, conforme o modelo.',
    acoes: ['Substituir/testar o flex do power e volume', 'Verificar conector na placa'],
    gravidade: 'media',
  },
  {
    id: 'prs0',
    padrao: /missing sensor\(s\):[^\n]*\bPrs0\b/i,
    titulo: 'Sensor ausente: Prs0 (barômetro)',
    componente: 'Barômetro — normalmente no flex do conector de carga',
    explicacao: 'O sensor de pressão (barômetro) não responde. Em vários iPhones ele está no flex do conector de carga.',
    acoes: ['Testar com flex de carga novo', 'Verificar oxidação e conector'],
    gravidade: 'media',
  },
  {
    id: 'tg0b',
    padrao: /missing sensor\(s\):[^\n]*\bTG0B\b/i,
    titulo: 'Sensor ausente: TG0B (temperatura da bateria)',
    componente: 'Bateria / conector da bateria',
    explicacao: 'O sensor de temperatura da bateria não é lido. Bateria paralela, flex da bateria danificado ou conector com problema.',
    acoes: ['Testar com outra bateria (de preferência original)', 'Verificar conector da bateria na placa'],
    gravidade: 'media',
  },
  {
    id: 'tg0v',
    padrao: /missing sensor\(s\):[^\n]*\bTG0V\b/i,
    titulo: 'Sensor ausente: TG0V',
    componente: 'Bateria / flex de carga (varia por modelo)',
    explicacao: 'Sensor de temperatura relacionado ao sistema de carga não responde.',
    acoes: ['Testar bateria e flex de carga', 'Verificar conectores'],
    gravidade: 'media',
  },
  {
    id: 'thermal-wdt',
    padrao: /no successful checkins from (com\.apple\.)?thermalmonitord/i,
    titulo: 'Watchdog do thermalmonitord',
    componente: 'Algum sensor periférico (ver lista "Missing sensor")',
    explicacao: 'O monitor térmico deixou de responder, quase sempre porque um sensor está ausente. Reinício em loop a cada ~3 minutos.',
    acoes: ['Procurar a linha "Missing sensor(s)" no log', 'Desconectar periféricos um a um para isolar o defeito'],
    gravidade: 'media',
  },
  {
    id: 'i2c',
    padrao: /i2c\d*.*(_checkBusStatus|timeout|SCL|SDA)|_checkBusStatus.*i2c/i,
    titulo: 'Falha no barramento I²C',
    componente: 'Periférico na linha I²C (câmeras, flex de proximidade, tela, áudio)',
    explicacao: 'Algum componente não responde no barramento I²C indicado. O número do barramento ajuda a localizar o periférico no esquema elétrico.',
    acoes: ['Anotar o número do barramento (i2cN)', 'Desconectar câmeras/flex e testar', 'Consultar esquema elétrico do modelo'],
    gravidade: 'media',
  },
  {
    id: 'aop',
    padrao: /AOP (PANIC|nmi)|AOP.*watchdog/i,
    titulo: 'AOP Panic (coprocessador sempre-ativo)',
    componente: 'Sensores: flex de proximidade/Face ID, flex de carga ou tela',
    explicacao: 'O processador AOP gerencia sensores. Falhas em flex de sensores provocam esse panic.',
    acoes: ['Testar com flex de proximidade/ambiente original', 'Testar com outra tela', 'Testar flex de carga'],
    gravidade: 'media',
  },
  {
    id: 'ans',
    padrao: /\bANS2?\b.*(panic|Recoverable|timeout)|NVMe|AppleANS/i,
    titulo: 'Falha de armazenamento (ANS/NVMe)',
    componente: 'Memória NAND',
    explicacao: 'O controlador de armazenamento (ANS) reportou erro. Indica NAND com falha ou solda comprometida.',
    acoes: ['Restaurar em DFU (descartar software)', 'Persistindo: reparo de NAND/reballing'],
    gravidade: 'alta',
  },
  {
    id: 'sep',
    padrao: /SEP (Panic|panic)|AppleSEP|sepOS/i,
    titulo: 'SEP Panic (Secure Enclave)',
    componente: 'Secure Enclave / Face ID / Touch ID',
    explicacao: 'Falha no processador de segurança. Pode envolver Face ID, Touch ID ou a própria placa.',
    acoes: ['Testar com módulo Face ID/Touch ID original', 'Restaurar em DFU', 'Persistindo: placa'],
    gravidade: 'alta',
  },
  {
    id: 'baseband',
    padrao: /BBPanic|AppleBaseband\w*.*(panic|fail|timeout)|baseband.*(panic|crash|timeout)/i,
    titulo: 'Panic de baseband',
    componente: 'Modem / baseband',
    explicacao: 'O subsistema de rede celular gerou o panic.',
    acoes: ['Atualizar/restaurar firmware', 'Verificar sinal e IMEI no aparelho', 'Diagnóstico do baseband'],
    gravidade: 'alta',
  },
  {
    id: 'wdt',
    padrao: /WDT timeout|watchdog timeout/i,
    titulo: 'WDT timeout',
    componente: 'Placa lógica (alimentação, CPU ou periférico travando)',
    explicacao: 'O watchdog de hardware expirou. Pode ser software, mas geralmente aponta para hardware.',
    acoes: ['Restaurar em DFU', 'Remover periféricos para isolar', 'Diagnóstico de consumo na fonte'],
    gravidade: 'alta',
  },
  {
    id: 'smc',
    padrao: /SMC PANIC|AppleSMC|SMC ASSERTION/i,
    titulo: 'SMC Panic',
    componente: 'Controle de energia (SMC/PMU), bateria ou flex de carga',
    explicacao: 'O controlador de gerenciamento de sistema reportou falha, normalmente ligada a energia.',
    acoes: ['Testar bateria e flex de carga', 'Medir consumo com fonte'],
    gravidade: 'media',
  },
  {
    id: 'pmu',
    padrao: /AppleARMPMU|PMU.*(fault|panic)|pmu fault/i,
    titulo: 'Falha de PMU (gerenciamento de energia)',
    componente: 'CI de energia (PMU) ou linhas de alimentação',
    explicacao: 'O CI de gerenciamento de energia sinalizou falha.',
    acoes: ['Testar com outra bateria', 'Verificar curto nas linhas principais', 'Diagnóstico de placa'],
    gravidade: 'alta',
  },
  {
    id: 'tristar',
    padrao: /tristar|hydra|AppleTriStar|AppleHPM/i,
    titulo: 'Controlador USB/carga (Tristar/Hydra)',
    componente: 'CI de carga/USB (U2/Tristar/Hydra)',
    explicacao: 'Falha no circuito de carga/USB. Comum após uso de carregadores ruins.',
    acoes: ['Testar com flex de carga novo', 'Substituir CI Tristar/Hydra se necessário'],
    gravidade: 'alta',
  },
  {
    id: 'dcp',
    padrao: /\bDCP\b|AppleDCP|AppleCLCD/i,
    titulo: 'Coprocessador de tela (DCP)',
    componente: 'Tela / flex da tela',
    explicacao: 'O processador que controla o display relatou erro.',
    acoes: ['Testar com outra tela', 'Verificar conector da tela na placa'],
    gravidade: 'media',
  },
  {
    id: 'mesa',
    padrao: /AppleMesa/i,
    titulo: 'Sensor Touch ID (Mesa)',
    componente: 'Botão/sensor Touch ID e flex',
    explicacao: 'Falha de comunicação com o sensor biométrico.',
    acoes: ['Testar com sensor original', 'Verificar flex do home'],
    gravidade: 'media',
  },
  {
    id: 'audio',
    padrao: /AppleCS\d+|cs42l|audio codec|AppleAudio/i,
    titulo: 'CI de áudio',
    componente: 'Codec/amplificador de áudio',
    explicacao: 'Falha no CI de áudio (comum em iPhone 7 — "audio IC").',
    acoes: ['Testar alto-falante e microfones', 'Reparo do CI de áudio'],
    gravidade: 'alta',
  },
  {
    id: 'wlan',
    padrao: /AppleBCMWLAN\w*.*(panic|fail|timeout|trap)|wlan.*panic|wifi.*(panic|timeout)/i,
    titulo: 'Wi-Fi / Bluetooth',
    componente: 'Módulo Wi-Fi/Bluetooth',
    explicacao: 'O chip de Wi-Fi gerou falha. Pode deixar o Wi-Fi acinzentado.',
    acoes: ['Restaurar firmware', 'Diagnóstico do módulo Wi-Fi'],
    gravidade: 'media',
  },
  {
    id: 'kernel-abort',
    padrao: /Kernel data abort|Kernel instruction fetch abort/i,
    titulo: 'Kernel data abort',
    componente: 'Software ou memória',
    explicacao: 'Acesso inválido à memória pelo kernel. Pode ser software corrompido ou hardware instável.',
    acoes: ['Atualizar/restaurar em DFU', 'Persistindo após restauração: diagnóstico de placa'],
    gravidade: 'media',
  },
];

export interface PanicResultado {
  regra: PanicRule;
  trecho: string;
}

export function analisarPanic(texto: string): { resultados: PanicResultado[]; produto?: string; versao?: string; sensores: string[] } {
  // .ips modernos têm JSON com campo "panicString"; analisamos apenas a mensagem de pane,
  // ignorando a lista de kexts carregados (que citaria drivers sem relação com a falha).
  let t = texto;
  try {
    const m = texto.match(/"panicString"\s*:\s*"((?:\\.|[^"\\])*)"/);
    if (m) t = JSON.parse(`"${m[1]}"`);
  } catch {
    /* mantém texto original */
  }
  const corte = t.search(/loaded kexts|Kernel Extensions in backtrace|last started kext|last loaded kext/i);
  if (corte > 0) t = t.slice(0, corte);
  const resultados: PanicResultado[] = [];
  for (const regra of PANIC_RULES) {
    const m = t.match(regra.padrao);
    if (m) {
      const i = Math.max(0, (m.index || 0) - 60);
      resultados.push({ regra, trecho: t.slice(i, i + 220).replace(/\s+/g, ' ').trim() });
    }
  }
  const sensores = (t.match(/missing sensor\(s\):\s*([^\n\\]*)/i)?.[1] || '').split(/[\s,]+/).filter(Boolean);
  const produto = texto.match(/"?product"?\s*[:=]\s*"?([A-Za-z]+\d+,\d+)/i)?.[1] || texto.match(/(iPhone\d+,\d+)/)?.[1];
  const versao = texto.match(/"?(?:os_version|OS Version)"?\s*[:=]\s*"?([^"\n,]+)/i)?.[1];
  return { resultados, produto, versao, sensores };
}

/* ------------------------------- Android / Sintomas ------------------------------- */

const a = (codigo: string, titulo: string, descricao: string, causas: string[], solucoes: string[], gravidade: KBEntry['gravidade'] = 'media', tags: string[] = []): KBEntry => ({
  id: `and-${codigo}`, categoria: 'android', codigo, titulo, plataforma: 'android', descricao, causas, solucoes, gravidade, tags: ['android', ...tags],
});

export const KB_ANDROID: KBEntry[] = [
  a('FRP', 'Bloqueio FRP (conta Google)', 'Após reset, o aparelho pede a conta Google anteriormente sincronizada.', ['Reset de fábrica sem remover a conta'], ['Solicitar ao cliente o e-mail e senha da conta', 'Exigir nota fiscal/comprovante de propriedade antes de qualquer procedimento'], 'media', ['google', 'bloqueio']),
  a('BOOTLOOP', 'Bootloop (reinicia na logo)', 'O aparelho reinicia continuamente na logo.', ['Atualização corrompida', 'Partição do sistema danificada', 'Bateria fraca', 'Falha de memória (eMMC/UFS)'], ['Wipe cache pelo recovery', 'Reinstalar firmware oficial (Odin/SP Flash/Mi Flash/RSD)', 'Testar com bateria nova', 'Persistindo: diagnóstico de memória'], 'alta', ['firmware']),
  a('DMVERITY', 'dm-verity verification failed', 'Falha de verificação de integridade do sistema (Samsung).', ['Sistema modificado', 'Atualização incompleta'], ['Instalar firmware oficial completo via Odin (4 arquivos)'], 'media', ['samsung', 'odin']),
  a('FRPBIN', 'Custom binary blocked by FRP lock', 'Samsung bloqueou binário não oficial com FRP ativo.', ['Tentativa de instalar ROM/recovery não oficial'], ['Instalar firmware stock compatível com o binário (bit) do aparelho via Odin'], 'media', ['samsung']),
  a('ODINFAIL', 'Odin: FAIL / "SW REV. CHECK FAIL"', 'O Odin recusa o firmware.', ['Binário (bit) inferior ao instalado', 'Cabo/porta', 'Driver Samsung'], ['Baixar firmware com binário igual ou superior', 'Reinstalar driver Samsung USB', 'Trocar cabo/porta'], 'baixa', ['samsung', 'odin']),
  a('MIDESTROY', '"The system has been destroyed" (Xiaomi)', 'Bootloader bloqueado após modificação do sistema.', ['ROM incompatível', 'Bootloader relockado com ROM modificada'], ['Fastboot + Mi Flash com ROM oficial fastboot', 'Pode exigir conta autorizada (EDL)'], 'alta', ['xiaomi', 'fastboot']),
  a('NOCMD', 'Recovery: "No command"', 'Tela de recovery sem menu.', ['Acesso ao recovery sem combinação correta'], ['Segurar Power e pressionar Volume + uma vez para abrir o menu']),
  a('EMMC', 'Memória eMMC/UFS com falha', 'Travamentos, lentidão extrema, falha ao gravar firmware.', ['Desgaste da memória', 'Solda'], ['Teste de memória (ferramentas de bancada)', 'Troca/reprogramação da memória'], 'alta', ['memória']),
  a('USBNR', 'Não reconhece no computador', 'O PC não detecta o aparelho (ADB/MTP).', ['Driver', 'Cabo só de carga', 'Depuração USB desativada', 'Conector com defeito'], ['Instalar drivers do fabricante', 'Ativar "Depuração USB" nas opções de desenvolvedor', 'Trocar cabo', 'Limpar/trocar conector de carga'], 'baixa', ['adb', 'usb']),
];

const sx = (codigo: string, titulo: string, descricao: string, causas: string[], solucoes: string[], gravidade: KBEntry['gravidade'] = 'media', tags: string[] = []): KBEntry => ({
  id: `sin-${codigo}`, categoria: 'sintoma', codigo, titulo, plataforma: 'todos', descricao, causas, solucoes, gravidade, tags: ['sintoma', ...tags],
});

export const KB_SINTOMAS: KBEntry[] = [
  sx('NAOLIGA', 'Não liga', 'Aparelho sem sinal de vida.', ['Bateria descarregada/morta', 'Conector de carga', 'Curto na placa', 'Botão power', 'Oxidação'], ['Carregar 30 min com fonte confiável', 'Medir consumo na fonte de bancada', 'Testar com bateria boa', 'Forçar reinício', 'Verificar oxidação'], 'alta', ['placa', 'bateria']),
  sx('NAOCARREGA', 'Não carrega / carrega lento', 'Não inicia carga ou carga intermitente.', ['Sujeira no conector', 'Flex/conector de carga', 'Cabo/fonte', 'CI de carga', 'Bateria'], ['Limpar conector com escova e álcool isopropílico', 'Testar com cabo/fonte originais', 'Trocar flex de carga', 'Medir amperagem com USB tester'], 'media', ['carga']),
  sx('REINICIA', 'Reinicia sozinho', 'Reinicializações aleatórias ou a cada ~3 minutos.', ['Sensor ausente (panic)', 'Bateria', 'Software'], ['Ler os panic logs na aba Diagnóstico > Analisador de Panic', 'Testar bateria', 'Restaurar firmware'], 'media', ['panic']),
  sx('SEMSINAL', 'Sem serviço / sem sinal', 'Não registra na operadora.', ['Chip/bandeja', 'IMEI bloqueado/apagado', 'Baseband', 'Antena'], ['Testar outro chip', 'Consultar IMEI (*#06#) e bloqueio na Anatel', 'Verificar antenas e cabos coaxiais', 'Diagnóstico de baseband'], 'media', ['baseband', 'imei']),
  sx('FACEID', 'Face ID não disponível', 'Mensagem "Face ID não está disponível".', ['Projetor de pontos danificado (queda/líquido)', 'Flex de proximidade', 'Tela não original'], ['Testar com flex de proximidade original', 'Verificar oxidação no módulo TrueDepth', 'Reparo do projetor de pontos (serviço especializado)'], 'alta', ['face id']),
  sx('TOUCHFANTASMA', 'Touch fantasma / não responde', 'Toques sozinhos ou touch sem resposta.', ['Tela/display defeituoso', 'Película/capinha pressionando', 'Carregador ruim (ruído)', 'CI de touch (iPhone 6 Plus)'], ['Remover película/capa e testar', 'Testar sem carregador', 'Testar com outra tela', 'Diagnóstico do CI de touch'], 'media', ['tela']),
  sx('TELAVERDE', 'Linhas / tela verde (OLED)', 'Linha vertical ou tom esverdeado na tela.', ['Painel OLED danificado', 'Flex da tela', 'Atualização de software (alguns casos)'], ['Testar com outra tela', 'Atualizar iOS/Android', 'Substituir display'], 'media', ['tela']),
  sx('AQUECE', 'Aquecimento excessivo', 'Aparelho esquenta muito em uso leve ou desligado.', ['Curto em capacitor', 'Bateria estufada', 'Apps em segundo plano'], ['Verificar consumo em repouso', 'Câmera térmica/álcool isopropílico para achar curto', 'Inspecionar bateria'], 'alta', ['curto', 'bateria']),
  sx('AUDIOLIG', 'Não ouve ou não é ouvido em ligações', 'Falha de áudio nas chamadas.', ['Auricular/microfone obstruídos', 'Flex', 'CI de áudio'], ['Limpar telas de proteção', 'Testar gravação de voz e viva-voz', 'Trocar auricular/flex', 'Diagnóstico do CI de áudio'], 'media', ['áudio']),
  sx('CAMERA', 'Câmera preta / não foca / tremendo', 'Câmera não abre ou imagem tremida.', ['Módulo de câmera', 'Estabilizador óptico danificado (vibração de moto)', 'Lente trincada'], ['Testar com outro módulo', 'Evitar suporte de moto sem amortecedor', 'Trocar lente/vidro'], 'media', ['câmera']),
  sx('MOLHOU', 'Contato com líquido', 'Aparelho molhou.', ['Oxidação em conectores e componentes'], ['NÃO carregar nem ligar', 'Desmontar, limpar em ultrassom com álcool isopropílico', 'Secar e testar componentes', 'Avisar o cliente sobre risco de novos defeitos'], 'alta', ['oxidação']),
  sx('BATERIA', 'Bateria descarrega rápido', 'Autonomia muito baixa.', ['Saúde da bateria abaixo de 80%', 'Consumo em repouso (curto leve)', 'Apps'], ['Ler saúde/ciclos na aba Aparelhos conectados', 'Medir consumo em repouso', 'Substituir bateria'], 'baixa', ['bateria']),
  sx('WIFICINZA', 'Wi-Fi acinzentado / não liga', 'Opção de Wi-Fi desativada.', ['Módulo Wi-Fi', 'Solda (comum após queda/calor)'], ['Restaurar firmware', 'Reparo do módulo Wi-Fi'], 'alta', ['wifi']),
  sx('SEMIMEI', 'IMEI nulo / desconhecido', 'IMEI aparece vazio ou como 0.', ['Baseband', 'Partição EFS corrompida (Android)'], ['Restaurar firmware oficial', 'Reparo de baseband/EFS (somente com IMEI original de fábrica)'], 'alta', ['imei', 'baseband']),
];

export const KB_BASE: KBEntry[] = [...KB_RESTAURACAO, ...KB_ANDROID, ...KB_SINTOMAS];
