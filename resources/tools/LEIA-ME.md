# Ferramentas externas (opcional)

Coloque nesta pasta os executáveis usados para comunicação com aparelhos. Eles são copiados para dentro
do instalador (`resources/tools`) e encontrados automaticamente pelo CellTech Pro.

## Windows

1. Instale o **Apple Devices** (Microsoft Store) ou o **iTunes** — fornece os drivers USB da Apple.
2. Baixe os binários Windows do **libimobiledevice** (inclui `idevice_id.exe`, `ideviceinfo.exe`,
   `idevicediagnostics.exe`, `idevicecrashreport.exe`, `ideviceenterrecovery.exe`) e do
   **libirecovery** (`irecovery.exe`) e **idevicerestore** (`idevicerestore.exe`), com as DLLs.
   - Projeto oficial: https://libimobiledevice.org e https://github.com/libimobiledevice
3. Baixe o **Android SDK Platform-Tools** (`adb.exe`, `fastboot.exe` e DLLs):
   https://developer.android.com/tools/releases/platform-tools
4. Copie tudo para esta pasta (pode ser em subpastas `libimobiledevice/` e `adb/`).

## macOS

```bash
brew install libimobiledevice libirecovery idevicerestore android-platform-tools
```

## Linux (Debian/Ubuntu)

```bash
sudo apt install libimobiledevice-utils usbmuxd libirecovery-1.0-utils adb fastboot
# idevicerestore: compile a partir de https://github.com/libimobiledevice/idevicerestore
```

Também é possível apontar outra pasta em **Configurações › Ferramentas técnicas**.
