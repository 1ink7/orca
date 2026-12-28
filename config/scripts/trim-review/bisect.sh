#!/usr/bin/env bash
# Diagnostic, no pass rule: which removed feature costs start time on a Mac.
set -u
R="$RUNNER_TEMP/bi"; mkdir -p "$R/o" "$R/c"; ROOT=$PWD; D=config/scripts/trim-review
export ORCAD_BUN_EXECUTABLE="$ROOT/node_modules/bun/bin/bun.exe" ORCA_BACKGROUND_LAUNCH=1
F=config/scripts/desktop-build/bun-aot-compile.mjs; cp $F "$R/orig.mjs"
node -e "
const fs=require('fs');let s=fs.readFileSync('$F','utf8');
s=s.replace('const result = await Bun.build(config)', 'if (process.env.TR_DUMP) (await import(\"node:fs\")).writeFileSync(process.env.TR_DUMP, JSON.stringify(config))\n  const result = await Bun.build(config)');fs.writeFileSync('$F',s)"
TR_DUMP="$R/cfg.json" node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON config/scripts/desktop-build/build-desktop-bun-aot-runtime.mjs --out-dir "$R/first" >"$R/first.log" 2>&1 || tail -5 "$R/first.log"
one() { node -e "
const fs=require('fs');const c=JSON.parse(fs.readFileSync('$R/cfg.json'));c.compile.outfile='$R/o/$1';const r='$2';
c.compile.trim=r==='auto'?true:{remove:r==='all'?c.compile.trim.remove:r==='none'?[]:r[0]==='-'?c.compile.trim.remove.filter(x=>!r.slice(1).split(',').includes(x)):r.split(',')};
process.stdout.write(JSON.stringify(c))" | "$ORCAD_BUN_EXECUTABLE" $F >"$R/$1.log" 2>&1 || { echo "BUILD FAILED $1"; tail -3 "$R/$1.log"; }; }
one auto auto; one none none; one all all
for f in $(node -p "JSON.parse(require('fs').readFileSync('$R/cfg.json')).compile.trim.remove.join(' ')"); do one "only-$f" "$f"; done
cp "$R/orig.mjs" $F
for v in auto all; do echo "LAYOUT $v"; otool -l "$R/o/$v" | awk '/segname|vmsize|filesize|initprot/{printf "%s ",$0} /flags/{print ""}' | grep -a segname | tr -s ' ' | sort | uniq | cut -c1-220 | head -40; done
python3 $D/bisect.py "$R/o" "$R/c"
