// usage: bun live-plugin.ts <orca-runtime|orcad>: runs a real plugin worker through Orca's own startPluginWorker.
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
process.env.ORCA_DESKTOP_BUN_AOT_RUNTIME = resolve(process.argv[2])
const { startPluginWorker } = await import('../../../src/main/plugins/workers/parent-process/plugin-host-process')
const root = mkdtempSync(join(tmpdir(), 'plug-')); mkdirSync(join(root, 'store'))
writeFileSync(join(root, 'store', 'index.ts'), 'export enum K { A = 7 }\nexport const add = (a: number, b: number): number => a + b\n')
const probe = readFileSync(join(import.meta.dir, 'bun-api-probe.mjs'), 'utf8').replace(/^const only[\s\S]*$/m, '')
writeFileSync(join(root, 'main.ts'), `${probe.replace(/^const d = /m, 'const d: string = ')}
import { K, add } from './store'
export default async function activate(orca: any) {
  orca.commands.register('api', async (args: any) => { const f = (T as any)[args.k]; try { return String(await f()) } catch (e: any) { return 'THROW ' + (e?.code ?? '') + ' ' + String(e?.message).slice(0, 80) } })
  orca.commands.register('keys', () => Object.keys(T))
  orca.commands.register('misc', async () => ({ ts: add(K.A, 1), host: await orca.host.call('workspace.list', { a: 1 }), date: new Date(0), map: new Map([[1, 'a']]) }))
}
`)
const handle = await startPluginWorker({ pluginId: 'review.probe', rootDir: root, mainEntry: 'main.ts', entryPath: '/none', grantedCapabilities: ['workspace:read'], executeHostCall: async (m: string, p: unknown) => ({ ok: true, value: { m, p } }), log: (l: string, line: string) => console.log('PLUGLOG', l, line.slice(0, 300)) } as any)
console.log('PLUGIN commands', handle.commands.join())
for (const k of (await handle.invokeCommand('keys')) as string[]) console.log(`PLUGIN ${k} = ${String(await handle.invokeCommand('api', { k })).replace(/\n/g, '\\n')}`)
console.log('PLUGIN misc', Bun.inspect(await handle.invokeCommand('misc')).replace(/\s+/g, ' '))
await handle.dispose(); rmSync(root, { recursive: true, force: true }); console.log('PLUGIN end'); process.exit(0)
