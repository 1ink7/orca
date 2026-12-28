/* oxlint-disable */
import { spawnSync } from 'node:child_process'
import fs, { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
const [a, b] = process.argv.slice(2)
const d = fs.mkdtempSync(`${realpathSync(tmpdir())  }/adp-`)
fs.mkdirSync(`${d  }/real/sub/Ünï`, { recursive: true })
fs.symlinkSync(`${d  }/real`, `${d  }/link`, 'junction')
fs.symlinkSync(`${d  }/gone`, `${d  }/dang`, 'junction')
fs.mkdirSync(`${d  }/locked/in`, { recursive: true })
fs.chmodSync(`${d  }/locked`, 0)
const ws = [
  '',
  '/',
  d,
  `${d  }/real`,
  `${d  }/real/`,
  `${d  }/link`,
  `${d  }/link/sub`,
  `${d  }/dang`,
  `${d  }/dang/x`,
  `${d  }/missing/deep`,
  `${d  }/locked/in`,
  'relative',
  'C:\\x',
  '\\\\wsl.localhost\\U\\h',
  '//wsl$/U/h',
  '//srv/share',
  `${d  }/real//sub`,
  d + '/real/sub/Ünï'.normalize('NFD'),
  `${d  }/real/\0`,
  '/x'.repeat(3000)
]
const src = [
  '',
  '/',
  `${d  }/real`,
  `${d  }/link`,
  `${d  }/real/sub`,
  ` ${  d  }/real/sub `,
  `${d  }/link/sub/a\\b//c/`,
  `${d  }/REAL`,
  d + '/real/sub/Ünï'.normalize('NFD'),
  `${d  }/real/sub/Ünï`,
  'C:\\X\\y',
  '//wsl.localhost/U/h/z',
  `${d  }/missing/deep/q`,
  `${d  }/realx`,
  `${d  }/real/../real`,
  '.',
  `${d  }/dang/x`
]
const inputs = ws.flatMap((w) =>
  src.map((s) => JSON.stringify({ version: 1, workspaceCwd: w, sourceCwd: s }))
)
inputs.push(
  '',
  '{',
  'null',
  '1',
  '"x"',
  '[]',
  '{}',
  '{"version":2,"workspaceCwd":"/","sourceCwd":"/"}',
  '{"version":"1","workspaceCwd":"/","sourceCwd":"/"}',
  '{"version":1,"workspaceCwd":1,"sourceCwd":"/"}',
  '{"version":1,"workspaceCwd":"/"}',
  '{"version":1,"workspaceCwd":"/tmp","sourceCwd":"/tmp","extra":1,"__proto__":{"a":1}}',
  '{"version":1,"workspaceCwd":"/tmp","sourceCwd":"/tmp"} x',
  '\ufeff{"version":1,"workspaceCwd":"/tmp","sourceCwd":"/tmp"}'
)
let diff = 0,
  ok = 0
const run = (bin, i) => {
  const r = spawnSync(bin, ['--orca-internal-child', 'adopted-directory-probe'], {
    input: i,
    encoding: 'utf8',
    timeout: 9000
  })
  return JSON.stringify([r.status, r.signal, r.stdout, r.stderr])
}
for (const i of inputs) {
  const x = run(a, i),
    y = run(b, i)
  if (x !== y) {
    diff++
    if (diff < 6) {console.log(i.slice(0, 160), '\n ', x.slice(0, 200), '\n ', y.slice(0, 200))}
  } else if (x.startsWith('[0')) {ok++}
}
fs.chmodSync(`${d  }/locked`, 0o700)
fs.rmSync(d, { recursive: true })
console.log('inputs', inputs.length, 'diff', diff, 'same&exit0', ok)
