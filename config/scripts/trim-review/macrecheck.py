"""Many-copy start-time check for macOS, see RULES.md. usage: intel.py <dir> name=binary ..."""
import os, random, re, shutil, statistics as st, subprocess, sys, time
OUT, *SPECS = sys.argv[1:]
C, N, WARM = 5, 40, 3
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
    for signed in ('+signed',):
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
    random.Random(i).shuffle(order)
    for f in order:
        r = run(f)
        if i >= WARM: rows[f].append(r)
med = {n: [st.median(x[0] for x in rows[f]) for f in fs] for n, fs in groups.items()}
over = lambda m, b: m > max(b * 1.03, b + 1)
mid = {n: st.median(v) for n, v in med.items()}
for n, fs in groups.items():
    kind = n.split(':')[0]; b, c = mid[f'{kind}:base+signed'], mid[f'{kind}:ctl+signed']
    m = mid[n]; gap = m - b
    v = 'NOT SLOWER' if gap <= 0 else "CAN'T TELL" if abs(c - b) >= gap else 'SLOWER' if over(m, b) and over(m, c) else 'NOT SLOWER'
    foot = round(st.median(x[4] for f in fs for x in rows[f]), 2)
    print(f'RECHECK {n:22} wall {mid[n]:7.2f} copies {[round(x, 1) for x in med[n]]} footprintMB {foot} exit {sorted({x[6] for f in fs for x in rows[f]})} {v}', flush=True)
