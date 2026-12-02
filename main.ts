// nonogram-solver-01 entry: exact nonogram solver.
//
// Strategy, per puzzle:
//   1. Line solving (exact DP per row/column) to a fixed point, then
//      depth-first search with full probing at every node (each unknown cell
//      tried both ways; a value that contradicts is ruled out). Work is
//      counted in line solves and capped by a fixed budget, never the clock.
//   2. If that does not finish within budget, a second search guided by
//      exact placement-count marginals (branch on the most extreme combined
//      row/column marginal, likeliest value first).
//   3. If neither finishes, the line-solved partial grid is written anyway:
//      always a format-valid answer ('#' filled, '.' anything else), so the
//      instance counts as answered even when it earns no points.
// A single work budget is shared across the whole set, so the run's wall
// time stays bounded even if the drawn set is harder than practice.
// Two runs on the same set write byte-identical answers: no clock, no
// randomness, fixed iteration order, work-counted budgets only.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FILLED, UNKNOWN, readPuzzle, search, searchMarginal, Solver } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Total work (line solves) for the whole set. At the measured ~25k-55k
// line solves a second, this bounds the run to well inside the 60 s wall
// even on a slower machine or a harder set.
let workLeft = 700000;

function gridText(puzzle, grid) {
  const out = [];
  for (let y = 0; y < puzzle.height; y++) {
    let row = '';
    for (let x = 0; x < puzzle.width; x++) row += grid[y * puzzle.width + x] === FILLED ? '#' : '.';
    out.push(row);
  }
  return out.join('\n') + '\n';
}

for (const id of readdirSync(I).sort()) {
  const puzzle = readPuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const area = puzzle.width * puzzle.height;
  const big = area > 2500;

  // Partial grid from line solving alone, for the fallback answer.
  const partial = new Int8Array(area);
  const base = new Solver(puzzle);
  base.budget = 100000;
  base.propagate(partial);

  let solution = null;
  let work = 0;
  const budgetFor = (n) => Math.min(n, Math.max(0, workLeft));
  // Phase 1: DFS with probing. Small/medium puzzles get a generous budget;
  // large ones a small one (they do not finish by probing in any case).
  const r1 = search(puzzle, { budget: budgetFor(big ? 40000 : 250000), probe: true });
  work += r1.work;
  workLeft -= r1.work;
  if (r1.solution) {
    solution = r1.solution;
  } else if (big) {
    // Phase 2: marginal-guided DFS, a bounded second attempt.
    const r2 = searchMarginal(puzzle, { budget: budgetFor(30000) });
    work += r2.work;
    workLeft -= r2.work;
    if (r2.solution) solution = r2.solution;
  }
  const grid = solution ?? partial;
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(puzzle, grid));
  console.error(`${id} ${puzzle.width}x${puzzle.height} ${solution ? 'solved' : 'partial'} work=${work} workLeft=${workLeft}`);
}
