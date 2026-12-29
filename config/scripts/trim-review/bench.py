"""Compare built programs under RULES.md. usage: bench.py <root with base/pr/fix/ctl> <out.json>"""
import ctypes, json, os, random, statistics as st, subprocess, sys, tempfile, time
ROOT, OUT = sys.argv[1:3]
WIN = os.name == 'nt'
X = '.exe' if WIN else ''
V = ['base', 'ctl', 'pr', 'fix']
N, WARM = 101, 3
DAEMON = ['--orca-internal-child', 'daemon-entry']
CMDS = [
    ('daemon', 'orca-daemon-runtime', 'load-check', DAEMON, {'ORCA_DAEMON_ENTRY_LOAD_CHECK': '1'}),
    ('cli', 'orca', 'version', ['--version'], {}),
    ('cli', 'orca', 'help', ['--help'], {}),
    ('runtime', 'orca-runtime', 'version', ['--version'], {}),
    ('orcad', 'orcad', 'version', ['--version'], {}),
    ('orcad', 'orcad', 'load-check', ['--orcad-smoke-load-check'], {}),
]
if WIN:
    from ctypes import wintypes as w
    class PMC(ctypes.Structure):
        _fields_ = [('cb', w.DWORD), ('pf', w.DWORD)] + [(f'f{i}', ctypes.c_size_t) for i in range(8)]
    k32 = ctypes.WinDLL('kernel32', use_last_error=True)
    k32.K32GetProcessMemoryInfo.argtypes = [w.HANDLE, ctypes.POINTER(PMC), w.DWORD]
    k32.GetProcessTimes.argtypes = [w.HANDLE] + [ctypes.POINTER(w.FILETIME)] * 4

def once(path, args, env, cwd):
    e = {**os.environ, **env}
    t = time.perf_counter()
    p = subprocess.Popen([path, *args], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=e, cwd=cwd)
    if not WIN:
        _, status, ru = os.wait4(p.pid, 0)
        wall = time.perf_counter() - t
        p.returncode = os.waitstatus_to_exitcode(status)
        rss = ru.ru_maxrss * (1 if sys.platform == 'darwin' else 1024)
        return wall * 1e3, (ru.ru_utime + ru.ru_stime) * 1e3, rss, p.returncode
    p.wait()
    wall = time.perf_counter() - t
    m = PMC(); m.cb = ctypes.sizeof(m)
    h = int(p._handle)
    assert k32.K32GetProcessMemoryInfo(h, ctypes.byref(m), m.cb)
    ft = [w.FILETIME() for _ in range(4)]
    assert k32.GetProcessTimes(h, *[ctypes.byref(f) for f in ft])
    cpu = sum((f.dwHighDateTime << 32) + f.dwLowDateTime for f in ft[2:]) / 1e4
    return wall * 1e3, cpu, m.f0, p.returncode

def path(v, d, b): return os.path.join(ROOT, v, d, b + X)
res, fails = [], 0
for d, b in dict.fromkeys((c[0], c[1]) for c in CMDS):
    sz = {v: os.path.getsize(path(v, d, b)) if os.path.exists(path(v, d, b)) else None for v in V}
    ok = {v: sz[v] is not None and sz['base'] is not None and sz[v] <= sz['base'] for v in ('pr', 'fix')}
    print(f'SIZE {d:8}', sz, ok, flush=True); res.append({'size': d, **sz})
for d, b, name, args, env in CMDS:
    if not all(os.path.exists(path(v, d, b)) for v in V): print('MISSING', d, name); continue
    cwd = tempfile.mkdtemp()
    rows = {v: [] for v in V}
    for i in range(N + WARM):
        order = list(V); random.Random(f'{b}{name}{i}').shuffle(order)
        for v in order:
            r = once(path(v, d, b), args, env, cwd)
            if i >= WARM: rows[v].append(r)
    codes = {v: sorted({r[3] for r in rows[v]}) for v in V}
    for k, metric in enumerate(('wall_ms', 'cpu_ms', 'mem')):
        med = {v: st.median(r[k] for r in rows[v]) for v in V}
        lim = med['base'] * 1.02 if k == 2 else max(med['base'] * 1.03, med['base'] + 1)
        noisy = med['ctl'] > lim
        out = {}
        for v in ('pr', 'fix'):
            lower = sum(a[k] < c[k] for a, c in zip(rows[v], rows['base']))
            verdict = 'FAIL-EXIT' if codes[v] != codes['base'] else 'INCONCLUSIVE' if noisy else 'FAIL' if med[v] > lim else 'GAIN' if med[v] < med['base'] and lower >= 67 else 'PASS'
            out[v] = f'{verdict} {lower}/101'
        scale = 1048576 if k == 2 else 1
        print(f'{d:8}{name:12}{metric:8}', {v: round(m / scale, 2) for v, m in med.items()}, out, 'exit', codes['base'], flush=True)
        res.append({'cmd': f'{d} {name}', 'metric': metric, 'med': med, 'verdict': out, 'codes': codes, 'rows': {v: [r[k] for r in rows[v]] for v in V}})
json.dump(res, open(OUT, 'w'))
