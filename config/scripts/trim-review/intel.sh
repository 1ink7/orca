#!/usr/bin/env bash
set -u
R="$RUNNER_TEMP/in"; mkdir -p "$R/c"; ROOT=$PWD; FIX=$(git rev-parse HEAD); D=config/scripts/trim-review; cp -r $D "$R/tools"
export ORCAD_BUN_EXECUTABLE="$ROOT/node_modules/bun/bin/bun.exe" ORCA_BACKGROUND_LAUNCH=1
N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON"
sysctl -n machdep.cpu.brand_string hw.ncpu; sw_vers -productVersion; fdesetup status
b() { "${@:2}" >"$R/$1.log" 2>&1 || { echo "BUILD FAILED $1"; tail -20 "$R/$1.log"; }; }
for v in base:2017aa53d8e16f2bb0d232d0fec29d2e5f40974d pr:8c3c95e0c25b82c4bed2ff11be5d10dd2a3ea084 fix:$FIX; do
  git checkout -qf --detach "${v#*:}" || exit 1; v=${v%%:*}
  b $v-rt $N config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs --out-dir "$R/$v/rt"
  b $v-dm $N config/scripts/desktop-build/build-daemon-jit-runtime.mjs --out-dir "$R/$v/dm"
  b $v-cli $N config/scripts/cli-distribution/build-cli-bun-aot.mjs --out-dir "$R/$v/cli"
  b $v-no $N config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs --no-aot-order --out-dir "$R/$v/noorder"
  b $v-dn $N config/scripts/desktop-build/build-daemon-jit-runtime.mjs --no-aot-order --out-dir "$R/$v/dn"
  b $v-cn $N config/scripts/cli-distribution/build-cli-bun-aot.mjs --no-aot-order --out-dir "$R/$v/cn"
  [ $v = pr ] && b $v-nt $N config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs --no-trim --out-dir "$R/$v/notrim"
done
a=(); for v in base pr fix; do a+=("rt:$v=$R/$v/rt/orca-runtime"); done
a+=("rt:base-noorder=$R/base/noorder/orca-runtime" "rt:pr-noorder=$R/pr/noorder/orca-runtime" "rt:pr-notrim=$R/pr/notrim/orca-runtime")
python3 "$R/tools/intel.py" "$R/c" "${a[@]}"; rm -f "$R"/c/*
a=(); for v in base pr fix; do a+=("daemon:$v=$R/$v/dm/orca-daemon-runtime" "cli:$v=$R/$v/cli/orca"); done
a+=("daemon:pr-noorder=$R/pr/dn/orca-daemon-runtime" "cli:pr-noorder=$R/pr/cn/orca")
python3 "$R/tools/intel.py" "$R/c" "${a[@]}"
