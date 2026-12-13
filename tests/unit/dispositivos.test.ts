import { describe, expect, it } from 'vitest';
import { driverPara, identificar, lerPnpWindows, lerSysfsLinux, lerSystemProfiler } from '../../electron/dispositivos-catalogo';

describe('identificação de dispositivos USB', () => {
  it('reconhece iPhone em uso normal, DFU e Recovery', () => {
    expect(identificar({ vid: '05ac', pid: '12a8', nome: 'Apple iPhone' })).toMatchObject({ tipo: 'iphone', modo: 'normal' });
    const dfu = identificar({ vid: '05AC', pid: '1227', nome: 'Apple Mobile Device (DFU Mode)' });
    expect(dfu).toMatchObject({ tipo: 'iphone', modo: 'dfu', titulo: 'iPhone em modo DFU' });
    expect(dfu.urlDriver).toMatch(/^https:\/\//);
    expect(identificar({ vid: '0x05ac', pid: '0x1281', nome: '' }).modo).toBe('recovery');
  });

  it('reconhece modos de serviço Qualcomm EDL e MediaTek', () => {
    expect(identificar({ vid: '05c6', pid: '9008', nome: 'QHSUSB__BULK' })).toMatchObject({ tipo: 'android', modo: 'edl' });
    // impressoras da loja: modelo reconhecido com o uso e o driver oficial
    expect(identificar({ vid: '04b8', pid: '0e28', nome: 'EPSON TM-T20X' })).toMatchObject({ tipo: 'impressora', fabricante: 'Epson', titulo: expect.stringContaining('TM-T20X') });
    expect(identificar({ vid: '04b8', pid: '1188', nome: 'EPSON L3250 Series' }).titulo).toContain('garantia');
    const l42 = identificar({ vid: '1fc9', pid: '2016', nome: 'ELGIN L42PRO FULL' });
    expect(l42).toMatchObject({ tipo: 'impressora', fabricante: 'Elgin' });
    expect(l42.urlDriver).toContain('elgin.com.br');
    expect(identificar({ vid: '0e8d', pid: '2000', nome: 'MediaTek PreLoader' })).toMatchObject({ tipo: 'android', modo: 'download' });
  });

  it('reconhece impressoras por fabricante, classe ou nome', () => {
    expect(identificar({ vid: '04b8', pid: '0202', nome: 'EPSON TM-T20' })).toMatchObject({ tipo: 'impressora', fabricante: 'Epson' });
    expect(identificar({ vid: '1234', pid: '0001', nome: 'POS-80', classe: 'Printer' }).tipo).toBe('impressora');
    expect(identificar({ vid: '1234', pid: '0001', nome: 'Thermal Receipt' }).tipo).toBe('impressora');
    expect(identificar({ vid: '0a5f', pid: '0164', nome: 'ZDesigner GC420t' }).fabricante).toBe('Zebra');
  });

  it('reconhece Android com o driver USB certo e deixa o resto como "outro"', () => {
    const samsung = identificar({ vid: '04e8', pid: '6860', nome: 'SAMSUNG Mobile USB' });
    expect(samsung).toMatchObject({ tipo: 'android', fabricante: 'Samsung' });
    expect(samsung.urlDriver).toContain('samsung.com');
    expect(identificar({ vid: '2717', pid: 'ff48', nome: '' }).urlDriver).toContain('developer.android.com');
    expect(identificar({ vid: '046d', pid: 'c52b', nome: 'USB Receiver' })).toMatchObject({ tipo: 'outro', titulo: 'USB Receiver' });
  });
});

describe('leitura do sistema operacional', () => {
  it('Windows: Get-PnpDevice (objeto único ou lista) com estado do driver', () => {
    const um = lerPnpWindows(JSON.stringify({ InstanceId: 'USB\\VID_04B8&PID_0202\\ABC', FriendlyName: 'EPSON TM-T20', Class: 'Printer', Status: 'OK', Problem: 0 }));
    expect(um).toEqual([{ id: 'USB\\VID_04B8&PID_0202\\ABC', vid: '04b8', pid: '0202', nome: 'EPSON TM-T20', classe: 'Printer', driverOk: true }]);
    const lista = lerPnpWindows(
      JSON.stringify([
        { InstanceId: 'USB\\VID_05AC&PID_1227\\X', FriendlyName: 'Apple Mobile Device', Status: 'Error', Problem: 28 },
        { InstanceId: 'USB\\VID_0A5F&PID_0164\\Y', FriendlyName: 'Zebra', Status: 'OK', Problem: 'CM_PROB_NONE' },
        { InstanceId: 'ROOT\\SYSTEM\\0000', FriendlyName: 'ignorado' },
      ]),
    );
    expect(lista.map((d) => [d.vid, d.driverOk])).toEqual([['05ac', false], ['0a5f', true]]);
    expect(lerPnpWindows('')).toEqual([]);
    expect(lerPnpWindows('não é json')).toEqual([]);
  });

  it('Linux: sysfs ignora hubs raiz e junta fabricante + produto', () => {
    const r = lerSysfsLinux([
      { caminho: '/sys/bus/usb/devices/usb1', idVendor: '1d6b\n', idProduct: '0002\n' },
      { caminho: '/sys/bus/usb/devices/1-2', idVendor: '04e8\n', idProduct: '6860\n', manufacturer: 'SAMSUNG', product: 'Galaxy', interfaceClass: 'ff', temDriver: false },
      { caminho: '/sys/bus/usb/devices/1-3' },
    ]);
    expect(r).toEqual([{ id: '/sys/bus/usb/devices/1-2', vid: '04e8', pid: '6860', nome: 'SAMSUNG Galaxy', classe: 'ff', driverOk: false }]);
  });

  it('macOS: system_profiler percorre a árvore de hubs', () => {
    const json = JSON.stringify({
      SPUSBDataType: [{ _name: 'USB31Bus', _items: [{ _name: 'Hub', vendor_id: '0x2109', product_id: '0x2817', _items: [{ _name: 'iPhone', vendor_id: '0x05ac  (Apple Inc.)', product_id: '0x12a8', location_id: '0x01100000' }] }] }],
    });
    const r = lerSystemProfiler(json);
    expect(r.map((d) => [d.vid, d.pid, d.nome])).toEqual([['2109', '2817', 'Hub'], ['05ac', '12a8', 'iPhone']]);
    expect(lerSystemProfiler('{')).toEqual([]);
  });

  it('escolhe o driver incluído pelo fabricante e, quando informado, pelo modelo', () => {
    const drivers = [
      { id: 'epson-tm', nome: 'Epson TM', vids: ['04B8'], pids: ['0202'], inf: 'epson/tm.inf' },
      { id: 'samsung', nome: 'Samsung USB', vids: ['04e8'], inf: 'samsung/ssudadb.inf' },
    ];
    expect(driverPara({ vid: '04b8', pid: '0202' }, drivers)?.id).toBe('epson-tm');
    expect(driverPara({ vid: '04b8', pid: '0e15' }, drivers)).toBeUndefined();
    expect(driverPara({ vid: '04e8', pid: '6860' }, drivers)?.id).toBe('samsung');
    expect(driverPara({ vid: '05ac', pid: '1227' }, drivers)).toBeUndefined();
  });
});

describe('gráficos', () => {
  it('formata valores compactos em reais para os eixos', async () => {
    const { moedaCompacta } = await import('../../src/components/Graficos');
    expect(moedaCompacta(850)).toBe('R$ 850');
    expect(moedaCompacta(1250)).toBe('R$ 1,3 mil');
    expect(moedaCompacta(2_400_000)).toBe('R$ 2,4 mi');
  });
});
