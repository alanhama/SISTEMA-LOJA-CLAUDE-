#!/usr/bin/env bash
# Instala o rtk (economia de tokens na saída de comandos) no início de cada sessão na nuvem.
# Versão fixa e verificação SHA-256 feita pelo instalador oficial. Nunca falha a sessão.
set -u
RTK="$HOME/.local/bin/rtk"
if [ -x "$RTK" ]; then exit 0; fi
TMP="$(mktemp -d)"
if curl -fsSL --max-time 30 https://raw.githubusercontent.com/rtk-ai/rtk/refs/heads/master/install.sh -o "$TMP/install.sh"; then
  RTK_VERSION=v1.0.1 sh "$TMP/install.sh" >/dev/null 2>&1 || true
fi
rm -rf "$TMP"
exit 0
