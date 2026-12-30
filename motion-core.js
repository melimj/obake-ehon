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

  // 무지개색, 금색, 은색은 한 가지 색이 아니라 무늬다. 색은 stickers.js에 있다.
  function makePattern(name) {
    const stops = Stickers.SHINY[name].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
    const between = (i, t) => stops[i].map((v, c) => v + (stops[i + 1][c] - v) * t);
    // 이웃한 두 색이 섞인 색도 무늬의 색으로 본다. 아니면 -1, 맞으면 가까운 색의 번호.
    const find = (color) => {
      for (let i = 0; i + 1 < stops.length; i++) {
        let dot = 0, long = 0;
        for (let c = 0; c < 3; c++) {
          const way = stops[i + 1][c] - stops[i][c];
          dot += (color[c] - stops[i][c]) * way;
          long += way * way;
        }
        const t = Math.min(1, Math.max(0, dot / long));
        if (between(i, t).every((v, c) => Math.abs(v - color[c]) <= 8)) return i + Math.round(t);
      }
      return -1;
    };
    const known = new Map(); // 같은 색은 한 번만 계산한다
    const match = (color) => {
      const key = (color[0] << 16) | (color[1] << 8) | color[2];
      let found = known.get(key);
      if (found === undefined) known.set(key, found = find(color));
      return found;
    };
    const paint = name === 'rainbow'
      ? (x, y) => stops[Math.min(6, Math.floor(y * 7))] // 가로줄 일곱 개
      : (x, y) => {
        const t = ((x + y) % 1) * (stops.length - 1);
        return between(Math.floor(t), t % 1);
      };
    // 엉덩이 선의 색을 정할 때 쓰는 색. 무지개는 엉덩이가 놓이는 남색.
    const color = name === 'rainbow' ? stops[5] : [0, 1, 2].map((c) => Math.round(stops.reduce((sum, s) => sum + s[c], 0) / stops.length));
    return { name, match, paint, color, size: stops.length };
  }

  // 칠한 곳의 절반이 넘게 그 무늬면 무늬를 돌려준다.
  function findPattern(counts, painted) {
    for (const name of ['rainbow', 'gold', 'silver']) {
      const pattern = makePattern(name);
      const each = new Array(pattern.size).fill(0);
      let sum = 0, most = 0;
      for (const [key, n] of counts) {
        const found = pattern.match([key >> 16, (key >> 8) & 255, key & 255]);
        if (found < 0) continue;
        each[found] += n;
        sum += n;
        most = Math.max(most, n);
      }
      if (sum < painted * 0.5) continue;
      // 무지개는 일곱 색이 다 있어야 하고, 금색과 은색은 한 색으로만 칠한 것이 아니어야 한다.
      if (name === 'rainbow' ? each.every((n) => n >= painted * 0.02) : most < sum * 0.4) return pattern;
    }
    return null;
  }

  // 안쪽이 넉넉히 칠해져 있으면 그 색이나 무늬, 아니면 하얀색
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
    // 바깥 선이 없으면 가장자리의 무늬가 선으로 잡힐 수 있으므로 함께 센다.
    const all = new Map(inner);
    for (const [key, n] of edge) all.set(key, (all.get(key) || 0) + n);
    const paintedAll = body.count - empty;
    const paintedInner = innerSize - empty;
    const pattern = (paintedInner >= innerSize * 0.3 && findPattern(inner, paintedInner))
      || (paintedAll >= body.count * 0.6 && findPattern(all, paintedAll));
    if (pattern) return { color: pattern.color, pattern };

    if (innerSize < body.count / 4) {
      return { color: empty > body.count * 0.2 ? WHITE : mostCommon(edge).color }; // 거의 한 색으로 칠한 그림
    }
    // 한 색이 넉넉하거나, 여러 색이라도 절반쯤 칠했으면 가장 많은 색
    const top = mostCommon(inner);
    return { color: top.count >= innerSize * 0.3 || paintedInner >= innerSize * 0.5 ? top.color : WHITE };
  }

  // 다리 두 개를 찾는다. 몸의 아래 테두리를 왼쪽부터 따라가면 발에서 내려가고 다리 사이에서 올라간다.
  // 발이 꼭 두 개일 때만 다리로 본다. 물결 치마나 늘어뜨린 팔은 다리로 세지 않는다.
  function findLegs(body, W) {
    const { inside, left, top, width, height } = body;
    const edge = []; // 세로줄마다 가장 아래에 있는 몸의 칸
    for (let x = left; x < left + width; x++) {
      let y = top + height - 1;
      while (y > top && !inside[y * W + x]) y--;
      edge.push(y);
    }

    const step = height * 0.12; // 이만큼은 오르내려야 다리로 본다
    const feet = [];
    let down = true, peak = 0, valley = 0;
    for (let i = 1; i < edge.length; i++) {
      if (down) {
        if (edge[i] > edge[peak]) peak = i;
        if (edge[i] < edge[peak] - step) {
          feet.push(peak);
          down = false;
          valley = i;
        }
      } else {
        if (edge[i] < edge[valley]) valley = i;
        if (edge[i] > edge[valley] + step) {
          down = true;
          peak = i;
        }
      }
    }
    if (down) feet.push(peak);
    const real = feet.filter((i) => edge[i] >= top + height * 0.75); // 팔은 발보다 위에서 끝난다
    if (real.length !== 2) return null;

    let split = real[0];
    for (let i = real[0]; i <= real[1]; i++) if (edge[i] < edge[split]) split = i;
    const y = edge[split] + 1; // 다리가 갈라지는 곳
    if (y < top + height * 0.3) return null;

    // 갈라진 곳 조금 아래에서 두 다리의 바깥쪽 끝을 잰다.
    const row = Math.round(y + height * 0.05) * W;
    const end = left + width;
    let from = left + split, to = left + split;
    while (from > left && !inside[row + from]) from--;
    while (from > left && inside[row + from - 1]) from--;
    while (to < end && !inside[row + to]) to++;
    while (to < end && inside[row + to + 1]) to++;
    return { x: (from + to) / 2, y, width: to - from + 1 };
  }

  // 볼기 하나의 반지름은 size의 0.28배다 (motion.js의 drawButt).
  function placeOnLegs(legs, body, isLine, W) {
    // 몸통 아래에 바깥 선이 있으면 그 위로 올린다.
    const x = Math.round(legs.x);
    const most = body.height * 0.12;
    let line = 0;
    while (line < most && isLine((legs.y - 1 - line) * W + x)) line++;

    // 다리가 갈라지는 곳 바로 위에서 바깥 선을 뺀 안쪽 너비
    const hip = Math.round(legs.y - line - body.height * 0.06) * W + x;
    const clear = (i) => body.inside[i] && !isLine(i);
    let left = 0, right = 0;
    while (clear(hip - left)) left++;
    while (clear(hip + right)) right++;
    const room = Math.min(left, right) * 2;

    const width = Math.max(Math.min(legs.width * 0.85, room > 0 ? room * 0.9 : Infinity), body.width * 0.2);
    const size = width / (4 * 0.28);
    return { x: legs.x, y: legs.y - line - size * 0.28 * 1.1, size };
  }

  // 몸 아래쪽의 넓고 가운데인 자리
  function placeButt(body, isLine, W) {
    const legs = findLegs(body, W);
    if (legs) return placeOnLegs(legs, body, isLine, W);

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
    const { color, pattern } = bodyColor(body, outline, ink, rgb);
    if (pattern) { // 무늬로 칠한 곳은 바깥 선이 아니다
      for (let i = 0; i < W * H; i++) if (outline[i] && pattern.match(rgb(i)) >= 0) outline[i] = 0;
    }
    const fill = (i) => {
      if (!pattern) return color;
      const x = ((i % W) - body.left) / body.width, y = (((i / W) | 0) - body.top) / body.height;
      return pattern.paint(x, y);
    };
    const result = new Uint8ClampedArray(data);
    for (let i = 0; i < W * H; i++) {
      if (!body.inside[i] || (i % W) < pad || (i % W) >= pad + width || i < pad * W || i >= (pad + height) * W) continue;
      const s = source(i) * 4;
      const a = outline[i] ? data[s + 3] / 255 : 0;
      const under = fill(i);
      for (let c = 0; c < 3; c++) result[s + c] = Math.round(data[s + c] * a + under[c] * (1 - a));
      result[s + 3] = 255;
    }
    const isLine = (i) => outline[i] && rgb(i).some((v, c) => Math.abs(v - color[c]) > 30);
    const spot = placeButt(body, isLine, W);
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
