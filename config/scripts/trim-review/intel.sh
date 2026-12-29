#!/usr/bin/env bash
set -u
R="$RUNNER_TEMP/in"; mkdir -p "$R/c"; ROOT=$PWD; FIX=$(git rev-parse HEAD); D=config/scripts/trim-review; cp -r $D "$R/tools"
export ORCAD_BUN_EXECUTABLE="$ROOT/node_modules/bun/bin/bun.exe" ORCA_BACKGROUND_LAUNCH=1
N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON"
sysctl -n machdep.cpu.brand_string hw.ncpu; sw_vers -productVersion; fdesetup status
b() { "${@:2}" >"$R/$1.log" 2>&1 || { echo "BUILD FAILED $1"; tail -20 "$R/$1.log"; }; }
rs() { t="darwin-$(node -p process.arch)"; mkdir -p "$R/rust/$t"; }
rs; export ORCAD_RUST_BIN_DIR="$R/rust"
node config/scripts/native-build/build-orca-terminal-host.mjs && cp "native/orca-terminal-host/.build/$t/orca-terminal-host" "$R/rust/$t/"
node config/scripts/native-build/build-orca-sidecar.mjs && cp "native/orca-sidecar/.build/$t/orca-sidecar" "$R/rust/$t/"
node config/scripts/native-build/macos/build-process-query-macos.mjs --target "$t" && cp "native/process-query-macos/.build/$t/orca-process-query" "$R/rust/$t/"
node --input-type=module -e "import { buildSqliteMacos } from './config/scripts/native-build/macos/build-sqlite-macos.mjs'; await buildSqliteMacos({ arch: process.arch, output: process.argv[1] })" "$R/rust/$t/orcad.libsqlite3.dylib"
for v in base:e931d284814a75741b1b1967e9026dbd41071251 old:8c3c95e0c25b82c4bed2ff11be5d10dd2a3ea084 pr:86c418889671f3f45a68fb0fa04bbfe618708b84 fix:8bd78319953e60ac0be2de1590142e2ba92ce188; do
  git checkout -qf --detach "${v#*:}" || exit 1; v=${v%%:*}
  b $v-rt $N config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs --smoke --out-dir "$R/$v/rt"
  b $v-dm $N config/scripts/desktop-build/build-daemon-jit-runtime.mjs --out-dir "$R/$v/dm"
  b $v-cli $N config/scripts/cli-distribution/build-cli-bun-aot.mjs --smoke --out-dir "$R/$v/cli"
  rm -rf out/tr; b $v-orcad $N config/scripts/orcad-distribution/server-bundle/build-orcad-bun.mjs --aot --out-dir "$ROOT/out/tr"; mkdir -p "$R/$v/orcad"; cp -R out/tr/. "$R/$v/orcad/"
  for x in rt/orca-runtime dm/orca-daemon-runtime cli/orca orcad/orcad; do echo "SIZE $v $x $(stat -f %z "$R/$v/$x") $(dwarfdump --uuid "$R/$v/$x" | cut -d' ' -f2)"; done
  for x in rt/orca-runtime orcad/orcad; do echo "PLUGIN $v $x"; "$R/$v/$x" --orca-internal-child run-script "$R/tools/plugin-probe.mjs" 2>&1 | head -4; done
  for c in "enoent 5" "true 150" "exit3 80"; do echo "SUP $v $c"; ENTRY=provider-supervisor node "$R/tools/sup.mjs" "$R/$v/dm/orca-daemon-runtime" $c; done
done
for k in rt/orca-runtime dm/orca-daemon-runtime cli/orca orcad/orcad; do
  n=${k%%/*}; [ $n = dm ] && n=daemon; a=()
  for v in base ctl old pr fix; do w=$v; [ $v = ctl ] && w=base; a+=("$n:$v=$R/$w/$k"); done
  shasum -a 256 "$R"/{base,old,pr,fix}/$k; python3 "$R/tools/macrecheck.py" "$R/c" "${a[@]}"; rm -rf "$R"/c/*
done
