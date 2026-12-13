# Drivers incluídos no instalador

Tudo o que estiver nesta pasta é copiado para o instalador do CellTech Pro
(`resources\drivers` na pasta de instalação). No Windows:

1. **Durante a instalação** o instalador executa
   `pnputil /add-driver "<pasta>\*.inf" /subdirs /install` e registra todos os drivers.
2. **Ao conectar** uma impressora ou celular sem driver, o app mostra um aviso e
   oferece **Instalar driver** (o pacote daqui que corresponde ao dispositivo),
   **Procurar no Windows** (Windows Update / repositório do sistema) e o link
   oficial de download do fabricante.
3. Em **Configurações › Dispositivos e drivers** dá para reinstalar tudo.

## Como adicionar um driver

1. Baixe o pacote do fabricante e extraia os arquivos (`.inf`, `.cat`, `.sys`/`.dll`).
   Use apenas drivers **assinados** pelo fabricante — o Windows recusa os demais.
2. Coloque cada driver numa subpasta, por exemplo `epson-tm/`, `zebra/`, `samsung-usb/`.
3. Registre-o em `drivers.json` para o app saber a qual dispositivo ele serve:

```json
[
  {
    "id": "epson-tm",
    "nome": "Epson TM (térmicas)",
    "vids": ["04b8"],
    "pids": ["0202", "0e15"],
    "inf": "epson-tm/EPSON_TM.inf"
  },
  {
    "id": "samsung-usb",
    "nome": "Samsung USB (celulares)",
    "vids": ["04e8"],
    "inf": "samsung-usb/ssudadb.inf"
  }
]
```

- `vids`/`pids`: identificadores USB em hexadecimal (veja no Gerenciador de
  Dispositivos › Detalhes › IDs de hardware: `USB\VID_04B8&PID_0202`).
  Sem `pids`, o driver vale para todos os modelos do fabricante.
- `inf`: caminho do `.inf` relativo a esta pasta.

Depois gere o instalador normalmente (`npm run dist:win`).

> Verifique a licença de cada driver antes de redistribuí-lo junto com o sistema.
