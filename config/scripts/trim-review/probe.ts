import * as cp from 'node:child_process'
import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as fsp from 'node:fs/promises'
import * as net from 'node:net'
import * as os from 'node:os'
import * as path from 'node:path'
import * as util from 'node:util'
import * as v8 from 'node:v8'
import * as zlib from 'node:zlib'
import * as url from 'node:url'
import * as readline from 'node:readline'
import * as ph from 'node:perf_hooks'
import { Worker, MessageChannel } from 'node:worker_threads'
import { createRequire } from 'node:module'
const req = createRequire('/')
const T: [string, () => unknown][] = [
  ['date.toString', () => new Date(0).toString()],
  ['date.toLocaleString', () => new Date(0).toLocaleString()],
  ['date.toLocaleTimeString', () => new Date(0).toLocaleTimeString('en-GB')],
  ['date.parse local', () => Date.parse('Jan 5 2020 10:00 EST')],
  ['num.toLocaleString', () => (1234567).toLocaleString()],
  ['localeCompare', () => 'a'.localeCompare('b')],
  ['localeCompare ident', () => ['b', 'a', 'é'].sort((x, y) => x.localeCompare(y)).join()],
  ['normalize', () => 'é'.normalize('NFD').length + ' ' + 'e\u0301'.normalize('NFC').length],
  ['toLocaleLowerCase', () => 'İA'.toLocaleLowerCase()],
  ['toLocaleUpperCase tr', () => 'i'.toLocaleUpperCase('tr')],
  ['regex \\p', () => /\p{Emoji_Presentation}/u.test('😀') + ' ' + /\p{Script=Han}/v.test('漢')],
  ['regex iu', () => /ſ/iu.test('S')],
  ['regex dynamic', () => new RegExp('a' + String(1), 'g').test('a1')],
  ['Intl.DateTimeFormat', () => Intl.DateTimeFormat().resolvedOptions().timeZone],
  ['Intl.Collator', () => new Intl.Collator('en', { numeric: true }).compare('a2', 'a10')],
  ['Intl.NumberFormat', () => new Intl.NumberFormat('de').format(1234.5)],
  ['Intl.RelativeTimeFormat', () => new Intl.RelativeTimeFormat('en').format(-1, 'day')],
  ['Intl.ListFormat', () => new Intl.ListFormat('en').format(['a', 'b'])],
  ['Intl.PluralRules', () => new Intl.PluralRules('ru').select(2)],
  [
    'Intl.Segmenter',
    () => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment('👨‍👩‍👧a')].length
  ],
  ['Temporal', () => String((globalThis as any).Temporal.PlainDate.from('2020-01-01'))],
  [
    'console.log misc',
    () =>
      util.inspect({
        d: new Date(0),
        m: new Map([[1, 2]]),
        e: new Error('x').message,
        r: /a/g,
        b: 1n,
        u: new Uint8Array(2)
      })
  ],
  ['util.inspect numericSeparator', () => util.inspect(123456789, { numericSeparator: true })],
  ['util.inspect sorted', () => util.inspect({ b: 1, a: 2 }, { sorted: true })],
  ['console.table', () => console.table([{ a: 1 }])],
  ['stringWidth', () => util.stripVTControlCharacters('\x1b[31ma')],
  ['error stack', () => (new Error('q').stack ?? '').split('\n').length > 1],
  ['new Function', () => new Function('return 1')()],
  ['eval', () => (0, eval)('1+1')],
  ['node:vm', () => req('node:vm').runInNewContext('1+1')],
  ['WebAssembly', () => WebAssembly.validate(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]))],
  [
    'node:sqlite',
    () => {
      const { DatabaseSync } = req('node:sqlite')
      const d = new DatabaseSync(':memory:')
      return JSON.stringify(d.prepare('select 1 a').get())
    }
  ],
  ['crypto hash', () => crypto.createHash('sha256').update('a').digest('hex').slice(0, 8)],
  ['crypto hash oneshot', () => (crypto as any).hash('sha1', 'a').slice(0, 8)],
  ['crypto randomUUID', () => crypto.randomUUID().length],
  [
    'crypto cipher',
    () => {
      const c = crypto.createCipheriv('aes-256-gcm', Buffer.alloc(32), Buffer.alloc(12))
      return Buffer.concat([c.update('a'), c.final()]).length
    }
  ],
  ['crypto ed25519', () => crypto.generateKeyPairSync('ed25519').publicKey.type],
  [
    'crypto x25519 dh',
    () => {
      const a = crypto.generateKeyPairSync('x25519'),
        b = crypto.generateKeyPairSync('x25519')
      return crypto.diffieHellman({ privateKey: a.privateKey, publicKey: b.publicKey }).length
    }
  ],
  ['crypto scrypt', () => crypto.scryptSync('a', 'b', 16).length],
  [
    'crypto.subtle',
    async () => (await crypto.webcrypto.subtle.digest('SHA-256', new Uint8Array(1))).byteLength
  ],
  ['globalThis.crypto.randomUUID', () => globalThis.crypto.randomUUID().length],
  ['crypto.getRandomValues', () => globalThis.crypto.getRandomValues(new Uint8Array(3)).length],
  ['zlib gzip', () => zlib.gunzipSync(zlib.gzipSync('abc')).toString()],
  ['zlib brotli', () => zlib.brotliDecompressSync(zlib.brotliCompressSync('abc')).toString()],
  [
    'zlib zstd',
    () => (zlib as any).zstdDecompressSync((zlib as any).zstdCompressSync('abc')).toString()
  ],
  [
    'fs.glob',
    async () => {
      const o = []
      for await (const f of (fsp as any).glob('/etc/host*')) o.push(f)
      return o.length > 0
    }
  ],
  ['fs.globSync', () => (fs as any).globSync('/etc/host*').length > 0],
  ['path.matchesGlob', () => (path as any).matchesGlob('/a/b.ts', '/a/*.ts')],
  [
    'fs.watch',
    () => {
      const w = fs.watch(os.tmpdir())
      w.close()
      return 1
    }
  ],
  [
    'fs.cpSync',
    () => {
      const d = fs.mkdtempSync(os.tmpdir() + '/p-')
      fs.writeFileSync(d + '/a', '1')
      fs.cpSync(d, d + '2', { recursive: true })
      fs.rmSync(d, { recursive: true })
      fs.rmSync(d + '2', { recursive: true })
      return 1
    }
  ],
  ['readdir recursive', () => fs.readdirSync('/etc/ssl', { recursive: true }).length > 0],
  ['structuredClone', () => structuredClone(new Map([[1, new Date(0)]])).size],
  ['v8.serialize', () => v8.deserialize(v8.serialize({ a: 1 })).a],
  ['v8 heap stats', () => v8.getHeapStatistics().total_heap_size > 0],
  ['v8.getHeapSpaceStatistics', () => v8.getHeapSpaceStatistics().length],
  [
    'v8.writeHeapSnapshot',
    () => {
      const f = v8.writeHeapSnapshot(os.tmpdir() + '/x.heapsnapshot')
      fs.unlinkSync(f)
      return 1
    }
  ],
  ['v8.setFlags', () => v8.setFlagsFromString('--expose-gc')],
  [
    'inspector Profiler',
    async () => {
      const { Session } = req('node:inspector')
      const s = new Session()
      s.connect()
      return await new Promise((r) =>
        s.post('Profiler.enable', (e: any) =>
          s.post('Profiler.start', (e2: any) =>
            s.post('Profiler.stop', (e3: any, p: any) =>
              r(String(e?.message ?? e2?.message ?? e3?.message ?? Object.keys(p.profile)))
            )
          )
        )
      )
    }
  ],
  ['inspector.url', () => String(req('node:inspector').url())],
  ['process.report', () => Object.keys((process as any).report.getReport().header).length > 3],
  ['process.execve type', () => typeof (process as any).execve],
  ['process.title', () => typeof process.title],
  [
    'perf eventLoopDelay',
    () => {
      const h = ph.monitorEventLoopDelay()
      h.enable()
      h.disable()
      return h.min >= 0
    }
  ],
  [
    'perf mark',
    () => {
      performance.mark('a')
      return performance.measure('m', 'a').duration >= 0
    }
  ],
  ['spawnSync', () => cp.spawnSync('/bin/echo', ['hi']).stdout.toString().trim()],
  ['spawn missing', () => new Promise((r) => cp.spawn('/nope').on('error', (e: any) => r(e.code)))],
  ['exec', () => new Promise((r) => cp.exec('echo $0; exit 3', (e: any, o) => r(e.code + o)))],
  [
    'net echo',
    () =>
      new Promise((r, j) => {
        const s = net
          .createServer((c) => c.end('x'))
          .listen(0, '127.0.0.1', () =>
            net
              .connect((s.address() as any).port, '127.0.0.1')
              .on('data', (d) => {
                s.close()
                r(String(d))
              })
              .on('error', j)
          )
          .on('error', j)
      })
  ],
  [
    'unix sock',
    () =>
      new Promise((r, j) => {
        const p = os.tmpdir() + '/ps' + process.pid
        const s = net
          .createServer((c) => c.end('x'))
          .listen(p, () =>
            net
              .connect(p)
              .on('data', (d) => {
                s.close()
                r(String(d))
              })
              .on('error', j)
          )
          .on('error', j)
      })
  ],
  [
    'http roundtrip',
    () =>
      new Promise((r, j) => {
        const http = req('node:http')
        const s = http
          .createServer((_: any, res: any) => res.end('h'))
          .on('error', j)
          .listen(0, '127.0.0.1', () =>
            http
              .get({ port: s.address().port, host: '127.0.0.1' }, (res: any) =>
                res.on('data', (d: any) => {
                  s.close()
                  s.closeAllConnections?.()
                  r(String(d))
                })
              )
              .on('error', j)
          )
      })
  ],
  ['fetch data', async () => (await fetch('data:text/plain,hi')).text()],
  ['fetch file', async () => (await fetch('file:///etc/hostname')).status],
  ['Blob/Response', async () => await new Response(new Blob(['x'])).text()],
  [
    'FormData',
    () => {
      const f = new FormData()
      f.append('a', new Blob(['1']), 'n')
      return [...f.keys()].join()
    }
  ],
  [
    'CompressionStream',
    async () =>
      (
        await new Response(
          new Blob(['x']).stream().pipeThrough(new CompressionStream('gzip'))
        ).arrayBuffer()
      ).byteLength
  ],
  [
    'dgram',
    () => {
      const d = req('node:dgram').createSocket('udp4')
      d.close()
      return 1
    }
  ],
  ['dns', async () => (await req('node:dns/promises').lookup('localhost')).family],
  [
    'http2',
    () => {
      const s = req('node:http2').createServer()
      s.close()
      return 1
    }
  ],
  ['tls ctx', () => typeof req('node:tls').createSecureContext()],
  ['tls rootCerts', () => req('node:tls').rootCertificates.length],
  [
    'MessageChannel',
    () =>
      new Promise((r) => {
        const m = new MessageChannel()
        m.port2.on('message', (x) => {
          r(x)
          m.port1.close()
        })
        m.port1.postMessage(4)
      })
  ],
  [
    'worker eval',
    () =>
      new Promise((r, j) => {
        const w = new Worker('require("worker_threads").parentPort.postMessage(5)', { eval: true })
        w.on('message', r)
        w.on('error', j)
      })
  ],
  ['readline', () => typeof readline.createInterface({ input: process.stdin }).close()],
  ['url punycode', () => url.domainToASCII('ñ.com') + new URL('http://ñ.com').host],
  [
    'TextDecoder euc-jp',
    () =>
      new TextDecoder('euc-jp').encoding +
      new TextDecoder('gb18030').decode(new Uint8Array([0xc4, 0xe3]))
  ],
  ['TextDecoder utf-16le', () => new TextDecoder('utf-16le').decode(new Uint8Array([65, 0]))],
  [
    'util.parseArgs',
    () =>
      JSON.stringify(
        util.parseArgs({ args: ['-f'], options: { f: { type: 'boolean', short: 'f' } } }).values
      )
  ],
  ['util.getSystemErrorName', () => util.getSystemErrorName(-2)],
  ['util.MIMEType', () => String(new util.MIMEType('text/plain'))],
  ['util.styleText', () => util.styleText('red', 'a').length],
  ['util.diff', () => (util as any).diff?.('a', 'b')?.length],
  [
    'module.stripTypeScriptTypes',
    () => req('node:module').stripTypeScriptTypes('let a: number = 1')
  ],
  ['module.findPackageJSON', () => String(req('node:module').findPackageJSON?.('/x'))],
  ['node:test import', () => typeof req('node:test').test],
  [
    'node:test run',
    () => {
      req('node:test').test('n', () => {})
      return 1
    }
  ],
  ['node:wasi', () => typeof req('node:wasi').WASI],
  ['node:cluster', () => req('node:cluster').isPrimary],
  ['node:sea', () => req('node:sea').isSea()],
  [
    'os stuff',
    () =>
      os.userInfo().username.length > 0 && os.cpus().length > 0 && os.networkInterfaces() !== null
  ],
  ['Bun.version', () => (globalThis as any).Bun.version],
  [
    'Bun.file json',
    async () => (await (globalThis as any).Bun.file('/etc/hostname').text()).length > 0
  ],
  ['Bun.Glob', () => new (globalThis as any).Bun.Glob('*.ts').match('a.ts')],
  ['Bun.YAML', () => JSON.stringify((globalThis as any).Bun.YAML.parse('a: 1'))],
  ['Bun.TOML', () => JSON.stringify((globalThis as any).Bun.TOML.parse('a=1'))],
  ['Bun.semver', () => (globalThis as any).Bun.semver.satisfies('1.0.0', '^1')],
  ['Bun.$', async () => (await (globalThis as any).Bun.$`echo 1`.quiet()).exitCode],
  ['Bun.password', () => (globalThis as any).Bun.password.hashSync('a').length > 5],
  ['Bun.hash', () => typeof (globalThis as any).Bun.hash('a')],
  ['Bun.spawnSync', () => (globalThis as any).Bun.spawnSync(['true']).exitCode],
  ['HTMLRewriter', () => typeof new (globalThis as any).HTMLRewriter()],
  ['URLPattern', () => typeof new (globalThis as any).URLPattern({ pathname: '/a' })],
  [
    'import json from disk',
    async () => {
      const f = os.tmpdir() + '/pj' + process.pid + '.json'
      fs.writeFileSync(f, '{"a":1}')
      try {
        return JSON.stringify(req(f))
      } finally {
        fs.unlinkSync(f)
      }
    }
  ],
  ['setUncaught', () => process.hasUncaughtExceptionCaptureCallback()],
  [
    'stream web',
    async () =>
      (
        await new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new Uint8Array(1))
              c.close()
            }
          })
        ).arrayBuffer()
      ).byteLength
  ],
  ['cpuUsage', () => process.cpuUsage().user > 0 && process.memoryUsage().rss > 0]
]
const one = process.argv[2]
const run = async (n: string, f: () => unknown) => {
  try {
    const v = await Promise.race([
      f(),
      new Promise((_, j) => setTimeout(() => j(new Error('TIMEOUT')), 4000).unref())
    ])
    fs.writeSync(1, `${n}\tOK\t${String(v).slice(0, 90).replaceAll('\n', ' ')}\n`)
  } catch (e: any) {
    fs.writeSync(1, `${n}\tTHROW\t${e?.code ?? ''} ${String(e?.message ?? e).slice(0, 70)}\n`)
  }
}
if (one === '--list') {
  for (const [n] of T) fs.writeSync(1, n + '\n')
  process.exit(0)
}
const hit = T.find(([n]) => n === one)
if (hit) run(...hit).then(() => process.exit(0))
