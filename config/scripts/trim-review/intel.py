"""Many-copy start-time check for macOS, see RULES.md. usage: intel.py <dir> name=binary ..."""
import os, re, shutil, statistics as st, subprocess, sys, time
OUT, *SPECS = sys.argv[1:]
C, N, WARM = 5, 25, 2
def run(f):
    t = time.perf_counter()
    r = subprocess.run(['/usr/bin/time', '-l', f, '--version' if 'daemon' not in f else '--identity'], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    wall = (time.perf_counter() - t) * 1e3
    g = lambda k: int(re.search(r'(\d+)\s+' + k, r.stderr)[1]) if re.search(r'(\d+)\s+' + k, r.stderr) else 0
    u = re.search(r'([\d.]+) user\s+([\d.]+) sys', r.stderr)
    return wall, g('instructions retired') / 1e6, g('page reclaims'), g('page faults'), g('peak memory footprint') / 1048576, (float(u[1]) + float(u[2])) * 1e3, r.returncode
groups = {}
for s in SPECS:
    name, src = s.split('=', 1)
    for signed in ('', '+signed'):
        fs = []
        for i in range(C):
            f = os.path.join(OUT, f'{name}{signed}-{i}'); 
            with open(src, 'rb') as a, open(f, 'wb') as b: shutil.copyfileobj(a, b, 1 << 20)
            os.chmod(f, 0o755)
            if name.startswith('orcad'):
                d = f + '.d'
                shutil.copytree(os.path.dirname(src), d)
                os.replace(f, os.path.join(d, 'orcad'))
                f = os.path.join(d, 'orcad')
            if signed: subprocess.run(['codesign', '-f', '-s', '-', f], check=True, capture_output=True)
            fs.append(f)
        groups[name + signed] = fs
order = [f for i in range(C) for g in groups.values() for f in [g[i]]]
rows = {f: [] for f in order}
for i in range(N + WARM):
    k = (i * 7) % len(order)
    for f in order[k:] + order[:k]:
        r = run(f)
        if i >= WARM: rows[f].append(r)
med = {n: [st.median(x[0] for x in rows[f]) for f in fs] for n, fs in groups.items()}
for n, fs in groups.items():
    kind, rest = n.split(':', 1); sfx = '+signed' if rest.endswith('+signed') else ''
    b = med[f'{kind}:base{sfx}']; m = st.median(med[n]); lim = max(st.median(b) * 1.03, st.median(b) + 1)
    v = 'NOT SLOWER' if m <= lim else 'SLOWER' if sum(x > max(b) for x in med[n]) >= 4 else 'UNSETTLED'
    more = [round(st.median(x[k] for f in fs for x in rows[f]), 2) for k in range(1, 6)]
    print(f'COPIES {n:28} wall {m:7.2f} copies {[round(x, 1) for x in med[n]]} Minstr/reclaims/faults/footprintMB/cpu {more} exit {sorted({x[6] for f in fs for x in rows[f]})} {v}', flush=True)
