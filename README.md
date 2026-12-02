# nonogram-solver-01 entry

An exact nonogram solver in plain Node (no dependencies, no network).

## Files

- `main.ts` — entry point: reads `/input/<id>/puzzle.txt`, writes
  `/output/<id>/solution.txt` (`#` filled, `.` empty, one line per row).
- `solver.mjs` — the solver: exact DP line solving with reusable buffers,
  constraint propagation, probing, and two depth-first searches (probing
  search; marginal-guided search using exact per-line placement counts).
- `LICENSE` — MIT.
- `.makefun/owner.json` — claim file naming the entry's payout wallet.

## Method

Each row and column is solved exactly by forward/backward dynamic
programming over its block placements: a cell is forced when every
placement consistent with the known cells agrees on it, and a line with no
placement is a contradiction. Rows and columns propagate to a fixed point.
When that stalls, the solver searches: it branches on one unknown cell and
re-propagates, trying both values. Two orderings are used — full probing at
every node (each unknown cell tried both ways first), and branching on the
cell whose combined row/column placement-count marginal is most extreme,
likeliest value first. The marginals only order the search; both values of
every branched cell are tried, so the search stays exact.

Work is budgeted in line solves, never the clock, and there is no
randomness, so two runs on the same set write byte-identical answers.

## Local check

```
mkdir -p out && MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

On the practice set this solves the six smaller puzzles (15–50 a side) and
writes format-valid partial grids for the four 60–70 puzzles. The 60–70
tier is hard for this search: line solving settles almost nothing there
(2 of ~4,000 cells) and single-cell probing settles ~1 cell, so the tree
is wide; the bounded marginal search is a second attempt within the wall
budget. Total wall on the practice set is ~10 s on this machine, against
the 60 s budget.
