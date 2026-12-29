// usage: live-format.mjs <orcad>: format-on-save through a running orcad's own socket, in a throwaway home.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
const bin = resolve(process.argv[2])
const T = mkdtempSync(join(tmpdir(), 'lv-')), data = join(T, 'd'), home = join(T, 'h'), proj = join(T, 'my proj')
for (const d of [data, home, join(proj, 'src', 'deep')]) mkdirSync(d, { recursive: true })
writeFileSync(join(T, 'up.cjs'), "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>process.stdout.write(s.toUpperCase()+'|'+process.argv[2].replaceAll('\\\\','/')))")
for (const f of ['src/deep/a.ts', 'src/b.md', 'c.py']) writeFileSync(join(proj, f), 'x')
const keep = ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'SystemDrive', 'ComSpec', 'PATHEXT', 'WINDIR', 'ProgramData', 'TEMP', 'TMP', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE']
const env = { ...Object.fromEntries(keep.filter((k) => process.env[k]).map((k) => [k, process.env[k]])), HOME: home, USERPROFILE: home, APPDATA: join(home, 'r'), LOCALAPPDATA: join(home, 'l'), ORCA_USER_DATA: data, ORCA_USER_DATA_PATH: data, ORCA_BACKGROUND_LAUNCH: '1' }
const srv = spawn(bin, ['--port', '0', '--json', '--no-pairing'], { cwd: T, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
let out = '', err = ''; srv.stdout.on('data', (d) => (out += d)); srv.stderr.on('data', (d) => (err += d))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
try {
  for (let i = 0; i < 600 && !out.includes('orca_server_ready'); i++) { if (srv.exitCode !== null) throw new Error(`orcad exited ${srv.exitCode}`); await sleep(100) }
  const meta = JSON.parse(readFileSync(join(data, 'orca-runtime.json'), 'utf8'))
  const t = (meta.transports ?? [meta.transport]).find((x) => x.kind === 'unix' || x.kind === 'named-pipe')
  let n = 0
  const rpc = (method, params) => new Promise((ok, no) => {
    const id = `q${n++}`, s = connect(t.endpoint); let b = ''
    const timer = setTimeout(() => { s.destroy(); no(new Error(`${method} timed out`)) }, 40000)
    s.on('connect', () => s.write(`${JSON.stringify({ id, authToken: meta.authToken, method, params })}\n`)); s.on('error', no)
    s.on('data', (d) => { b += d; for (const l of b.split('\n').slice(0, -1)) { const m = JSON.parse(l); if (m.id === id && 'ok' in m) { clearTimeout(timer); s.destroy(); ok(m) } } })
  })
  const add = await rpc('repo.add', { path: proj, kind: 'folder' })
  const repo = add.result?.repo; if (!repo) throw new Error(`repo.add: ${JSON.stringify(add).slice(0, 400)}`)
  const node = process.execPath.replaceAll('\\', '/'), up = join(T, 'up.cjs').replaceAll('\\', '/')
  const upd = await rpc('repo.update', { repo: `id:${repo.id}`, updates: { editorFormatter: { command: `"${node}" "${up}" "\${relativeFile}"`, include: ['**/*.{ts,tsx}', 'src/*.md'] } } })
  if (!upd.ok) throw new Error(`repo.update: ${JSON.stringify(upd).slice(0, 400)}`)
  const list = await rpc('worktree.list', { repo: `id:${repo.id}` }); const wt = list.result?.worktrees?.[0]
  if (!wt) throw new Error(`worktree.list: ${JSON.stringify(list).slice(0, 400)}`)
  for (const [rel, want] of [['src/deep/a.ts', '{"kind":"formatted","text":"HELLO|src/deep/a.ts"}'], ['src/b.md', '{"kind":"formatted","text":"HELLO|src/b.md"}'], ['c.py', '{"kind":"skipped"}']]) {
    const r = await rpc('files.formatText', { worktree: `id:${wt.id}`, relativePath: rel, content: 'hello', expectedExecutionHostId: 'local' })
    const got = JSON.stringify(r.ok ? r.result : r.error); if (got !== want) failed++
    console.log(`LIVE format ${rel} ${got === want ? 'OK' : 'WRONG'} ${got.slice(0, 300)}`)
  }
  const pl = await rpc('plugins.list', null); console.log('LIVE plugins.list', JSON.stringify(pl.ok ? pl.result : pl.error).slice(0, 200))
} catch (e) { failed++; console.log('LIVE ERROR', e.message, err.slice(-1500)) }
srv.kill('SIGTERM'); for (let i = 0; i < 100 && srv.exitCode === null && srv.signalCode === null; i++) await sleep(100)
if (srv.exitCode === null && srv.signalCode === null) srv.kill('SIGKILL')
console.log(`LIVE end failed=${failed} exit=${srv.exitCode ?? srv.signalCode}`); await sleep(300); try { rmSync(T, { recursive: true, force: true }) } catch {}
process.exit(failed ? 1 : 0)
