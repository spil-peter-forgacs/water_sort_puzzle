'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/logic.js');

test('pours the whole run of the top colour', () => {
  assert.deepEqual(L.pour([[0, 1, 1], [1]], 0, 1), [[0], [1, 1, 1]]);
});

test('pours only what fits', () => {
  assert.deepEqual(L.pour([[0, 1, 1], [2, 2, 1]], 0, 1), [[0, 1], [2, 2, 1, 1]]);
});

test('rejects illegal pours', () => {
  assert.equal(L.pourAmount([[0], [1]], 0, 1), 0, 'different colour');
  assert.equal(L.pourAmount([[0], [1, 1, 1, 0]], 0, 1), 0, 'full target');
  assert.equal(L.pourAmount([[], [1]], 0, 1), 0, 'empty source');
  assert.equal(L.pourAmount([[0], []], 0, 0), 0, 'same tube');
  assert.equal(L.pourAmount([[0, 0, 0, 0], []], 0, 1), 0, 'finished tube');
});

test('recognises solved and unsolved boards', () => {
  assert.equal(L.isSolved([[0, 0, 0, 0], []]), true);
  assert.equal(L.isSolved([[0, 0], [0, 0]]), false);
});

test('reports a dead end as unsolvable', () => {
  assert.equal(L.solve([[0, 1, 0, 1], [1, 0, 1, 0]]).status, 'unsolvable');
});

test('levels are deterministic', () => {
  assert.deepEqual(L.createLevel(42), L.createLevel(42));
});

test('levels 1-300 are well formed and the solver route really solves them', () => {
  for (let level = 1; level <= 300; level++) {
    let board = L.createLevel(level);
    const count = {};
    board.flat().forEach((c) => { count[c] = (count[c] || 0) + 1; });
    assert.equal(Object.keys(count).length, L.colorsForLevel(level));
    assert.ok(Object.values(count).every((n) => n === L.CAPACITY));
    assert.ok(!board.some(L.isComplete));
    const { status, moves } = L.solve(board);
    assert.equal(status, 'solved', `level ${level}`);
    for (const [from, to] of moves) {
      assert.ok(L.pourAmount(board, from, to) > 0);
      board = L.pour(board, from, to);
    }
    assert.ok(L.isSolved(board), `level ${level}`);
  }
});

test('fewestMoves matches a brute-force search on small levels', () => {
  for (let level = 1; level <= 6; level++) {
    const start = L.createLevel(level);
    const key = (b) => b.map((t) => t.join()).sort().join('|');
    let layer = [start];
    const seen = new Set([key(start)]);
    let depth = 0;
    while (!layer.some(L.isSolved)) {
      const next = [];
      for (const board of layer) {
        for (let a = 0; a < board.length; a++) {
          for (let b = 0; b < board.length; b++) {
            if (!L.pourAmount(board, a, b)) continue;
            const after = L.pour(board, a, b);
            if (!seen.has(key(after))) { seen.add(key(after)); next.push(after); }
          }
        }
      }
      layer = next;
      depth++;
    }
    const search = L.fewestMoves(start);
    while (!search.run(1));
    assert.equal(search.moves, depth, `level ${level}`);
  }
});

test('the fewestMoves route solves the level in exactly that many pours', () => {
  for (let level = 1; level <= 60; level++) {
    let board = L.createLevel(level);
    const search = L.fewestMoves(board);
    search.run();
    assert.equal(search.route.length, search.moves);
    for (const [from, to] of search.route) {
      assert.ok(L.pourAmount(board, from, to) > 0);
      board = L.pour(board, from, to);
    }
    assert.ok(L.isSolved(board), `level ${level}`);
  }
});
