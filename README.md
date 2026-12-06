# Rubik's Cube Solver

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Arkanjak/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Arkanjak/rubiks-cube-solver-01-run-20261206/reward.svg)](https://make.fun)

A 3x3x3 Rubik's Cube solver for the make.fun bounty
`rubiks-cube-solver-01-run-20261206`. One Node program (`main.ts`) answers every
instance in a set: it reads each `cube.txt` facelet string (Kociemba order,
faces U, R, F, D, L, B) and writes a half-turn-metric move string to
`solution.txt` that solves the cube, as short as it can find within the set's
time budget. The search is a two-phase solver with precomputed pruning tables
and deterministic node budgets, so two runs write the same bytes.

Run locally on the kit's practice set:

```
mkdir -p out
node main.ts practice/input out
```
