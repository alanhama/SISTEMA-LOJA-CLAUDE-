import { contextBridge, ipcRenderer, IpcRendererEvent, webFrame } from 'electron';

const on = <T>(channel: string, cb: (data: T) => void) => {
  const h = (_e: IpcRendererEvent, data: T) => cb(data);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

const api = {
  isDesktop: true as const,
  /** testes automatizados: mostra o assistente de primeira execução (o programa normal abre direto) */
  assistenteInicial: process.env.CELLTECH_ASSISTENTE === '1',
  db: {
    load: () => ipcRenderer.invoke('db:load'),
    save: (json: string) => ipcRenderer.invoke('db:save', json),
    saveSync: (json: string) => ipcRenderer.sendSync('db:saveSync', json),
    exportBackup: (json: string) => ipcRenderer.invoke('db:export', json),
    importBackup: () => ipcRenderer.invoke('db:import'),
  },
  app: {
    info: () => ipcRenderer.invoke('app:info'),
    openPath: (which: string) => ipcRenderer.invoke('app:openPath', which),
    openExternal: (url: string) => ipcRenderer.invoke('app:openExternal', url),
  },
  printers: {
    list: () => ipcRenderer.invoke('print:list'),
    print: (opts: unknown) => ipcRenderer.invoke('print:html', opts),
    pdf: (opts: unknown) => ipcRenderer.invoke('print:pdf', opts),
  },
  devices: {
    setTools: (p: unknown) => ipcRenderer.invoke('dev:setTools', p),
    toolsStatus: () => ipcRenderer.invoke('dev:toolsStatus'),
    list: () => ipcRenderer.invoke('dev:list'),
    battery: (udid: string) => ipcRenderer.invoke('dev:battery', udid),
    panics: (udid: string) => ipcRenderer.invoke('dev:panics', udid),
    enterRecovery: (udid: string) => ipcRenderer.invoke('dev:enterRecovery', udid),
    exitRecovery: () => ipcRenderer.invoke('dev:exitRecovery'),
    androidReboot: (serial: string, mode: string) => ipcRenderer.invoke('dev:androidReboot', serial, mode),
    restore: (opts: unknown) => ipcRenderer.invoke('dev:restore', opts),
    cancelRestore: () => ipcRenderer.invoke('dev:cancelRestore'),
    pickIpsw: () => ipcRenderer.invoke('dev:pickIpsw'),
    onLog: (cb: (d: { line: string; progress?: number }) => void) => on('dev:log', cb),
  },
  secrets: {
    get: (key: string) => ipcRenderer.invoke('secret:get', key),
    set: (key: string, value: string) => ipcRenderer.invoke('secret:set', key, value),
    encrypted: () => ipcRenderer.invoke('secret:encrypted'),
  },
  ai: {
    fetch: (req: unknown) => ipcRenderer.invoke('ai:fetch', req),
    abort: (id: string) => ipcRenderer.invoke('ai:abort', id),
    onData: (cb: (m: { id: string; chunk?: string; done?: boolean; error?: string }) => void) => on('ai:data', cb),
  },
  oauth: {
    openrouter: () => ipcRenderer.invoke('oauth:openrouter'),
  },
  dispositivos: {
    iniciar: () => ipcRenderer.invoke('dispositivos:iniciar'),
    listar: () => ipcRenderer.invoke('dispositivos:listar'),
    drivers: () => ipcRenderer.invoke('dispositivos:drivers'),
    instalarDriver: (id: string) => ipcRenderer.invoke('dispositivos:instalarDriver', id),
    instalarTodos: () => ipcRenderer.invoke('dispositivos:instalarTodos'),
    procurarWindows: () => ipcRenderer.invoke('dispositivos:procurarWindows'),
    abrirDownload: (url: string) => ipcRenderer.invoke('dispositivos:abrirDownload', url),
    onEvento: (cb: (ev: unknown) => void) => on('dispositivos:evento', cb),
  },
  diagnostico: {
    resumo: (r: unknown) => ipcRenderer.invoke('diagnostico:resumo', r),
    log: (eventos: unknown[]) => ipcRenderer.invoke('diagnostico:log', eventos),
    enviarAgora: () => ipcRenderer.invoke('diagnostico:enviarAgora'),
    estado: () => ipcRenderer.invoke('diagnostico:estado'),
  },
  atualizacao: {
    estado: () => ipcRenderer.invoke('atualizacao:estado'),
    verificar: () => ipcRenderer.invoke('atualizacao:verificar'),
    baixar: () => ipcRenderer.invoke('atualizacao:baixar'),
    instalar: () => ipcRenderer.invoke('atualizacao:instalar'),
    onEvento: (cb: (e: unknown) => void) => on('atualizacao:evento', cb),
  },
  relatorios: {
    registrar: (o: unknown) => ipcRenderer.invoke('relatorios:registrar', o),
    estado: () => ipcRenderer.invoke('relatorios:estado'),
    enviarAgora: () => ipcRenderer.invoke('relatorios:enviarAgora'),
    ativo: (v: boolean) => ipcRenderer.invoke('relatorios:ativo', v),
    abrirPasta: () => ipcRenderer.invoke('relatorios:abrirPasta'),
    /** tamanho geral do programa (Ajustar a tela) */
    zoom: (f: number) => webFrame.setZoomFactor(Math.min(1.5, Math.max(0.7, f))),
  },
  fiscal: {
    estado: () => ipcRenderer.invoke('fiscal:estado'),
    criarEmpresa: (cnpj: string, u: unknown) => ipcRenderer.invoke('fiscal:criarEmpresa', cnpj, u),
    restaurarCopia: (u: unknown) => ipcRenderer.invoke('fiscal:restaurarCopia', u),
    selecionarEmpresa: (id: string) => ipcRenderer.invoke('fiscal:selecionarEmpresa', id),
    salvarEmpresa: (id: string, alteracoes: unknown, u: unknown) => ipcRenderer.invoke('fiscal:salvarEmpresa', id, alteracoes, u),
    consultarCnpj: (cnpj: string) => ipcRenderer.invoke('fiscal:consultarCnpj', cnpj),
    consultarCep: (cep: string) => ipcRenderer.invoke('fiscal:consultarCep', cep),
    guardarToken: (id: string, amb: string, token: string, u: unknown) => ipcRenderer.invoke('fiscal:guardarToken', id, amb, token, u),
    testarAcesso: (id: string, amb: string, u: unknown) => ipcRenderer.invoke('fiscal:testarAcesso', id, amb, u),
    certificado: (id: string, situacao: string, u: unknown, validoAte?: string) => ipcRenderer.invoke('fiscal:certificado', id, situacao, u, validoAte),
    ambiente: (id: string, amb: string, u: unknown) => ipcRenderer.invoke('fiscal:ambiente', id, amb, u),
    liberarProducao: (id: string, u: unknown) => ipcRenderer.invoke('fiscal:liberarProducao', id, u),
    preparar: (p: unknown) => ipcRenderer.invoke('fiscal:preparar', p),
    emitir: (p: unknown) => ipcRenderer.invoke('fiscal:emitir', p),
    consultar: (id: string, docId: string) => ipcRenderer.invoke('fiscal:consultar', id, docId),
    documentos: (id?: string, filtro?: unknown) => ipcRenderer.invoke('fiscal:documentos', id, filtro),
    documento: (id: string, docId: string) => ipcRenderer.invoke('fiscal:documento', id, docId),
    arquivo: (id: string, docId: string, tipo: string, acao: string, u: unknown) => ipcRenderer.invoke('fiscal:arquivo', id, docId, tipo, acao, u),
    cancelar: (id: string, docId: string, justificativa: string, u: unknown) => ipcRenderer.invoke('fiscal:cancelar', id, docId, justificativa, u),
    cartaCorrecao: (id: string, docId: string, texto: string, u: unknown) => ipcRenderer.invoke('fiscal:cartaCorrecao', id, docId, texto, u),
    pastaArquivos: (id?: string) => ipcRenderer.invoke('fiscal:pastaArquivos', id),
    auditoria: (id?: string) => ipcRenderer.invoke('fiscal:auditoria', id),
    revendaToken: (token: string, u: unknown) => ipcRenderer.invoke('fiscal:revendaToken', token, u),
    revendaCadastrar: (id: string, o: unknown, u: unknown) => ipcRenderer.invoke('fiscal:revendaCadastrar', id, o, u),
  },
  firmware: {
    devices: () => ipcRenderer.invoke('fw:devices'),
    list: (id: string) => ipcRenderer.invoke('fw:list', id),
    local: () => ipcRenderer.invoke('fw:local'),
    remove: (file: string) => ipcRenderer.invoke('fw:remove', file),
    download: (fw: unknown) => ipcRenderer.invoke('fw:download', fw),
    cancel: (key: string) => ipcRenderer.invoke('fw:cancel', key),
    onProgress: (cb: (p: unknown) => void) => on('fw:progress', cb),
  },
};

contextBridge.exposeInMainWorld('celltech', api);
