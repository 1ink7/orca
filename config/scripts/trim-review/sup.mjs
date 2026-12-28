/* oxlint-disable */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
const [bin, only, nStr] = process.argv.slice(2)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function run(
  cmd,
  {
    spec = {},
    act,
    ownerFd = true,
    ipc = true,
    timeout = 9000,
    stdin,
    env = {},
    endStdin = false
  } = {}
) {
  return new Promise((resolve) => {
    const s = {
      cwd: '/tmp',
      ownerPid: process.pid,
      lifetime: 'session',
      closeRequest: 'stdin-end-and-sigterm',
      stdinEndGraceMs: 1000,
      sigtermGraceMs: 3000,
      nodeEnv: {},
      ...(ownerFd ? { ownerDeathFd: ipc ? 4 : 3 } : {}),
      ...spec
    }
    const t0 = performance.now()
    const c = spawn(
      bin,
      ['--provider-supervisor', '--', ...cmd].map((x, i) => (i === 0 ? process.env.ENTRY : x)),
      {
        detached: true,
        cwd: '/tmp',
        env: {
          ...process.env,
          ...env,
          ORCA_PROVIDER_SUPERVISOR_SPEC: Buffer.from(JSON.stringify(s)).toString('base64')
        },
        stdio: ['pipe', 'pipe', 'pipe', ...(ipc ? ['ipc'] : []), ...(ownerFd ? ['pipe'] : [])]
      }
    )
    let out = '',
      err = '',
      msg = null,
      disc = null
    c.stdout.on('data', (d) => (out += d))
    c.stderr.on('data', (d) => (err += d))
    c.stdin.on('error', () => {})
    c.on('message', (m) => (msg = m))
    c.on('disconnect', () => (disc = Math.round(performance.now() - t0)))
    if (stdin !== undefined) {c.stdin.end(stdin)}
    else if (endStdin) {c.stdin.end()}
    let to = false
    const k = setTimeout(() => {
      to = true
      if (msg?.pgid)
        {try {
          process.kill(-msg.pgid, 'SIGKILL')
        } catch {}}
      c.kill('SIGKILL')
    }, timeout)
    act?.(c, () => msg)
    c.on('close', (code, signal) => {
      clearTimeout(k)
      resolve({
        code,
        signal,
        hung: to,
        out: out.length > 200 ? `len${out.length}` : out,
        err: err.slice(0, 260),
        pgid: !!msg?.pgid,
        disc: disc !== null,
        ms: Math.round(performance.now() - t0),
        pg: msg?.pgid
      })
    })
  })
}
const cases = {
  echo: () => run(['/bin/echo', 'hi']),
  true: () => run([existsSync('/bin/true') ? '/bin/true' : '/usr/bin/true']),
  exit3: () => run(['/bin/sh', '-c', 'echo e >&2; exit 3']),
  selfkill: () => run(['/bin/sh', '-c', 'kill -KILL $$']),
  selfterm: () => run(['/bin/sh', '-c', 'kill -TERM $$']),
  enoent: () => run(['/nope/x']),
  enoentPath: () => run(['nope-cmd-x']),
  eacces: () => run(['/etc/hosts']),
  badcwd: () => run(['/bin/echo', 'x'], { spec: { cwd: '/nope' } }),
  nul: () => run(['/bin/echo'], { spec: { cwd: 'a\0b' } }),
  noipcEnoent: () => run(['/nope/x'], { ipc: false, ownerFd: false }),
  noipcEcho: () => run(['/bin/echo', 'hi'], { ipc: false, ownerFd: false }),
  nocmd: () => run([]),
  empty: () => run(['']),
  cat: () => run(['/bin/cat'], { stdin: 'hello' }),
  catbig: () => run(['/bin/cat'], { stdin: 'x'.repeat(3e6), spec: { lifetime: 'one-shot' } }),
  bigout: () => run(['/bin/sh', '-c', 'head -c 5000000 /dev/zero']),
  bigerr: () => run(['/bin/sh', '-c', 'head -c 400 /dev/zero | tr "\\0" e >&2; exit 5']),
  wrongOwner: () => run(['/bin/echo', 'hi'], { spec: { ownerPid: 1 } }),
  stdinEnd: () => run(['/bin/sleep', '30'], { endStdin: true }),
  stdinEndOneShot: () =>
    run(['/bin/sh', '-c', 'sleep 1.5; echo done'], {
      endStdin: true,
      spec: { lifetime: 'one-shot' }
    }),
  term: () => run(['/bin/sleep', '30'], { act: (c) => setTimeout(() => c.kill('SIGTERM'), 300) }),
  int: () => run(['/bin/sleep', '30'], { act: (c) => setTimeout(() => c.kill('SIGINT'), 300) }),
  hup: () => run(['/bin/sleep', '30'], { act: (c) => setTimeout(() => c.kill('SIGHUP'), 300) }),
  usr2: () =>
    run(['/bin/sh', '-c', 'trap "" TERM; while :; do sleep 0.1; done'], {
      act: (c) => setTimeout(() => c.kill('SIGUSR2'), 300)
    }),
  stubborn: () =>
    run(['/bin/sh', '-c', 'trap "" TERM; while :; do sleep 0.1; done'], {
      act: (c) => setTimeout(() => c.kill('SIGTERM'), 300)
    }),
  stubbornCut: () =>
    run(['/bin/sh', '-c', 'trap "" TERM; while :; do sleep 0.1; done'], {
      act: (c) => {
        setTimeout(() => c.kill('SIGTERM'), 300)
        setTimeout(() => c.kill('SIGUSR2'), 900)
      }
    }),
  oneShotHelper: () =>
    run(
      [
        '/bin/sh',
        '-c',
        '(trap "" TERM; sleep 20) & trap "exit 0" TERM; while :; do sleep 0.1; done'
      ],
      { spec: { lifetime: 'one-shot' }, act: (c) => setTimeout(() => c.kill('SIGTERM'), 300) }
    ),
  ownerFdClose: () =>
    run(['/bin/sleep', '30'], { act: (c) => setTimeout(() => c.stdio[4].destroy(), 300) }),
  ownerFdCloseGraceful: () =>
    run(['/bin/cat'], {
      spec: { closeRequest: 'stdin-end' },
      act: (c) => setTimeout(() => c.stdio[4].destroy(), 300)
    }),
  env: () =>
    run(
      [
        '/bin/sh',
        '-c',
        'echo "$FOO|$NODE_OPTIONS|$ELECTRON_RUN_AS_NODE|$BUN_BE_BUN|$ORCA_PROVIDER_SUPERVISOR_SPEC|$PWD"'
      ],
      {
        spec: { nodeEnv: { NODE_OPTIONS: '--no-warnings' } },
        env: { FOO: 'f', ELECTRON_RUN_AS_NODE: '1' }
      }
    ),
  fds: () =>
    run([
      '/bin/sh',
      '-c',
      'ls -l /proc/self/fd | awk "{print \\$9,\\$10,\\$11}" | grep -v "pipe:\\|socket:\\|^ *$" ; ls /proc/self/fd | tr "\\n" " "'
    ]),
  argv0: () => run(['sh', '-c', 'echo $0; tr "\\0" " " < /proc/$$/cmdline']),
  earlyTerm: () =>
    run(['/bin/sleep', '30'], {
      act: (c) =>
        c.on('spawn', () => setTimeout(() => c.kill('SIGTERM'), Number(process.env.D ?? 12)))
    }),
  relative: () => run(['./rel.sh'], { spec: { cwd: '/tmp/reltest' } })
}
if (only && only !== 'all') {
  const n = Number(nStr ?? 1),
    h = {}
  for (let i = 0; i < n; i++) {
    const r = await cases[only]()
    if (r.pg)
      {try {
        process.kill(-r.pg, 0)
        r.leak = true
        process.kill(-r.pg, 'SIGKILL')
      } catch {}}
    const ms = r.ms
    delete r.ms
    delete r.pg
    const k = JSON.stringify(r)
    ;(h[k] ??= []).push(ms)
  }
  for (const [k, v] of Object.entries(h))
    {console.log(v.length, k, 'ms med', v.sort((a, b) => a - b)[v.length >> 1])}
} else
  {for (const [n, f] of Object.entries(cases)) {
    const r = await f()
    if (r.pg)
      try {
        process.kill(-r.pg, 0)
        r.leak = true
        process.kill(-r.pg, 'SIGKILL')
      } catch {}
    const ms = r.ms
    delete r.pg
    delete r.ms
    console.log(n.padEnd(20), JSON.stringify(r), '~' + Math.round(ms / 100) / 10 + 's')
  }}
