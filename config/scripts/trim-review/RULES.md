# Counted comparison: pass rule (committed before the first run)

Variants, built on the same runner from one checkout and one lockfile:

- `base` origin/main 2017aa53d8e, `pr` 8c3c95e0c25 (both PRs merged with main), `fix` this branch
- `ctl` is a byte copy of `base`, so it shows the runner's own noise

31 rounds, every variant once per round, order rotated each round, 3 warm-up rounds dropped.
Metrics: wall time, CPU time (user+system), peak resident memory. Medians are compared.

For `pr` and `fix`, each against `base`, per OS, program and command:

- Size: file bytes must not exceed base. No tolerance.
- Wall and CPU: median must not exceed base by more than the larger of 3% and 1 ms.
- Memory: median must not exceed base by more than 2%.
- If `ctl` breaks a limit for a metric, that metric is INCONCLUSIVE there, not a pass.
- A gain is claimed only if the median is lower and the value is lower in at least 21 of 31 rounds.
- A command that exits with another code than base is a FAIL.

No reruns to turn a FAIL into a pass. A rerun is allowed only for a broken job, and is reported.

# Round 2 (committed before its first run)

Round 1 stands as reported, including its FAILs. It had two flaws: `ctl` was written by `cp` while the
others were written by the bundler, which on Linux changed start time and memory by itself; and on macOS
orcad lacked its staged SQLite library, so it exited 1 and its times mean nothing.

Round 2 therefore runs every variant from a fresh `cp`, stages orcad fully on macOS, and uses 101 rounds.
A gain needs at least 67 of 101 rounds lower. All limits above are unchanged. `fix` now also has the
re-recorded `orca-runtime-aot.order` and `orcad-aot.order`.
