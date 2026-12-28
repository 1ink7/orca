#!/usr/bin/env bash
# Diagnostic, no pass rule: what each removed feature costs in Mach-O segments and start time on a Mac.
set -u
R="$RUNNER_TEMP/bi"; mkdir -p "$R/c"; ROOT=$PWD; D=config/scripts/trim-review
export ORCAD_BUN_EXECUTABLE="$ROOT/node_modules/bun/bin/bun.exe" ORCA_BACKGROUND_LAUNCH=1
F=config/scripts/desktop-build/bun-aot-compile.mjs; cp $F "$R/orig.mjs"
node -e "
const fs=require('fs');let s=fs.readFileSync('$F','utf8');
s=s.replace('const result = await Bun.build(config)', 'if (process.env.TR_DUMP) (await import(\"node:fs\")).writeFileSync(process.env.TR_DUMP, JSON.stringify(config))\n  const result = await Bun.build(config)');fs.writeFileSync('$F',s)"
N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON"
TR_DUMP="$R/runtime.json" $N config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs --out-dir "$R/f1" >"$R/f1.log" 2>&1 || tail -5 "$R/f1.log"
TR_DUMP="$R/daemon.json" $N config/scripts/desktop-build/build-daemon-jit-runtime.mjs --out-dir "$R/f2" >"$R/f2.log" 2>&1 || tail -5 "$R/f2.log"
TR_DUMP="$R/cli.json" $N config/scripts/cli-distribution/build-cli-bun-aot.mjs --out-dir "$R/f3" >"$R/f3.log" 2>&1 || tail -5 "$R/f3.log"
node $D/bisect.mjs "$R"; cp "$R/orig.mjs" $F
for t in runtime daemon cli; do echo "TARGET $t"; mkdir -p "$R/c/$t"; python3 $D/timeall.py "$R/o/$t" "$R/c/$t" $t; rm -rf "$R/c/$t"; done
