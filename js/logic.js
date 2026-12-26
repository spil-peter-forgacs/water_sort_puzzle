/*
 * Game rules, level generator and solver. No DOM access, so it also runs in Node.
 *
 * A board is an array of tubes; a tube is an array of colour indexes, bottom first.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Logic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CAPACITY = 4;
  const MAX_COLORS = 12;

  const clone = (board) => board.map((tube) => tube.slice());
  const top = (tube) => tube[tube.length - 1];

  /** How many units of the same colour sit on top of the tube. */
  function topRun(tube) {
    let n = 0;
    while (n < tube.length && tube[tube.length - 1 - n] === top(tube)) n++;
    return n;
  }

  const isUniform = (tube) => tube.length > 0 && topRun(tube) === tube.length;
  const isComplete = (tube) => tube.length === CAPACITY && isUniform(tube);
  const isSolved = (board) => board.every((t) => t.length === 0 || isComplete(t));

  /** Units that would move from one tube to another; 0 means the pour is illegal. */
  function pourAmount(board, from, to) {
    if (from === to) return 0;
    const src = board[from];
    const dst = board[to];
    if (!src || !dst || !src.length || dst.length >= CAPACITY || isComplete(src)) return 0;
    if (dst.length && top(dst) !== top(src)) return 0;
    return Math.min(topRun(src), CAPACITY - dst.length);
  }

  /** Returns a new board; the original is left untouched. */
  function pour(board, from, to) {
    const n = pourAmount(board, from, to);
    const next = clone(board);
    for (let i = 0; i < n; i++) next[to].push(next[from].pop());
    return next;
  }

  /** Legal moves, minus the ones that achieve nothing. */
  function usefulMoves(board) {
    const moves = [];
    for (let from = 0; from < board.length; from++) {
      const src = board[from];
      if (!src.length || isComplete(src)) continue;
      const uniform = isUniform(src);
      let triedEmpty = false;
      for (let to = 0; to < board.length; to++) {
        if (!board[to].length) {
          // Empty tubes are interchangeable, and moving a one-colour tube into one is a no-op.
          if (uniform || triedEmpty || to === from) continue;
          triedEmpty = true;
        }
        if (pourAmount(board, from, to)) moves.push([from, to]);
      }
    }
    return moves;
  }

  /* ---------- Solver: weighted A* ---------- */

  function blockCount(board) {
    let n = 0;
    for (const tube of board) {
      for (let i = 0; i < tube.length; i++) if (i === 0 || tube[i] !== tube[i - 1]) n++;
    }
    return n;
  }

  // Tube order does not matter, so sorting merges equivalent boards.
  const keyOf = (board) =>
    board.map((t) => t.map((c) => String.fromCharCode(65 + c)).join('')).sort().join('|');

  class Heap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(node) {
      const a = this.a;
      let i = a.push(node) - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].f <= node.f) break;
        a[i] = a[p];
        i = p;
      }
      a[i] = node;
    }
    pop() {
      const a = this.a;
      const best = a[0];
      const last = a.pop();
      if (a.length) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= a.length) break;
          if (c + 1 < a.length && a[c + 1].f < a[c].f) c++;
          if (a[c].f >= last.f) break;
          a[i] = a[c];
          i = c;
        }
        a[i] = last;
      }
      return best;
    }
  }

  /**
   * status: 'solved' (moves holds the route), 'unsolvable' (search space exhausted)
   * or 'unknown' (node limit reached).
   */
  function solve(start, maxNodes = 40000) {
    if (isSolved(start)) return { status: 'solved', moves: [] };
    const colors = new Set(start.flat()).size;
    // One pour removes at most one block, so this never overestimates.
    const h = (b) => blockCount(b) - colors;
    const seen = new Set([keyOf(start)]);
    const open = new Heap();
    open.push({ board: start, g: 0, f: 0, parent: null, move: null });
    let nodes = 0;
    while (open.size) {
      if (++nodes > maxNodes) return { status: 'unknown', moves: [] };
      const node = open.pop();
      for (const move of usefulMoves(node.board)) {
        const board = pour(node.board, move[0], move[1]);
        const key = keyOf(board);
        if (seen.has(key)) continue;
        seen.add(key);
        const g = node.g + 1;
        const child = { board, g, f: g + 2.5 * h(board), parent: node, move };
        if (isSolved(board)) {
          const moves = [];
          for (let n = child; n.move; n = n.parent) moves.push(n.move);
          return { status: 'solved', moves: moves.reverse() };
        }
        open.push(child);
      }
    }
    return { status: 'unsolvable', moves: [] };
  }

  /**
   * Finds the fewest pours that solve a board (plain A*, so the answer is exact).
   * Call run(ms) until it returns true; the work is sliced so the game stays smooth.
   * `moves` is then the minimum and `route` the pours that reach it, or both are
   * null if there is no solution or the node limit was hit first.
   */
  function fewestMoves(start, maxNodes = 60000) {
    const cost = new Map([[keyOf(start), 0]]);
    // Buckets instead of a heap: every estimate is a small whole number.
    const buckets = [];
    const add = (board, g, key, parent, move) => {
      // One pour merges at most two blocks. On top of that, every colour that is not at
      // the bottom of a tube yet needs a pour into an empty one, which merges nothing.
      const bases = new Set();
      for (const tube of board) if (tube.length) bases.add(tube[0]);
      const f = g + blockCount(board) - bases.size;
      (buckets[f] = buckets[f] || []).push({ board, g, key, parent, move });
    };
    add(start, 0, keyOf(start), null, null);
    let f = 0;
    let nodes = 0;
    const search = { done: false, moves: null, route: null, run };

    function run(ms = Infinity) {
      const end = Date.now() + ms;
      while (!search.done) {
        while (f < buckets.length && !(buckets[f] && buckets[f].length)) f++;
        if (f >= buckets.length || nodes >= maxNodes) { search.done = true; break; }
        const node = buckets[f].pop();
        const { board, g, key } = node;
        if (g > cost.get(key)) continue; // reached more cheaply since
        if (isSolved(board)) {
          search.moves = g;
          search.route = [];
          for (let n = node; n.move; n = n.parent) search.route.unshift(n.move);
          search.done = true;
          break;
        }
        for (const [from, to] of usefulMoves(board)) {
          const next = pour(board, from, to);
          const nextKey = keyOf(next);
          const known = cost.get(nextKey);
          if (known !== undefined && known <= g + 1) continue;
          cost.set(nextKey, g + 1);
          add(next, g + 1, nextKey, node, [from, to]);
        }
        if ((++nodes & 63) === 0 && Date.now() >= end) break;
      }
      if (search.done) { buckets.length = 0; cost.clear(); }
      search.nodes = nodes;
      return search.done;
    }
    return search;
  }

  /* ---------- Levels ---------- */

  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // [first level, number of colours]
  const CURVE = [[1, 2], [2, 3], [4, 4], [7, 5], [11, 6], [17, 7], [26, 8], [39, 9], [56, 10], [81, 11], [121, 12]];

  function colorsForLevel(level) {
    let colors = 2;
    for (const [from, n] of CURVE) if (level >= from) colors = n;
    if (level % 5 === 0) colors++; // every fifth level is a step up
    return Math.min(colors, MAX_COLORS);
  }

  /** Same level number, same board, on every device. Always solvable. */
  function createLevel(level) {
    if (level === 1) return [[0, 1, 0, 1], [1, 0, 1, 0], []];
    const colors = colorsForLevel(level);
    for (let attempt = 0; ; attempt++) {
      const random = rng(level * 7919 + attempt * 104729);
      const palette = shuffle([...Array(MAX_COLORS).keys()], random).slice(0, colors);
      const units = shuffle(palette.flatMap((c) => Array(CAPACITY).fill(c)), random);
      const board = palette.map((_, i) => units.slice(i * CAPACITY, (i + 1) * CAPACITY));
      board.push([], []);
      if (board.some(isComplete)) continue;
      if (solve(board, 8000).status === 'solved') return board;
    }
  }

  return {
    CAPACITY, MAX_COLORS, clone, top, topRun, isComplete, isSolved, pourAmount, pour,
    usefulMoves, solve, fewestMoves, createLevel, colorsForLevel,
  };
});
