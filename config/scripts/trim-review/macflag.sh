#!/usr/bin/env bash
# What does main's own --trim remove on macOS? Builds main with and without it. Sizes only, no timing.
set -u
R="$RUNNER_TEMP/mf"; mkdir -p "$R"; export ORCAD_BUN_EXECUTABLE="$PWD/node_modules/bun/bin/bun.exe"; N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON"
git checkout -qf --detach da8e8100f878d2707900477efd06c6be7897cca0 || exit 1
for v in flag noflag; do
  [ $v = noflag ] && { sed -i '' "/^    '--trim',$/d" config/scripts/desktop-build/build-daemon-jit-runtime.mjs; sed -i '' "s/^const supportsTrim = .*/const supportsTrim = false/" config/scripts/cli-distribution/build-cli-bun-aot.mjs; sed -i '' "s/^const disableTrim = .*/const disableTrim = true/" config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs; git diff --stat; }
  $N config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs --out-dir "$R/$v" >"$R/$v.log" 2>&1 || tail -5 "$R/$v.log"
  $N config/scripts/desktop-build/build-daemon-jit-runtime.mjs --out-dir "$R/$v" >"$R/$v.log" 2>&1 || tail -5 "$R/$v.log"
  $N config/scripts/cli-distribution/build-cli-bun-aot.mjs --out-dir "$R/$v" >"$R/$v.log" 2>&1 || tail -5 "$R/$v.log"
  for x in orca-runtime orca-daemon-runtime orca; do echo "SIZE main-$v $x $(stat -f %z "$R/$v/$x") $(shasum -a 256 "$R/$v/$x" | cut -c1-64) segs $(otool -l "$R/$v/$x" | grep -c LC_SEGMENT_64)"; done
done
