/*
 * Canvas renderer. Tubes are modelled in units of their own width: origin at the
 * bottom centre, y pointing down, so the mouth is at y = -HEIGHT.
 *
 * Liquid keeps its volume and stays level however the tube is tilted: for a given
 * angle we search for the surface line with the right area beneath it. The same
 * search gives the angle at which the liquid just reaches the lip while pouring.
 */
(function (root) {
  'use strict';

  const PALETTE = [
    { name: 'red', hex: '#e23b3f' },
    { name: 'orange', hex: '#ff8a1f' },
    { name: 'yellow', hex: '#ffd034' },
    { name: 'lime', hex: '#a3d93b' },
    { name: 'green', hex: '#1c8f52' },
    { name: 'aqua', hex: '#2fd0bd' },
    { name: 'sky', hex: '#6cc7ff' },
    { name: 'blue', hex: '#2b5ce0' },
    { name: 'purple', hex: '#8a3fd6' },
    { name: 'pink', hex: '#ff86bf' },
    { name: 'brown', hex: '#85502f' },
    { name: 'grey', hex: '#93a1ad' },
  ];

  // One mark per colour, drawn in a 2 x 2 box centred on 0,0.
  const SYMBOLS = [
    'M-.8 0a.8 .8 0 1 0 1.6 0a.8 .8 0 1 0 -1.6 0z',
    'M-.7 -.7h1.4v1.4h-1.4z',
    'M0 -.85L.9 .7H-.9z',
    'M0 -.95L.75 0L0 .95L-.75 0z',
    'M-.28 -.85h.56v.57h.57v.56h-.57v.57h-.56v-.57h-.57v-.56h.57z',
    'M-.9 -.28h1.8v.56h-1.8z',
    'M0 -1L.27 -.35L.95 -.3L.43 .15L.6 .82L0 .46L-.6 .82L-.43 .15L-.95 -.3L-.27 -.35z',
    'M-.28 -.9h.56v1.8h-.56z',
    'M-.8 0a.8 .8 0 1 0 1.6 0a.8 .8 0 1 0 -1.6 0zM-.38 0a.38 .38 0 1 1 .76 0a.38 .38 0 1 1 -.76 0z',
    'M0 .85L-.8 0A.45 .45 0 0 1 0 -.5A.45 .45 0 0 1 .8 0z',
    'M0 .85L.9 -.7H-.9z',
    'M-.85 -.55L-.55 -.85L0 -.3L.55 -.85L.85 -.55L.3 0L.85 .55L.55 .85L0 .3L-.55 .85L-.85 .55L-.3 0z',
  ];

  const HEIGHT = 3.9;
  const RADIUS = 0.4;
  const HEADROOM = 0.5;
  const LIFT = 0.38;

  /* ---------- Geometry ---------- */

  const OUTLINE = (function () {
    const pts = [[-0.5, -HEIGHT], [0.5, -HEIGHT]];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI / 2;
      pts.push([0.5 - RADIUS + RADIUS * Math.cos(a), -RADIUS + RADIUS * Math.sin(a)]);
    }
    for (let i = 0; i <= steps; i++) {
      const a = Math.PI / 2 + (i / steps) * Math.PI / 2;
      pts.push([-0.5 + RADIUS + RADIUS * Math.cos(a), -RADIUS + RADIUS * Math.sin(a)]);
    }
    return pts;
  })();

  function rotated(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return OUTLINE.map(([x, y]) => [x * c - y * s, x * s + y * c]);
  }

  /** Area of the polygon part lying below the horizontal line at `level`. */
  function areaBelow(pts, level) {
    let area = 0;
    let first = null;
    let prev = null;
    const add = (x, y) => {
      if (prev) area += prev[0] * y - x * prev[1];
      else first = [x, y];
      prev = [x, y];
    };
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      if (y1 >= level) add(x1, y1);
      if ((y1 >= level) !== (y2 >= level)) add(x1 + ((level - y1) / (y2 - y1)) * (x2 - x1), level);
    }
    if (!first) return 0;
    area += prev[0] * first[1] - first[0] * prev[1];
    return Math.abs(area) / 2;
  }

  const UNIT = (areaBelow(OUTLINE, -HEIGHT) - HEADROOM) / 4;

  function surfaceFor(pts, volume) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (areaBelow(pts, mid) > volume) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /** Tilt at which `volume` reaches exactly to the lip. */
  function pourAngle(volume) {
    let lo = 0;
    let hi = Math.PI / 2;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      const lipY = 0.5 * Math.sin(mid) - HEIGHT * Math.cos(mid);
      if (areaBelow(rotated(mid), lipY) > volume) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

  function toLayers(tube) {
    const layers = [];
    for (const c of tube) {
      const last = layers[layers.length - 1];
      if (last && last.c === c) last.v++;
      else layers.push({ c, v: 1 });
    }
    return layers;
  }

  const total = (layers) => layers.reduce((sum, l) => sum + l.v, 0);

  /* ---------- Renderer ---------- */

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const reduced = root.matchMedia('(prefers-reduced-motion: reduce)');
    const symbolPaths = SYMBOLS.map((d) => new Path2D(d));
    let tubes = [];
    let anims = [];
    let drops = [];
    let shelves = [];
    let hint = null;
    let showSymbols = false;
    let size = 40;
    let theme = {};
    let frame = 0;
    let lastTime = 0;
    let clock = 0;
    let onIdle = null;

    function wake() {
      if (!frame) {
        lastTime = 0;
        frame = requestAnimationFrame(tick);
      }
    }

    function readTheme() {
      const css = getComputedStyle(document.documentElement);
      const v = (name) => css.getPropertyValue(name).trim();
      theme = { ink: v('--ink'), glass: v('--glass'), shine: v('--shine'), accent: v('--accent'), shelf: v('--shelf') };
      wake();
    }

    function newTube(content, i) {
      return {
        layers: toLayers(content), x: 0, y: 0, lift: 0, liftTo: 0,
        slosh: 0, sloshV: 0, wave: 0, shake: 0,
        cork: root.Logic.isComplete(content) ? 1 : 0, corkTo: root.Logic.isComplete(content) ? 1 : 0,
        fill: 1, delay: i * 0.03,
      };
    }

    /** Shows a board at once. With `intro` the tubes fill up from empty. */
    function setBoard(board, { intro = false, kick = false } = {}) {
      anims = [];
      drops = [];
      const old = tubes;
      tubes = board.map((content, i) => {
        const t = newTube(content, i);
        if (old[i]) { t.x = old[i].x; t.y = old[i].y; }
        if (intro && !reduced.matches) t.fill = 0;
        if (kick && old[i] && total(old[i].layers) !== content.length) t.wave = 0.05;
        return t;
      });
      wake();
    }

    /** Fits the tubes into `area` (CSS pixels) and returns the tap area of each one. */
    function layout(area) {
      const dpr = Math.min(root.devicePixelRatio || 1, 3);
      canvas.width = Math.round(root.innerWidth * dpr);
      canvas.height = Math.round(root.innerHeight * dpr);
      canvas.dpr = dpr;

      const n = tubes.length;
      const gapX = 0.46;
      const rowH = HEIGHT + 1.05;
      let best = { w: 0 };
      for (let rows = 1; rows <= 4; rows++) {
        const cols = Math.ceil(n / rows);
        const w = Math.min(area.width / (cols + (cols - 1) * gapX + 0.7), area.height / (rows * rowH), 76);
        if (w > best.w * 1.02) best = { w, rows, cols };
      }
      size = best.w;
      const boxes = [];
      shelves = [];
      const top = area.top + (area.height - best.rows * rowH * size) / 2;
      let index = 0;
      for (let r = 0; r < best.rows; r++) {
        const inRow = Math.min(best.cols, n - index);
        const width = (inRow + (inRow - 1) * gapX) * size;
        const left = area.left + (area.width - width) / 2;
        const base = top + (r + 1) * rowH * size - 0.2 * size;
        shelves.push({ x: left - 0.3 * size, y: base, width: width + 0.6 * size });
        for (let c = 0; c < inRow; c++, index++) {
          const x = left + (0.5 + c * (1 + gapX)) * size;
          tubes[index].x = x;
          tubes[index].y = base;
          boxes.push({
            left: x - (0.5 + gapX / 2) * size, top: base - (HEIGHT + 0.6) * size,
            width: (1 + gapX) * size, height: (HEIGHT + 0.75) * size,
          });
        }
      }
      wake();
      return boxes;
    }

    /* ---------- Pour animation ---------- */

    function startPour({ from, to, color, amount, result, onPour, onDone }) {
      const src = tubes[from];
      const dst = tubes[to];
      const speed = reduced.matches ? 0.4 : 1;
      src.fill = dst.fill = 1;
      src.liftTo = 0;
      const side = src.x === dst.x ? (dst.x > canvas.clientWidth / 2 ? 1 : -1) : (src.x < dst.x ? 1 : -1);
      const last = dst.layers[dst.layers.length - 1];
      if (!last || last.c !== color) dst.layers.push({ c: color, v: 0 });
      anims.push({
        from, to, color, amount, result, onPour, onDone, side, t: 0,
        move: 0.24 * speed, fall: 0.08 * speed, pour: (0.14 + 0.13 * amount) * speed, back: 0.24 * speed,
        startLift: src.lift, startVolume: total(src.layers),
        srcV: src.layers[src.layers.length - 1].v, dstV: dst.layers[dst.layers.length - 1].v,
        pose: null, stream: null, poured: false,
      });
      wake();
    }

    function stepPour(a, dt) {
      a.t += dt;
      const src = tubes[a.from];
      const dst = tubes[a.to];
      const tPour = a.t - a.move;
      const out = clamp01(tPour / a.pour);
      const inn = clamp01((tPour - a.fall) / a.pour);
      src.layers[src.layers.length - 1].v = a.srcV - a.amount * out;
      dst.layers[dst.layers.length - 1].v = a.dstV + a.amount * inn;

      if (tPour >= 0 && !a.poured) {
        a.poured = true;
        if (a.onPour) a.onPour(a.pour);
      }

      const volume = (a.startVolume - a.amount * out) * UNIT;
      const lipRest = [src.x + a.side * 0.5 * size, src.y - (HEIGHT + a.startLift * LIFT) * size];
      const lipPour = [dst.x - a.side * 0.04 * size, dst.y - (HEIGHT + 0.45) * size];
      let lip = lipPour;
      let tilt = pourAngle(volume);
      if (tPour < 0) {
        const k = ease(clamp01(a.t / a.move));
        lip = [lerp(lipRest[0], lipPour[0], k), lerp(lipRest[1], lipPour[1], k)];
        tilt *= k;
      } else if (tPour > a.pour) {
        const k = ease(clamp01((tPour - a.pour) / a.back));
        const home = [lipRest[0], src.y - HEIGHT * size];
        lip = [lerp(lipPour[0], home[0], k), lerp(lipPour[1], home[1], k)];
        tilt *= 1 - k;
      }
      const angle = tilt * a.side;
      // Tube origin, given where its lip has to be.
      const lx = a.side * 0.5 * size;
      const ly = -HEIGHT * size;
      a.pose = {
        x: lip[0] - (lx * Math.cos(angle) - ly * Math.sin(angle)),
        y: lip[1] - (lx * Math.sin(angle) + ly * Math.cos(angle)),
        angle,
      };

      a.stream = null;
      if (tPour > 0 && tPour < a.pour + a.fall) {
        const surface = dst.y + surfaceFor(OUTLINE, total(dst.layers) * UNIT) * size;
        const head = clamp01(tPour / a.fall);
        const tail = clamp01((tPour - a.pour) / a.fall);
        a.stream = {
          x: dst.x, top: lerp(lipPour[1], surface, tail), bottom: lerp(lipPour[1], surface, head) + 0.05 * size,
        };
        if (inn > 0 && !reduced.matches) dst.wave = 0.045;
      }
      if (a.t >= a.move + a.pour + Math.max(a.back, a.fall)) endPour(a);
    }

    function endPour(a) {
      anims = anims.filter((other) => other !== a);
      for (const i of [a.from, a.to]) {
        tubes[i].layers = toLayers(a.result[i]);
        tubes[i].lift = 0;
      }
      if (!reduced.matches) tubes[a.from].sloshV += a.side * 1.6;
      if (root.Logic.isComplete(a.result[a.to])) tubes[a.to].corkTo = 1;
      if (a.onDone) a.onDone();
    }

    /** Skips to the end of any pour that involves this tube (or all of them). */
    function finish(i) {
      for (const a of anims.slice()) if (i === undefined || a.from === i || a.to === i) endPour(a);
    }

    /* ---------- Drawing ---------- */

    function tubePath(open) {
      ctx.beginPath();
      ctx.moveTo(-0.5, -HEIGHT);
      ctx.lineTo(-0.5, -RADIUS);
      ctx.arcTo(-0.5, 0, 0, 0, RADIUS);
      ctx.arcTo(0.5, 0, 0.5, -RADIUS, RADIUS);
      ctx.lineTo(0.5, -HEIGHT);
      if (!open) ctx.closePath();
    }

    function drawTube(t, pose) {
      const angle = pose ? pose.angle : 0;
      const x = pose ? pose.x : t.x + Math.sin(t.shake * 28) * t.shake * 0.35 * size;
      const y = pose ? pose.y : t.y - ease(t.lift) * LIFT * size;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size, size);

      ctx.save();
      ctx.rotate(angle);
      tubePath(false);
      ctx.fillStyle = theme.glass;
      ctx.fill();
      ctx.clip();
      ctx.rotate(t.slosh - angle);

      const pts = rotated(angle - t.slosh);
      const fill = ease(t.fill);
      let volume = total(t.layers) * UNIT * fill;
      for (let i = t.layers.length - 1; i >= 0; i--) {
        if (volume <= 0.001) break;
        const level = surfaceFor(pts, volume);
        ctx.fillStyle = PALETTE[t.layers[i].c].hex;
        if (i === t.layers.length - 1) {
          ctx.beginPath();
          ctx.moveTo(-6, 6);
          ctx.lineTo(-6, level);
          for (let px = -0.6; px <= 0.61; px += 0.1) {
            ctx.lineTo(px, level + (t.wave > 0.001 ? t.wave * Math.sin(px * 9 + clock * 16) : 0));
          }
          ctx.lineTo(6, level);
          ctx.lineTo(6, 6);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.38)';
          ctx.fillRect(-6, level, 12, 0.07);
        } else {
          ctx.fillRect(-6, level, 12, 12);
        }
        volume -= t.layers[i].v * UNIT * fill;
      }
      ctx.restore();

      if (showSymbols && !pose && t.fill === 1) drawSymbols(t);

      ctx.rotate(angle);
      ctx.lineWidth = Math.max(1.75 / size, 0.055);
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = theme.shine;
      ctx.beginPath();
      ctx.moveTo(-0.3, -HEIGHT + 0.5);
      ctx.lineTo(-0.3, -0.75);
      ctx.lineWidth = 0.09;
      ctx.stroke();
      ctx.lineWidth = Math.max(1.75 / size, 0.055);
      ctx.strokeStyle = theme.ink;
      tubePath(true);
      ctx.stroke();
      if (t.cork > 0) drawCork(t.cork);
      ctx.beginPath();
      ctx.lineWidth *= 1.7;
      ctx.moveTo(-0.58, -HEIGHT);
      ctx.lineTo(-0.44, -HEIGHT);
      ctx.moveTo(0.44, -HEIGHT);
      ctx.lineTo(0.58, -HEIGHT);
      ctx.stroke();
      ctx.restore();
    }

    function drawSymbols(t) {
      let v = 0;
      for (const layer of t.layers) {
        for (let k = 0; k < Math.round(layer.v); k++, v++) {
          const yMid = (surfaceFor(OUTLINE, v * UNIT) + surfaceFor(OUTLINE, (v + 1) * UNIT)) / 2;
          ctx.save();
          ctx.translate(0, yMid);
          ctx.scale(0.2, 0.2);
          ctx.fillStyle = 'rgba(8,24,30,.72)';
          ctx.fill(symbolPaths[layer.c], 'evenodd');
          ctx.restore();
        }
      }
    }

    function drawCork(k) {
      ctx.save();
      ctx.globalAlpha = clamp01(k * 3);
      ctx.translate(0, -HEIGHT - (1 - k * k) * 0.9);
      ctx.beginPath();
      ctx.moveTo(-0.47, -0.3);
      ctx.lineTo(0.47, -0.3);
      ctx.lineTo(0.4, 0.27);
      ctx.lineTo(-0.4, 0.27);
      ctx.closePath();
      ctx.fillStyle = '#c99463';
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    function drawHint() {
      const t = tubes[hint];
      if (!t || anims.length) return; // would only get in the way of the pour
      const bob = reduced.matches ? 0 : Math.sin(clock * 6) * 0.08;
      ctx.save();
      ctx.translate(t.x, t.y - (HEIGHT + 0.3 + ease(t.lift) * LIFT + bob) * size);
      ctx.scale(size, size);
      ctx.beginPath();
      ctx.moveTo(-0.3, -0.36);
      ctx.lineTo(0.3, -0.36);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fillStyle = theme.accent;
      ctx.strokeStyle = theme.accent;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 0.1;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    function draw() {
      ctx.setTransform(canvas.dpr || 1, 0, 0, canvas.dpr || 1, 0, 0);
      ctx.clearRect(0, 0, root.innerWidth, root.innerHeight);
      ctx.fillStyle = theme.shelf;
      for (const s of shelves) ctx.fillRect(s.x, s.y + 1, s.width, Math.max(3, size * 0.09));
      const moving = new Set(anims.map((a) => a.from));
      tubes.forEach((t, i) => { if (!moving.has(i)) drawTube(t, null); });
      for (const a of anims) {
        if (a.stream) {
          ctx.strokeStyle = PALETTE[a.color].hex;
          ctx.lineWidth = 0.15 * size;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.stream.x, a.stream.top);
          ctx.lineTo(a.stream.x, a.stream.bottom);
          ctx.stroke();
        }
      }
      for (const a of anims) if (a.pose) drawTube(tubes[a.from], a.pose);
      if (hint !== null) drawHint();
      for (const d of drops) {
        ctx.globalAlpha = clamp01(d.life * 2);
        ctx.fillStyle = PALETTE[d.c].hex;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function step(dt) {
      clock += dt;
      let busy = hint !== null && !reduced.matches;
      for (const a of anims.slice()) stepPour(a, dt);
      const towards = (v, goal, rate) => (v < goal ? Math.min(goal, v + rate * dt) : Math.max(goal, v - rate * dt));
      for (const t of tubes) {
        t.lift = towards(t.lift, t.liftTo, 8);
        t.cork = towards(t.cork, t.corkTo, 4);
        t.shake = towards(t.shake, 0, 1);
        t.wave *= Math.exp(-3.5 * dt);
        if (t.fill < 1) {
          if (t.delay > 0) t.delay -= dt;
          else t.fill = Math.min(1, t.fill + dt * 2.2);
        }
        t.sloshV += (-220 * t.slosh - 7 * t.sloshV) * dt;
        t.slosh += t.sloshV * dt;
        if (Math.abs(t.slosh) < 0.001 && Math.abs(t.sloshV) < 0.02) t.slosh = t.sloshV = 0;
        if (t.wave < 0.001) t.wave = 0;
        if (t.lift !== t.liftTo || t.cork !== t.corkTo || t.shake || t.wave || t.slosh || t.fill < 1) busy = true;
      }
      for (const d of drops) {
        d.vy += 1100 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.life -= dt;
      }
      drops = drops.filter((d) => d.life > 0);
      return busy || anims.length > 0 || drops.length > 0;
    }

    function tick(now) {
      // Small fixed-size steps keep the slosh spring stable on slow frames.
      let left = lastTime ? Math.min((now - lastTime) / 1000, 0.1) : 0.016;
      lastTime = now;
      let busy = false;
      do {
        const dt = Math.min(left, 0.02);
        busy = step(dt);
        left -= dt;
      } while (left > 0.0001);
      draw();
      frame = 0;
      if (busy) frame = requestAnimationFrame(tick);
      else if (onIdle) onIdle();
    }

    function celebrate() {
      if (reduced.matches) return;
      for (const t of tubes) {
        if (!t.layers.length) continue;
        for (let i = 0; i < 9; i++) {
          drops.push({
            c: t.layers[0].c, x: t.x, y: t.y - (HEIGHT + 0.3) * size,
            vx: (Math.random() - 0.5) * 340, vy: -260 - Math.random() * 420,
            r: size * (0.05 + Math.random() * 0.09), life: 0.7 + Math.random() * 0.7,
          });
        }
      }
      wake();
    }

    return {
      setBoard, layout, startPour, finish, celebrate, readTheme,
      isBusy: () => anims.length > 0,
      select(i) {
        tubes.forEach((t, k) => {
          const goal = k === i ? 1 : 0;
          if (goal && !t.liftTo && !reduced.matches) t.sloshV += (k % 2 ? 1 : -1) * 0.9;
          t.liftTo = goal;
        });
        wake();
      },
      shake(i) { if (!reduced.matches) tubes[i].shake = 0.3; wake(); },
      setHint(i) { hint = i; wake(); },
      setSymbols(on) { showSymbols = on; wake(); },
    };
  }

  root.Render = { createRenderer, PALETTE };
})(window);
