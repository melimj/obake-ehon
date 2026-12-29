(() => {
  const COLORS = [
    ['검정', '#2b2b33'],
    ['하양', '#ffffff'],
    ['빨강', '#e8383d'],
    ['주황', '#f7892b'],
    ['노랑', '#ffd92e'],
    ['초록', '#3daa57'],
    ['하늘', '#5cc3f2'],
    ['파랑', '#2a5fd0'],
    ['보라', '#8b49c4'],
    ['핑크', '#ff85b8'],
    ['갈색', '#8a5533'],
  ];
  // 굵기: [이름, 종이(1024칸) 위의 굵기, 버튼에 보이는 점 크기]
  const SIZES = [
    ['가늘게', 10, 10],
    ['보통', 26, 20],
    ['굵게', 60, 34],
  ];

  const $ = (id) => document.getElementById(id);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  const history = DrawingCore.createHistory();
  const gate = DrawingCore.createPointerGate();
  const ghost = Motion.create($('ghost'));
  const book = StoryPlay.create({ ghost, onNewDrawing: startNewDrawing });

  let color = COLORS[0][1];
  let size = SIZES[1][1];
  let eraser = false;
  let current = null; // 지금 그리고 있는 획

  // ---- 획 그리기 ----

  // from번째 점부터 그린다. 점과 점 사이는 부드러운 곡선으로 잇는다.
  function paint(stroke, from = 0, pen = ctx) {
    const p = stroke.points;
    const mid = (i) => ({ x: (p[i - 1].x + p[i].x) / 2, y: (p[i - 1].y + p[i].y) / 2 });

    pen.globalCompositeOperation = stroke.eraser ? 'destination-out' : 'source-over';
    pen.strokeStyle = stroke.color;
    pen.lineWidth = stroke.size;
    pen.lineCap = 'round';
    pen.lineJoin = 'round';
    pen.beginPath();
    const start = from < 2 ? p[0] : mid(from - 1);
    pen.moveTo(start.x, start.y);
    for (let i = Math.max(from, 2); i < p.length; i++) {
      const m = mid(i);
      pen.quadraticCurveTo(p[i - 1].x, p[i - 1].y, m.x, m.y);
    }
    const last = p[p.length - 1];
    pen.lineTo(last.x + 0.01, last.y); // 톡 찍기만 해도 점이 남게 한다
    pen.stroke();
  }

  // 빈 부분을 잘라 낸 그림. 획을 다시 그려서 키우므로 흐려지지 않는다.
  function cropped() {
    const LONG_SIDE = 640;
    const paper = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const box = MotionCore.cropBox(MotionCore.findBounds(paper), 120);
    const scale = LONG_SIDE / Math.max(box.width, box.height);
    const picture = document.createElement('canvas');
    picture.width = Math.round(box.width * scale);
    picture.height = Math.round(box.height * scale);
    const pen = picture.getContext('2d');
    pen.scale(scale, scale);
    pen.translate(-box.x, -box.y);
    pen.beginPath();
    pen.rect(0, 0, canvas.width, canvas.height); // 종이 밖으로 나간 선은 보이지 않게
    pen.clip();
    history.strokes().forEach((stroke) => paint(stroke, 0, pen));
    return { picture, scale };
  }

  function redraw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    history.strokes().forEach((stroke) => paint(stroke));
  }

  function toPaper(event) {
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * canvas.width) / box.width,
      y: ((event.clientY - box.top) * canvas.height) / box.height,
    };
  }

  // ---- 손가락과 펜 ----

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const result = gate.down(event.pointerId, event.pointerType, performance.now());
    if (result === 'ignore') return;
    if (result === 'replace') redraw(); // 손바닥이 남긴 획을 버린다
    canvas.setPointerCapture(event.pointerId);
    $('hint').hidden = true;
    current = { color, size, eraser, points: [toPaper(event)] };
    paint(current);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!gate.isActive(event.pointerId)) return;
    const from = current.points.length;
    const events = event.getCoalescedEvents?.() ?? [];
    (events.length ? events : [event]).forEach((e) => current.points.push(toPaper(e)));
    paint(current, from);
  });

  function finish(event) {
    if (!gate.isActive(event.pointerId)) return;
    gate.up(event.pointerId, performance.now());
    history.add(current);
    current = null;
    redraw();
    updateButtons();
  }
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);

  // 아이패드 Safari의 스크롤, 확대, 글자 선택을 막는다.
  for (const type of ['touchstart', 'touchmove']) {
    canvas.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  }
  for (const type of ['gesturestart', 'dblclick', 'contextmenu', 'selectstart']) {
    document.addEventListener(type, (e) => {
      if (!e.target.closest?.('input')) e.preventDefault(); // 이름 칸에서는 글자를 고를 수 있게 둔다
    });
  }

  // ---- 버튼 ----

  // 그리는 중에 손바닥이 버튼에 닿아도 눌리지 않게 한다.
  function onTap(button, action) {
    button.addEventListener('click', () => {
      if (!gate.busy()) action();
    });
  }

  function makeButton(parent, name, className, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.setAttribute('aria-label', name);
    onTap(button, () => {
      action();
      updateButtons();
    });
    parent.append(button);
    return button;
  }

  const colorButtons = COLORS.map(([name, value]) => {
    const button = makeButton($('colors'), name, 'color', () => {
      color = value;
      eraser = false;
    });
    button.style.backgroundColor = value;
    return button;
  });

  const eraserButton = makeButton($('colors'), '지우개', 'eraser', () => {
    eraser = true;
  });
  eraserButton.textContent = '지우개';

  const sizeButtons = SIZES.map(([name, value, dot]) => {
    const button = makeButton($('sizes'), name, 'size', () => {
      size = value;
    });
    const mark = document.createElement('span');
    mark.style.width = mark.style.height = `${dot}px`;
    button.append(mark);
    return button;
  });

  function updateButtons() {
    const press = (button, on) => button.setAttribute('aria-pressed', String(on));
    colorButtons.forEach((b, i) => press(b, !eraser && COLORS[i][1] === color));
    sizeButtons.forEach((b, i) => press(b, SIZES[i][1] === size));
    press(eraserButton, eraser);
    $('sizes').style.setProperty('--ink', eraser ? '#ffffff' : color);
    $('undo').disabled = !history.canUndo();
    $('clear').disabled = history.isEmpty();
    $('done').disabled = history.isEmpty();
  }

  onTap($('undo'), () => {
    history.undo();
    redraw();
    updateButtons();
  });

  onTap($('clear'), () => {
    history.clear();
    redraw();
    updateButtons();
  });

  // 지우개로 전부 지웠으면 획은 있어도 그림은 비어 있다.
  function isBlank() {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return false;
    return true;
  }

  onTap($('done'), () => {
    if (isBlank()) {
      $('hint').hidden = false;
      return;
    }
    const { picture, scale } = cropped();
    $('draw-screen').hidden = true;
    $('done-screen').hidden = false;
    book.showMoves();
    ghost.show(picture, scale);
  });

  for (const button of document.querySelectorAll('[data-play]')) {
    button.addEventListener('click', () => ghost.play(button.dataset.play));
  }

  function showDrawing() {
    ghost.stop();
    $('done-screen').hidden = true;
    $('draw-screen').hidden = false;
  }

  // 되돌리기를 누르면 지난 그림이 돌아온다.
  function startNewDrawing() {
    history.clear();
    redraw();
    updateButtons();
    $('hint').hidden = false;
    showDrawing();
  }

  $('back').addEventListener('click', showDrawing);

  updateButtons();
})();
