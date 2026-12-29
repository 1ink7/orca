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
for v in base pr fix untrim; do
  [ "$SET" = orcad ] && [ $v = untrim ] && continue
  git checkout -qf .; case $v in base) c=da8e8100f878d2707900477efd06c6be7897cca0;; pr) c=32f8cdff2ad3c6525789fa13c7ee038009d4a829;; fix|untrim) c=5ff92092382bfa24a18d94bd4185eb121b6ff3bf;; esac; git checkout -qf --detach $c || exit 1
  [ $v = untrim ] && python3 "$R/tools/macnotrim.py"
  if [ "$SET" = orcad ]; then rm -rf out/tr; b $v-orcad $N config/scripts/orcad-distribution/server-bundle/build-orcad-bun.mjs --aot --out-dir "$ROOT/out/tr"; mkdir -p "$R/$v/orcad"; cp -R out/tr/. "$R/$v/orcad/"
  else
    b $v-rt $N config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs --smoke --out-dir "$R/$v/rt"
    b $v-dm $N config/scripts/desktop-build/build-daemon-jit-runtime.mjs --out-dir "$R/$v/dm"
    b $v-cli $N config/scripts/cli-distribution/build-cli-bun-aot.mjs --smoke --out-dir "$R/$v/cli"
  fi
  for x in rt/orca-runtime dm/orca-daemon-runtime cli/orca orcad/orcad; do [ -f "$R/$v/$x" ] && echo "SIZE $v $x $(stat -f %z "$R/$v/$x") $(shasum -a 256 "$R/$v/$x" | cut -c1-64) segs $(otool -l "$R/$v/$x" | grep -c LC_SEGMENT_64)"; done
done
git checkout -qf .; df -h / | tail -1
ks="dm/orca-daemon-runtime cli/orca rt/orca-runtime"; [ "$SET" = orcad ] && ks=orcad/orcad
for k in $ks; do
  l="base ctl pr fix untrim"; n=48; [ $k = orcad/orcad ] && { l="base ctl pr fix"; n=24; }; a=()
  for v in $l; do w=$v; [ $v = ctl ] && w=base; a+=("$v=$R/$w/$k"); done
  mkdir -p "$R/c"; python3 "$R/tools/macblocks.py" "$R/c" $n 15 "${a[@]}"; rm -rf "$R/c"
done
