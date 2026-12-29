"""Turns automatic trim off on macOS in the current checkout."""
def ed(p, a, b):
    s = open(p).read(); assert s.count(a) == 1, (p, a); open(p, 'w').write(s.replace(a, b))
R = 'config/scripts/'
ed(R + 'desktop-build/build-desktop-bun-aot-runtime.mjs', "const disableTrim = argv.includes('--no-trim')", 'const disableTrim = true')
ed(R + 'desktop-build/build-daemon-jit-runtime.mjs', '? { trim: true }', '? {}')
ed(R + 'cli-distribution/build-cli-bun-aot.mjs', "helpText.includes('--trim')", 'false')
