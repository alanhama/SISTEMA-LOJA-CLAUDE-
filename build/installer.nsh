; Instalador do CellTech Pro (NSIS / electron-builder)
; Ao final da instalação, registra no Windows os drivers de impressoras e celulares
; incluídos em resources\drivers (pacotes .inf). Roda com permissão de administrador
; (instalação para todos os usuários), então não pede confirmação extra.

!include "x64.nsh"

!macro customInstall
  IfFileExists "$INSTDIR\resources\drivers\*.*" 0 semDrivers
    DetailPrint "Instalando drivers de impressoras e celulares..."
    ${If} ${RunningX64}
      ${DisableX64FSRedirection}
    ${EndIf}
    nsExec::ExecToLog '"$SYSDIR\pnputil.exe" /add-driver "$INSTDIR\resources\drivers\*.inf" /subdirs /install'
    Pop $0
    ${If} ${RunningX64}
      ${EnableX64FSRedirection}
    ${EndIf}
    ; 0 = instalado, 3010 = instalado (requer reinicialização), 259 = nada a atualizar
    DetailPrint "Drivers: pnputil terminou com código $0"
  semDrivers:
!macroend
