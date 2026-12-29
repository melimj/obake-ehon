// 화면과 상관없는 움직임 규칙. tests/motion-core.test.js 로 확인한다.
(() => {
  const DOUBLE_TAP_MS = 300;
  const WHITE = [255, 255, 255];

  // ---- 빈 부분 자르기 ----

  // 그림이 들어 있는 가장 작은 네모. 빈 그림이면 null.
  function findBounds({ data, width, height }) {
    let left = width, right = -1, top = height, bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] === 0) continue;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
    }
    return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
  }

  // 여유를 조금 두고, 아주 작은 그림이 너무 크게 확대되지 않게 최소 크기를 지킨다.
  function cropBox(bounds, min) {
    const width = Math.max(bounds.width + 4, min);
    const height = Math.max(bounds.height + 4, min);
    return {
      x: bounds.x - (width - bounds.width) / 2,
      y: bounds.y - (height - bounds.height) / 2,
      width,
      height,
    };
  }

  // ---- 뒷모습 ----

  // 각 칸에서 가장 가까운 표시된 칸까지의 거리 (대략)
  function distanceTo(marked, W, H) {
    const d = new Float32Array(W * H);
    for (let i = 0; i < d.length; i++) d[i] = marked[i] ? 0 : 1e6;
    const pull = (i, j, step) => {
      if (d[j] + step < d[i]) d[i] = d[j] + step;
    };
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        pull(i, i - 1, 1);
        pull(i, i - W, 1);
        pull(i, i - W - 1, 1.4);
        pull(i, i - W + 1, 1.4);
      }
    }
    for (let y = H - 2; y > 0; y--) {
      for (let x = W - 2; x > 0; x--) {
        const i = y * W + x;
        pull(i, i + 1, 1);
        pull(i, i + W, 1);
        pull(i, i + W + 1, 1.4);
        pull(i, i + W - 1, 1.4);
      }
    }
    return d;
  }

  // start에서 시작해 open인 칸만 따라 번진다. 지나간 칸은 seen에 표시하고 돌려준다.
  function flood(start, open, W, H, seen = new Uint8Array(W * H), queue = new Int32Array(W * H)) {
    let head = 0, tail = 0;
    const visit = (i) => {
      if (seen[i] || !open(i)) return;
      seen[i] = 1;
      queue[tail++] = i;
    };
    visit(start);
    while (head < tail) {
      const i = queue[head++];
      const x = i % W;
      if (x > 0) visit(i - 1);
      if (x < W - 1) visit(i + 1);
      if (i >= W) visit(i - W);
      if (i < W * (H - 1)) visit(i + W);
    }
    return { seen, cells: queue.subarray(0, tail) };
  }

  // 그림의 바깥을 찾는다. gap이 0보다 크면 그만큼 좁은 틈으로는 들어가지 않는다.
  function findOutside(ink, W, H, gap) {
    if (gap === 0) return flood(0, (i) => !ink[i], W, H).seen;
    const toInk = distanceTo(ink, W, H);
    const wide = flood(W + 1, (i) => toInk[i] > gap, W, H).seen;
    const toWide = distanceTo(wide, W, H);
    return ink.map((v, i) => (!v && toWide[i] <= gap ? 1 : 0));
  }

  // 가장 큰 덩어리 하나와 그 크기, 안쪽 깊이
  function findBody(outside, W, H) {
    const seen = new Uint8Array(W * H);
    const queue = new Int32Array(W * H);
    let cells = [];
    for (let i = 0; i < W * H; i++) {
      if (outside[i] || seen[i]) continue;
      const part = flood(i, (j) => !outside[j], W, H, seen, queue).cells;
      if (part.length > cells.length) cells = part.slice();
    }
    if (!cells.length) return null;

    const inside = new Uint8Array(W * H);
    for (const i of cells) inside[i] = 1;
    let left = W, right = 0, top = H, bottom = 0;
    for (let i = 0; i < W * H; i++) {
      if (!inside[i]) continue;
      const x = i % W, y = (i - x) / W;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
    const depth = distanceTo(inside.map((v) => (v ? 0 : 1)), W, H);
    const width = right - left + 1, height = bottom - top + 1;
    const deepest = depth.reduce((a, b) => Math.max(a, b), 0);
    return {
      inside, count: cells.length, left, top, width, height, depth,
      solid: deepest >= 0.18 * Math.min(width, height), // 선 한 줄이 아니라 속이 있는 모양인가
    };
  }

  // 바깥 선: 가장자리에서 같은 색을 따라 안으로 들어간다. 선이 끝나면 멈춘다.
  // 틈을 이어 붙인 그림은 오목한 곳의 선이 조금 안쪽에 있으므로 gap만큼 안에서도 시작한다.
  function findOutline(body, ink, rgb, W, limit, gap) {
    const outline = new Uint8Array(ink.length);
    const near = [1, -1, W, -W];
    const around = [...near, W + 1, W - 1, -W + 1, -W - 1];
    let layer = [];
    let first = 0;
    for (let i = 0; i < ink.length; i++) {
      if (!body.inside[i] || !ink[i]) continue;
      const edge = near.some((n) => !body.inside[i + n]);
      if (edge) first++;
      if (edge || (gap && body.depth[i] <= gap * 1.5)) {
        outline[i] = 1;
        layer.push([i, rgb(i)]);
      }
    }
    for (let step = 1; step < limit && layer.length; step++) {
      const next = [];
      for (const [i, color] of layer) {
        for (const n of step % 2 ? near : around) {
          const j = i + n;
          if (outline[j] || !body.inside[j]) continue;
          const c = rgb(j);
          if (!c) continue;
          if (Math.abs(c[0] - color[0]) + Math.abs(c[1] - color[1]) + Math.abs(c[2] - color[2]) > 90) continue;
          outline[j] = 1;
          next.push([j, color]);
        }
      }
      if (next.length < first * 0.35) break;
      layer = next;
    }
    return outline;
  }

  function mostCommon(counts) {
    let color = null, count = 0;
    for (const [key, n] of counts) if (n > count) [color, count] = [key, n];
    return { color: color === null ? null : [color >> 16, (color >> 8) & 255, color & 255], count };
  }

  // 안쪽이 넉넉히 칠해져 있으면 그 색, 아니면 하얀색
  function bodyColor(body, outline, ink, rgb) {
    const inner = new Map(), edge = new Map();
    let innerSize = 0, empty = 0;
    for (let i = 0; i < ink.length; i++) {
      if (!body.inside[i]) continue;
      if (!outline[i]) innerSize++;
      if (!ink[i]) {
        empty++;
        continue;
      }
      const [r, g, b] = rgb(i);
      const key = (r << 16) | (g << 8) | b;
      const counts = outline[i] ? edge : inner;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    if (innerSize < body.count / 2) {
      return empty > body.count * 0.2 ? WHITE : mostCommon(edge).color; // 거의 한 색으로 칠한 그림
    }
    const top = mostCommon(inner);
    return top.count >= innerSize * 0.3 ? top.color : WHITE;
  }

  // 몸 아래쪽의 넓고 가운데인 자리
  function placeButt(body, W, H) {
    const ideal = body.top + body.height * 0.73;
    const from = Math.round(body.top + body.height * 0.55), to = body.top + body.height * 0.8;
    let sum = 0, count = 0;
    for (let y = from; y <= to; y++) {
      for (let x = body.left; x < body.left + body.width; x++) {
        if (!body.inside[y * W + x]) continue;
        sum += x;
        count++;
      }
    }
    const middle = sum / count;
    let best = null;
    for (let y = from; y <= to; y++) {
      for (let x = body.left; x < body.left + body.width; x++) {
        const depth = body.depth[y * W + x];
        const score = depth - Math.abs(y - ideal) * 3 - Math.abs(x - middle);
        if (depth > 0 && (!best || score > best.score)) best = { x, y, depth, score };
      }
    }
    if (!best) return null;
    let left = best.x, right = best.x;
    while (body.inside[best.y * W + left - 1]) left--;
    while (body.inside[best.y * W + right + 1]) right++;
    const room = Math.min(best.x - left, right - best.x) * 2;
    return { x: best.x, y: best.y, size: Math.min(room * 0.5, (body.top + body.height - best.y) * 2.2) };
  }

  // unit: 종이 위의 1칸이 이 그림에서 몇 칸인지 (잘라서 키운 배율)
  function makeBack({ data, width, height }, unit = 1) {
    const maxGap = Math.ceil(Math.min(24 * unit, 0.06 * Math.min(width, height)));
    const pad = maxGap + 2; // 종이 끝에 붙은 그림도 바깥이 이어지게 둘레를 넓힌다
    const W = width + pad * 2, H = height + pad * 2;
    const ink = new Uint8Array(W * H);
    const source = (i) => (((i / W) | 0) - pad) * width + (i % W) - pad;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] >= 128) ink[(y + pad) * W + x + pad] = 1;
      }
    }
    const rgb = (i) => {
      const x = (i % W) - pad, y = ((i / W) | 0) - pad;
      if (x < 0 || y < 0 || x >= width || y >= height) return null;
      const s = (y * width + x) * 4;
      return data[s + 3] === 0 ? null : [data[s], data[s + 1], data[s + 2]];
    };

    let body = null, gap = 0;
    for (gap of [0, Math.ceil(maxGap / 2), maxGap]) {
      body = findBody(findOutside(ink, W, H, gap), W, H);
      if (body?.solid) break;
    }

    const box = findBounds({ data, width, height });
    // 떨어져 있는 작은 덩어리(혀, 단추)를 몸으로 착각하지 않게 한다.
    const closed = !!body?.solid && body.width * body.height >= box.width * box.height * 0.2;
    const middle = box && {
      x: box.x + box.width / 2,
      y: box.y + box.height * 0.78,
      size: Math.min(box.width, box.height) * 0.4,
    };
    if (!closed) return { data: new Uint8ClampedArray(data), closed, body: WHITE, butt: middle };

    const outline = findOutline(body, ink, rgb, W, Math.ceil(64 * unit), gap);
    const color = bodyColor(body, outline, ink, rgb);
    const result = new Uint8ClampedArray(data);
    for (let i = 0; i < W * H; i++) {
      if (!body.inside[i] || (i % W) < pad || (i % W) >= pad + width || i < pad * W || i >= (pad + height) * W) continue;
      const s = source(i) * 4;
      const a = outline[i] ? data[s + 3] / 255 : 0;
      for (let c = 0; c < 3; c++) result[s + c] = Math.round(data[s + c] * a + color[c] * (1 - a));
      result[s + 3] = 255;
    }
    const spot = placeButt(body, W, H);
    const butt = spot ? { x: spot.x - pad, y: spot.y - pad, size: spot.size } : middle;
    return { data: result, closed, body: color, butt };
  }

  // ---- 터치 판단 ----

  // 첫 터치에 바로 점프하고, 곧바로 한 번 더 누르면 춤으로 바꾼다.
  function createTapJudge() {
    let jumpAt = -Infinity;
    let danceAt = -Infinity;
    return {
      tap(now) {
        if (now - danceAt <= DOUBLE_TAP_MS) return null;
        if (now - jumpAt <= DOUBLE_TAP_MS) {
          jumpAt = -Infinity;
          danceAt = now;
          return 'dance';
        }
        jumpAt = now;
        return 'jump';
      },
      reset() {
        jumpAt = danceAt = -Infinity;
      },
    };
  }

  globalThis.MotionCore = { findBounds, cropBox, makeBack, createTapJudge };
})();
