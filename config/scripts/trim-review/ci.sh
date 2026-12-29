#!/usr/bin/env bash
# Builds base, pr and fix from one checkout, then runs probes and the comparison in RULES.md.
set -u
BASE=27265536a30d476370cc9d2fdd9c4051551137a8; PR=5af677389001dc4cfb48e7e8a68aef176760fadd; FIX=1a84a114aa2f8b53b8f9ac99ecb402a2ea5ca7fe
R="$RUNNER_TEMP/tr"; mkdir -p "$R/p"; ROOT=$PWD; X=""; [ "$RUNNER_OS" = Windows ] && X=.exe
export ORCAD_BUN_EXECUTABLE="$ROOT/node_modules/bun/bin/bun.exe" ORCA_BACKGROUND_LAUNCH=1
"$ORCAD_BUN_EXECUTABLE" --revision
D=config/scripts/trim-review; N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON"
cp -r $D "$R/tools"
node config/scripts/native-build/build-orca-terminal-host.mjs >"$R/rust.log" 2>&1; echo "RUST host $?"; node config/scripts/native-build/build-orca-sidecar.mjs >>"$R/rust.log" 2>&1; echo "RUST sidecar $?"; ls native/orca-*/.build/*
for v in base pr fix; do
  case $v in base) s=$BASE;; pr) s=$PR;; fix) s=$FIX;; esac
  rm -rf $D; git checkout -qf --detach "$s" || exit 1; rm -rf $D; cp -r "$R/tools" $D
  o="$R/$v"; mkdir -p "$o/orcad"
  $N config/scripts/desktop-build/build-daemon-jit-runtime.mjs --out-dir "$o/daemon" >"$o/daemon.log" 2>&1; echo "BUILD $v daemon $?"
  $N config/scripts/cli-distribution/build-cli-bun-aot.mjs --smoke --out-dir "$o/cli" >"$o/cli.log" 2>&1; echo "BUILD $v cli+smoke $?"
  $N config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs --smoke --out-dir "$o/runtime" >"$o/runtime.log" 2>&1; echo "BUILD $v runtime+smoke $?"
  rm -rf out/tr; $N config/scripts/orcad-distribution/server-bundle/build-orcad-bun.mjs --aot --out-dir "$ROOT/out/tr" >"$o/orcad.log" 2>&1; echo "BUILD $v orcad $? (staging may fail without Rust helpers)"
  tail -1 "$o/orcad.log"; cp -R out/tr/. "$o/orcad/"; [ -f "$o/orcad/orcad$X" ] || tail -20 "$o/orcad.log"
  for t in daemon cli runtime; do [ -n "$(ls "$o/$t" 2>/dev/null)" ] || tail -25 "$o/$t.log"; done
  echo "LIVE $v"; node $D/live-format.mjs "$o/orcad/orcad$X"
  for b in runtime/orca-runtime orcad/orcad; do echo "WORKER $v $b"; "$ORCAD_BUN_EXECUTABLE" $D/live-plugin.ts "$o/$b$X" >"$o/worker-$(basename $b).log" 2>&1; echo "rc $? lines $(grep -c '^PLUGIN' "$o/worker-$(basename $b).log") throws $(grep -c THROW "$o/worker-$(basename $b).log")"; [ $v = base ] || { diff "$R/base/worker-$(basename $b).log" "$o/worker-$(basename $b).log" && echo "WORKER SAME AS MAIN"; }; done
  [ $v = base ] || { cp $D/guard.ts .tmp-guard.ts; "$ORCAD_BUN_EXECUTABLE" .tmp-guard.ts; rm .tmp-guard.ts; }
  [ $v = base ] || node $D/probes.mjs "$ORCAD_BUN_EXECUTABLE" "$R/p" $v
done
mkdir "$R/cp"; for v in base pr fix; do cp -r "$R/$v" "$R/cp/$v"; done; cp -r "$R/base" "$R/cp/ctl"
for v in base pr fix; do for b in runtime/orca-runtime orcad/orcad; do echo "PLUGIN $v $b"; "$R/$v/$b$X" --orca-internal-child run-script "$ROOT/$D/plugin-probe.mjs" 2>&1 | head -8; done
  echo "SQLITE $v"; "$R/$v/runtime/orca-runtime$X" --orca-internal-child sqlite-probe 2>&1 | head -5
done
for v in pr fix; do echo "DIRPROBE base/$v"; node $D/adp.mjs "$R/base/runtime/orca-runtime$X" "$R/$v/runtime/orca-runtime$X"; done
if [ "$RUNNER_OS" != Windows ]; then for v in base pr fix; do for c in "enoent 5" "eacces 3" "badcwd 3" "true 150" "exit3 80" "term 3" "stubborn 2" "ownerFdClose 3" "env 2"; do echo "SUP $v $c"; ENTRY=provider-supervisor node $D/sup.mjs "$R/$v/daemon/orca-daemon-runtime" $c; done; done; fi
if [ "$RUNNER_OS" = macOS ]; then for v in base pr fix; do for b in daemon/orca-daemon-runtime cli/orca runtime/orca-runtime orcad/orcad; do echo "SIGN $v $b"; dwarfdump --uuid "$R/$v/$b"; codesign -dvv "$R/$v/$b" 2>&1 | grep -E "Identifier|flags|Signature|TeamId"; codesign -d --entitlements - "$R/$v/$b" 2>&1 | tail -n +2 | tr -d '\n' | cut -c1-300; codesign --verify --strict "$R/$v/$b"; echo " verify $?"; done; done; fi
PY=python3; command -v python3 >/dev/null || PY=python
$PY $D/bench.py "$R/cp" "$R/bench.json"
