/* oxlint-disable */
// Per target: run each feature probe under the base and trimmed settings and print what differs.
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
const [bun, out, label] = process.argv.slice(2)
const here = import.meta.dirname
const x = process.platform === 'win32' ? '.exe' : ''
const build = (src, target, mode) => {
  const f = resolve(out, `${label}-${src}-${target}-${mode}${x}`)
  const r = spawnSync(bun, [join(here, 'bp.mjs'), join(here, `${src}.mjs`), target, f, mode], {
    stdio: 'inherit'
  })
  if (r.status !== 0) {
    console.log('BUILD FAILED', src, target, mode)
    process.exitCode = 1
  }
  return f
}
const one = (f, n) => {
  const r = spawnSync(f, [n], { encoding: 'utf8', timeout: 15000, cwd: tmpdir(), input: '' })
  const l = (r.stdout ?? '').split('\n').findLast((s) => s.startsWith(`${n}\t`))
  return l
    ? l.slice(n.length + 1)
    : `DIED rc=${r.status} ${r.signal ?? ''} ${(r.stderr ?? '').trim().slice(0, 90)}`
}
for (const target of ['daemon', 'cli', 'runtime']) {
  const [b, t] = ['base', 'trim'].map((m) => build('probe', target, m))
  const names = spawnSync(b, ['--list'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean)
  let same = 0
  for (const n of names) {
    const p = one(b, n),
      q = one(t, n)
    if (p.split('\t')[0] === q.split('\t')[0]) {same++}
    else {console.log(`PROBE ${label} ${target} | ${n} | base ${p} | trim ${q}`)}
  }
  console.log(`PROBE ${label} ${target}: ${names.length} probes, ${same} same outcome`)
}
for (const m of ['base', 'trim']) {
  const r = spawnSync(build('format', 'runtime', m), [], { encoding: 'utf8', timeout: 30000 })
  console.log(`FORMAT ${label} ${m}`, r.status, r.stdout.trim(), r.stderr.trim().slice(0, 200))
}
