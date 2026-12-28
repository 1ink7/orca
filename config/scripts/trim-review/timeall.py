"""Time every binary in a directory, plain and re-signed, from 3 full copies each."""
import os, shutil, statistics as st, subprocess, sys, time
SRC, OUT, KIND = sys.argv[1:4]
names = sorted(os.listdir(SRC)); fs = {}
for n in names:
    for signed in (0, 1):
        for i in range(3):
            f = f'{OUT}/{n}.{signed}.{i}'
            with open(f'{SRC}/{n}', 'rb') as a, open(f, 'wb') as b: shutil.copyfileobj(a, b, 1 << 20)
            os.chmod(f, 0o755)
            if signed: subprocess.run(['codesign', '-f', '-s', '-', f], check=True, capture_output=True)
            fs[f] = []
order = list(fs)
for r in range(26):
    k = r * 53 % len(order)
    for f in order[k:] + order[:k]:
        t = time.perf_counter(); p = subprocess.Popen([f, '--identity' if KIND == 'daemon' else '--version'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL)
        _, s, u = os.wait4(p.pid, 0); p.returncode = s
        if r: fs[f].append(((time.perf_counter() - t) * 1e3, u.ru_utime * 1e3, u.ru_stime * 1e3, u.ru_minflt, u.ru_majflt))
for signed in (0, 1):
    for n in names:
        rows = [fs[f'{OUT}/{n}.{signed}.{i}'] for i in range(3)]
        print('BISECT', 'signed' if signed else 'plain ', n.ljust(22), 'size', os.path.getsize(f'{SRC}/{n}'), 'copies', [round(st.median(x[0] for x in r), 1) for r in rows], 'user/sys/reclaims/faults', [round(st.median(x[k] for r in rows for x in r), 1) for k in range(1, 5)], flush=True)
