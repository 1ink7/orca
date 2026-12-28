/* oxlint-disable no-console -- a diagnostic printed to the CI log */
// Builds one program per removed feature, counts what each costs, then builds the best-value sets.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
const root = process.argv[2]
const runner = 'config/scripts/desktop-build/bun-aot-compile.mjs'
const segments = (file) =>
  (
    spawnSync('otool', ['-l', file], { encoding: 'utf8', maxBuffer: 1e9 }).stdout.match(
      /cmd LC_SEGMENT_64/g
    ) ?? []
  ).length
for (const target of ['runtime', 'daemon', 'cli']) {
  const base = JSON.parse(readFileSync(join(root, `${target}.json`), 'utf8'))
  const all = base.compile.trim.remove
  mkdirSync(join(root, 'o', target), { recursive: true })
  mkdirSync(join(root, 'probe', target), { recursive: true })
  const build = (dir, name, trim) => {
    const outfile = join(root, dir, target, name)
    const input = JSON.stringify({ ...base, compile: { ...base.compile, outfile, trim } })
    const r = spawnSync(process.env.ORCAD_BUN_EXECUTABLE, [runner], {
      input,
      encoding: 'utf8',
      maxBuffer: 1e9
    })
    if (r.status !== 0) {
      console.log('BUILD FAILED', target, name, r.stderr.slice(-300))
      return null
    }
    const got = { name, size: statSync(outfile).size, segments: segments(outfile) }
    console.log('BUILT', target, name, got.size, 'segments', got.segments)
    return got
  }
  const auto = build('o', 'auto', true)
  build('o', 'all', { remove: all })
  const value = []
  for (const f of all) {
    const got = build('probe', f, { remove: [f] })
    if (got) {
      value.push({ f, saved: auto.size - got.size, extra: got.segments - auto.segments })
    }
  }
  value.sort((a, b) => b.saved / Math.max(1, b.extra) - a.saved / Math.max(1, a.extra))
  console.log(
    'VALUE',
    target,
    value.map((v) => `${v.f}:${(v.saved / 1e6).toFixed(2)}MB/${v.extra}`).join(' ')
  )
  for (const k of [1, 2, 4, 8, 14]) {
    const remove = value
      .filter((v) => v.saved > 0)
      .slice(0, k)
      .map((v) => v.f)
    console.log('SET', target, `top${k}`, remove.join(','))
    build('o', `top${k}`, { remove })
  }
}
