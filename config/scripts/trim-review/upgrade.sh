#!/usr/bin/env bash
# Upgrade and downgrade between v1.4.326 (old), main and the final #89457 head (new). See RULES.md, upgrade test.
set -u
R="$RUNNER_TEMP/up"; mkdir -p "$R/tools"; ROOT=$PWD; X=""; [ "$RUNNER_OS" = Windows ] && X=.exe
export ORCAD_BUN_EXECUTABLE="$ROOT/node_modules/bun/bin/bun.exe" ORCA_BACKGROUND_LAUNCH=1; BUN=$ORCAD_BUN_EXECUTABLE
cp config/scripts/trim-review/{up.mjs,own.ts,spec.ts} "$R/tools/"; N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON"
P=linux; [ "$RUNNER_OS" = Windows ] && P=win32; A=$(node -p process.arch)
mkdir -p "$R/old/rt"; curl -fsSL -o "$R/old/rt/orca-runtime$X" "https://github.com/stablyai/orca/releases/download/v1.4.326/orca-runtime-$P-$A$X"; echo "OLD runtime $?"; chmod +x "$R/old/rt/orca-runtime$X"
if [ $P = linux ]; then mkdir -p "$R/oldtar"; curl -fsSL "https://github.com/stablyai/orca/releases/download/v1.4.326/orca-server-bun-linux-$A.tar.zst" | tar --zstd -x -C "$R/oldtar" --strip-components=1; mv "$R/oldtar/orcad" "$R/old/orcad"; echo "OLD orcad released build"; fi
for v in old main new; do
  case $v in old) c=v1.4.326;; main) c=da8e8100f878d2707900477efd06c6be7897cca0;; new) c=262074f8a28f6b58a517cbf480c596cb118ca322;; esac
  git checkout -qf --detach $c || exit 1; mkdir -p "$R/$v"
  if [ ! -d "$R/$v/orcad" ]; then
    node config/scripts/native-build/build-orca-terminal-host.mjs >"$R/$v/rust.log" 2>&1; echo "RUST $v host $?"; node config/scripts/native-build/build-orca-sidecar.mjs >>"$R/$v/rust.log" 2>&1; echo "RUST $v sidecar $?"
    rm -rf out/tr; $N config/scripts/orcad-distribution/server-bundle/build-orcad-bun.mjs --aot --out-dir "$ROOT/out/tr" >"$R/$v/orcad.log" 2>&1; echo "BUILD $v orcad $?"; mkdir -p "$R/$v/orcad"; cp -R out/tr/. "$R/$v/orcad/"; [ -f "$R/$v/orcad/orcad$X" ] || tail -20 "$R/$v/orcad.log"
  fi
  [ $v = old ] || { $N config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs --smoke --out-dir "$R/$v/rt" >"$R/$v/rt.log" 2>&1; echo "BUILD $v runtime $?"; $N config/scripts/cli-distribution/build-cli-bun-aot.mjs --smoke --out-dir "$R/$v/cli" >"$R/$v/cli.log" 2>&1; echo "BUILD $v cli $?"; }
done
if [ $P = linux ]; then
  run() { git checkout -qf --detach "$1"; cp "$R/tools/$2" ".tmp-$2"; "$BUN" ".tmp-$2" "${@:3}"; local e=$?; rm ".tmp-$2"; return $e; }
  for pair in "v1.4.326 old" "v1.4.326 new" "262074f8a28f6b58a517cbf480c596cb118ca322 old" "262074f8a28f6b58a517cbf480c596cb118ca322 new" "v1.4.326 main"; do set -- $pair; echo "== launcher $1, supervisor $2"; run $1 spec.ts "$R/$2/rt/orca-runtime" 2>&1 | tee "$R/spec-$1-$2.log"; diff "$R/spec-v1.4.326-old.log" "$R/spec-$1-$2.log" >/dev/null && echo "SPEC SAME AS OLD" || echo "SPEC DIFFERS"; done
  for pair in "v1.4.326 262074f8a28f6b58a517cbf480c596cb118ca322" "262074f8a28f6b58a517cbf480c596cb118ca322 v1.4.326" "v1.4.326 da8e8100f878d2707900477efd06c6be7897cca0"; do set -- $pair; echo "== record written by $1, recovered by $2"; rm -rf "$R/od"; run $1 own.ts write "$R/od" 2>&1 | tail -3; run $2 own.ts recover "$R/od" 2>&1 | tail -3; done
fi
o() { echo "$R/$1/orcad/orcad$X"; }
export UPCLI="old=$R/old/rt/orca-runtime$X|new=$R/new/cli/orca$X"
[ $P = win32 ] && UPCLI="old=$(cygpath -m "$R/old/rt/orca-runtime.exe")|new=$(cygpath -m "$R/new/cli/orca.exe")"
for i in 1 2 3; do
  node "$R/tools/up.mjs" "main-control-$i" "$(o old)" "$(o main)" "$(o old)"
  node "$R/tools/up.mjs" "old-new-old-$i" "$(o old)" "$(o new)" "$(o old)"
  node "$R/tools/up.mjs" "new-old-new-$i" "$(o new)" "$(o old)" "$(o new)"
done
