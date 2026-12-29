"""Balanced start-time check for macOS, see round 5 in RULES.md. usage: macblocks.py <dir> <blocks> <runs> name=binary ... (first two are main). Blocks are written, run and deleted in batches."""
import os, random, shutil, statistics as st, subprocess, sys, time
OUT, B, N, *SPECS = sys.argv[1:]
B, N, WARM = int(B), int(N), 3
names = [s.split('=', 1)[0] for s in SPECS]; src = dict(s.split('=', 1) for s in SPECS)
prog = os.path.basename(src[names[0]])
perm = names[:]; random.Random(prog).shuffle(perm)
BATCH = 6 if prog == 'orcad' else 12
rows, codes, half1, half2 = {}, set(), [], []
for lo in range(0, B, BATCH):
    files, pos = {}, {}
    for b in range(lo, min(lo + BATCH, B)):
        k = b % len(perm)
        order = perm[k:] + perm[:k]
        if b // len(perm) % 2: order.reverse()
        for n in order:  # written block by block, each variant at a different place in each block
            d = os.path.join(OUT, f'{b}-{n}'); f = os.path.join(d, prog)
            if prog == 'orcad': shutil.copytree(os.path.dirname(src[n]), d, ignore=shutil.ignore_patterns('orcad')); 
            else: os.makedirs(d)
            with open(src[n], 'rb') as i, open(f, 'wb') as o: shutil.copyfileobj(i, o, 1 << 20)
            os.chmod(f, 0o755); subprocess.run(['codesign', '-f', '-s', '-', f], check=True, capture_output=True)
            pos[b, n] = len(files); files[b, n] = f
    subprocess.run(['sync']); time.sleep(20)
    arg = '--identity' if 'daemon' in prog else '--version'
    rows.update({k: [] for k in files})
    for i in range(N + WARM):
        keys = list(files); random.Random(lo * 1000 + i).shuffle(keys)
        for k in keys:
            t = time.perf_counter(); r = subprocess.run([files[k], arg], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); w = (time.perf_counter() - t) * 1e3
            codes.add(r.returncode)
            if i >= WARM: rows[k].append(w)
    for k in files: (half1 if pos[k] < len(files) // 2 else half2).append(st.median(rows[k]))
    shutil.rmtree(OUT); os.makedirs(OUT)
m = {k: st.median(v) for k, v in rows.items()}
base = st.median(m[b, names[0]] for b in range(B)); lim = max(base * .03, 1)
diff = {n: st.median(m[b, n] - m[b, names[0]] for b in range(B)) for n in names}; c = diff[names[1]]
for n in names:
    d = diff[n]
    v = '-' if n == names[0] else 'NOT SLOWER' if d <= 0 else "CAN'T TELL" if abs(c) >= d else 'SLOWER' if d > lim and d - c > lim else 'WITHIN LIMIT'
    print(f'BLOCKS {prog:20} {n:5} median {st.median(m[b, n] for b in range(B)):6.2f} diff {d:+6.2f} limit {lim:.2f} {v:12} per block {[round(m[b, n] - m[b, names[0]], 1) for b in range(B)]}', flush=True)
early, late = st.median(half1), st.median(half2)
print(f'BLOCKS {prog} exit {sorted(codes)} first-written half {early:.2f} last-written half {late:.2f}', flush=True)
equal = abs(c) <= lim; print(f'BLOCKS {prog} main against main {c:+.2f} limit {lim:.2f} {"EQUAL" if equal else "NOT EQUAL, row does not count"}', flush=True)
if {'pr', 'fix'} <= set(names):
    p = st.median(m[b, 'fix'] - m[b, 'pr'] for b in range(B)); same = open(src['pr'], 'rb').read() == open(src['fix'], 'rb').read()
    print(f'BLOCKS {prog} pair fix-pr {p:+.2f} limit {lim:.2f} byte-identical {same} {"EQUAL" if abs(p) <= lim else "NOT EQUAL"}', flush=True)
