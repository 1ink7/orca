"""Turns main's macOS trim flags back on in the current checkout."""
def ed(p, a, b):
    s = open(p).read(); assert s.count(a) == 1, (p, a); open(p, 'w').write(s.replace(a, b))
R = 'config/scripts/'
ed(R + 'desktop-build/build-desktop-bun-aot-runtime.mjs', " || process.platform === 'darwin'", '')
ed(R + 'desktop-build/build-daemon-jit-runtime.mjs', '        functionSource: false,\n', '        functionSource: false,\n        ...(isMac ? { trim: true } : {}),\n')
ed(R + 'cli-distribution/build-cli-bun-aot.mjs', "!isMac && helpText.includes('--trim')", "helpText.includes('--trim')")
ed(R + 'cli-distribution/build-cli-bun-aot.mjs', '{ trim: { remove: BUN_AOT_CLI_TRIM_REMOVE } }', '{ trim: isMac ? true : { remove: BUN_AOT_CLI_TRIM_REMOVE } }')
