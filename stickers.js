// 스티커 모양과 반짝이는 색. 모양은 가로세로 100칸 안에 그린다.
(() => {
  const OUTLINE = '#3a3357';
  const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;

  // [이름표, 이름, 색을 칠할 모양, 선만 그릴 모양, 하얗게 칠할 모양]
  // 이름표는 저장된 그림에 들어가므로 바꾸지 않는다.
  const LIST = [
    ['heart', '하트', 'M50 88C14 62 5 44 11 28C19 9 42 12 50 32C58 12 81 9 89 28C95 44 86 62 50 88Z'],
    ['star', '별', 'M50 8L62 37L93 39L69 60L77 91L50 74L23 91L31 60L7 39L38 37Z'],
    ['diamond', '다이아몬드', 'M28 16H72L94 42L50 92L6 42Z', 'M6 42H94M28 16L36 42L50 92L64 42L72 16M36 42L50 16L64 42'],
    ['ribbon', '리본', 'M44 56L28 90L45 82L50 62L55 82L72 90L56 56ZM43 40C27 16 6 18 8 42C6 66 25 70 43 56ZM57 40C73 16 94 18 92 42C94 66 75 70 57 56ZM41 36H59V60H41Z'],
    ['flower', '꽃', [0, 1, 2, 3, 4].map((i) => {
      const angle = (i * 72 - 90) * Math.PI / 180;
      return circle(Math.round(50 + 25 * Math.cos(angle)), Math.round(50 + 25 * Math.sin(angle)), 18);
    }).join(''), '', circle(50, 50, 13)],
    ['crown', '왕관', 'M12 84V30L33 52L50 16L67 52L88 30V84Z', 'M12 70H88'],
    ['moon', '달', 'M62 8C24 12 8 46 24 72C40 96 74 92 90 70C54 74 42 36 62 8Z'],
    ['cloud', '구름', 'M26 78C2 78 2 50 23 50C21 22 55 16 62 40C80 32 93 48 84 60C98 66 92 78 78 78Z'],
  ];

  const RAINBOW = ['#e8383d', '#f7892b', '#ffd92e', '#3daa57', '#2a7de0', '#2f3f9e', '#8b49c4']; // 빨주노초파남보

  // 반짝이는 색: 어두운 곳과 밝은 곳이 번갈아 나온다.
  const SHINY = {
    gold: ['#d09a1c', '#ffe88a', '#dca824', '#fff2b0', '#d09a1c'],
    silver: ['#929baa', '#f4f6fa', '#a9b2bf', '#ffffff', '#929baa'],
    rainbow: RAINBOW, // 스티커와 버튼에서만. 선은 paintRainbow가 그린다
  };

  // 캔버스에 칠할 색. 반짝이는 색은 대각선 무늬가 repeat번 되풀이된다.
  function ink(pen, color, span, repeat = 1) {
    const stops = SHINY[color];
    if (!stops) return color;
    const gradient = pen.createLinearGradient(0, 0, span, span);
    for (let i = 0; i < repeat; i++) {
      stops.forEach((stop, n) => gradient.addColorStop((i + n / (stops.length - 1)) / repeat, stop));
    }
    return gradient;
  }

  // 버튼에 칠할 색
  const css = (color) => (SHINY[color] ? `linear-gradient(135deg, ${SHINY[color].join(', ')})` : color);

  // (x, y)가 가운데가 되게 그린다.
  function paint(pen, id, x, y, size, color) {
    const found = LIST.find((sticker) => sticker[0] === id);
    if (!found) return;
    const [, , body, lines, white] = found;
    pen.save();
    pen.globalCompositeOperation = 'source-over';
    pen.translate(x - size / 2, y - size / 2);
    pen.scale(size / 100, size / 100);
    pen.lineWidth = 3.5;
    pen.lineCap = pen.lineJoin = 'round';
    pen.strokeStyle = OUTLINE;
    pen.fillStyle = ink(pen, color, 100);
    pen.fill(new Path2D(body));
    pen.stroke(new Path2D(body));
    if (lines) pen.stroke(new Path2D(lines));
    if (white) {
      pen.fillStyle = '#ffffff';
      pen.fill(new Path2D(white));
      pen.stroke(new Path2D(white));
    }
    pen.restore();
  }

  // 선 하나를 나란한 일곱 줄로 나눈다. 왼쪽에서 오른쪽으로 그으면 빨강이 맨 위다.
  function lanes(points, size) {
    const gap = size / 12; // 손 떨림에 줄이 흔들리지 않게 점을 솎아 낸다
    const line = [points[0]];
    for (const p of points) {
      const q = line[line.length - 1];
      if (Math.hypot(p.x - q.x, p.y - q.y) >= gap) line.push(p);
    }
    const last = points[points.length - 1];
    if (line.length > 1) line.push(last);
    else line.splice(0, 1, { x: last.x - size * 0.4, y: last.y }, { x: last.x + size * 0.4, y: last.y }); // 톡 찍으면 작은 무지개

    const sides = line.map((_, i) => {
      const a = line[Math.max(0, i - 4)];
      const b = line[Math.min(line.length - 1, i + 4)];
      const far = Math.hypot(b.x - a.x, b.y - a.y);
      return far ? { x: (a.y - b.y) / far, y: (b.x - a.x) / far } : null;
    });
    sides.forEach((side, i) => { sides[i] = side ?? sides[i - 1] ?? { x: 0, y: 1 }; });
    return RAINBOW.map((color, n) => {
      const away = ((n - 3) * size) / 7;
      return { color, points: line.map((p, i) => ({ x: p.x + sides[i].x * away, y: p.y + sides[i].y * away })) };
    });
  }

  function paintRainbow(pen, points, size) {
    pen.globalCompositeOperation = 'source-over';
    pen.lineCap = pen.lineJoin = 'round';
    pen.lineWidth = (size / 7) * 1.2; // 줄 사이에 틈이 없게 조금 겹친다
    for (const lane of lanes(points, size)) {
      pen.strokeStyle = lane.color;
      pen.beginPath();
      lane.points.forEach((p) => pen.lineTo(p.x, p.y));
      pen.stroke();
    }
  }

  globalThis.Stickers = { LIST, SHINY, ink, css, paint, lanes, paintRainbow };
})();
