/* oxlint-disable */
// build a probe with the PR's exact remove list for one target
import { fileURLToPath } from 'node:url'
const lists = await import(
  fileURLToPath(new URL('../desktop-build/bun-aot-compile.mjs', import.meta.url))
)
const [entry, target, outfile, mode] = process.argv.slice(2)
const remove =
  mode === 'base'
    ? []
    : {
        daemon: () => lists.bunAotDaemonTrimRemove(process.platform),
        cli: () => lists.BUN_AOT_CLI_TRIM_REMOVE,
        runtime: () => lists.bunAotRuntimeTrimRemove(process.platform)
      }[target]()
const strict = target !== 'runtime'
const r = await Bun.build({
  entrypoints: [entry],
  minify: true,
  conditions: ['orca-source'],
  tsconfig: 'config/tsconfig.bun-aot.json',
  define: { __ORCA_BUN_AOT__: 'true' },
  external: ['electron', 'node-pty', '@parcel/watcher', 'fsevents', 'cpu-features'],
  compile: {
    outfile,
    aot: true,
    functionSource: false,
    autoloadDotenv: false,
    autoloadBunfig: false,
    ...(target === 'runtime' ? { aotAllowCodeFromDisk: true } : {}),
    ...(strict && mode !== 'base' ? { disallowCodeGenerationFromStrings: 'strict' } : {}),
    trim: mode === 'base' ? true : { remove }
  }
})
for (const l of r.logs) {if (l.level === 'error') console.error(l)}
if (!r.success) {process.exit(1)}
