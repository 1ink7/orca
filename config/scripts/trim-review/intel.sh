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
for v in base pr fix; do
  git checkout -qf .; case $v in base) c=72cedc99e6206800791d099030b71d35b41ef4e2;; pr) c=9879b2abf5c907db2a2d88e179a2ddcf2561a99c;; fix|trim) c=7289c5251908ae2df4973e087483eda41b3ec9bc;; old) c=8c3c95e0c25b82c4bed2ff11be5d10dd2a3ea084;; esac; git checkout -qf --detach $c || exit 1
  rm -rf out/tr; b $v-orcad $N config/scripts/orcad-distribution/server-bundle/build-orcad-bun.mjs --aot --out-dir "$ROOT/out/tr"; mkdir -p "$R/$v/orcad"; cp -R out/tr/. "$R/$v/orcad/"
done
git checkout -qf .; mkdir -p "$R/c"
python3 "$R/tools/macblocks.py" "$R/c" 12 "base=$R/base/orcad/orcad" "ctl=$R/base/orcad/orcad" "pr=$R/pr/orcad/orcad" "fix=$R/fix/orcad/orcad"
