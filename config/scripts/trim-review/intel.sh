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
T=config/scripts/desktop-build/bun-aot-typed-source.mjs; O=config/scripts/orcad-distribution/server-bundle/orcad-aot.order; H=1a84a114aa2f8b53b8f9ac99ecb402a2ea5ca7fe
for v in base pr fix nots mainorder both; do
  git checkout -qf . ; case $v in base) c=27265536a30d476370cc9d2fdd9c4051551137a8;; pr) c=5af677389001dc4cfb48e7e8a68aef176760fadd;; *) c=$H;; esac; git checkout -qf --detach $c || exit 1
  case $v in nots|both) printf "export const BUN_AOT_TSCONFIG = 'config/tsconfig.node.json'\nexport const BUN_AOT_TYPED_SOURCE_ARGS = ['--conditions=orca-source']\n" >$T; sed -i '' '/^ *tsconfig: BUN_AOT_TSCONFIG,$/d' config/scripts/desktop-build/build-d*.mjs config/scripts/cli-distribution/build-cli-bun-aot.mjs;; esac
  case $v in mainorder|both) git show 27265536a30d476370cc9d2fdd9c4051551137a8:$O >$O;; esac
  if [ $v != mainorder ] && [ $v != both ]; then
  b $v-rt $N config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs --smoke --out-dir "$R/$v/rt"
  b $v-dm $N config/scripts/desktop-build/build-daemon-jit-runtime.mjs --out-dir "$R/$v/dm"
  b $v-cli $N config/scripts/cli-distribution/build-cli-bun-aot.mjs --smoke --out-dir "$R/$v/cli"; fi
  rm -rf out/tr; b $v-orcad $N config/scripts/orcad-distribution/server-bundle/build-orcad-bun.mjs --aot --out-dir "$ROOT/out/tr"; tail -1 "$R/$v-orcad.log"; mkdir -p "$R/$v/orcad"; cp -R out/tr/. "$R/$v/orcad/"
  for x in rt/orca-runtime dm/orca-daemon-runtime cli/orca orcad/orcad; do [ -f "$R/$v/$x" ] && echo "SIZE $v $x $(stat -f %z "$R/$v/$x") $(dwarfdump --uuid "$R/$v/$x" | cut -d' ' -f2) segs $(otool -l "$R/$v/$x" | grep -c LC_SEGMENT_64)"; done
  case $v in base|pr|fix) echo "LIVE $v"; node "$R/tools/live-format.mjs" "$R/$v/orcad/orcad"; for c in "enoent 5" "true 150" "exit3 80"; do echo "SUP $v $c"; ENTRY=provider-supervisor node "$R/tools/sup.mjs" "$R/$v/dm/orca-daemon-runtime" $c; done;; esac
done
git checkout -qf .; df -h . | tail -1
for k in rt/orca-runtime dm/orca-daemon-runtime cli/orca orcad/orcad; do
  n=${k%%/*}; [ $n = dm ] && n=daemon; a=(); l="base ctl pr fix nots"; [ $n = orcad ] && l="$l mainorder both"
  for v in $l; do w=$v; [ $v = ctl ] && w=base; a+=("$n:$v=$R/$w/$k"); done
  shasum -a 256 "$R"/{base,pr,fix}/$k; python3 "$R/tools/macrecheck.py" "$R/c" "${a[@]}"; rm -rf "$R"/c/*
done
