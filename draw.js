(() => {
  Lang.start(); // 다른 화면을 만들기 전에 고른 말을 읽어 둔다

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
    ['회색', '#8d9099'],
    ['금색', 'gold'], // 금색과 은색의 무늬는 stickers.js에 있다
    ['은색', 'silver'],
    ['무지개색', 'rainbow'], // 한 번에 일곱 줄이 그려진다
    ['살색', '#ffdcc2'],
    ['연분홍', '#ffc4dc'],
    ['연주황', '#ffbe8f'],
    ['연노랑', '#fff3a6'],
    ['연두', '#bdeab0'],
    ['연하늘', '#b5ecf7'],
    ['연파랑', '#9dbdf7'],
    ['연보라', '#d6b8f7'],
  ];
  // 굵기: [이름, 종이(1024칸) 위의 굵기, 버튼에 보이는 점 크기, 스티커 크기, 무지개 굵기]
  const SIZES = [
    ['가늘게', 10, 10, 120, 28],
    ['보통', 26, 20, 200, 56],
    ['굵게', 60, 34, 320, 100],
  ];

  const $ = (id) => document.getElementById(id);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  const history = DrawingCore.createHistory();
  const gate = DrawingCore.createPointerGate();
  const ghost = Motion.create($('ghost'));
  const book = StoryPlay.create({
    ghost,
    onHome: () => library.goHome(),
    onLibrary: () => library.leaveToList(),
  });
  const library = Library.create({ ghost, book, onDraw: openDrawing });

  let color = COLORS[0][1];
  let size = SIZES[1][1];
  let eraser = false;
  let sticker = null; // 붙일 스티커의 이름표. 선을 그릴 때는 null
  let lastSticker = Stickers.LIST[0][0];
  let current = null; // 지금 그리고 있는 획
  const before = document.createElement('canvas'); // 지금 획을 긋기 전의 종이
  before.width = canvas.width;
  before.height = canvas.height;
  let obakeId = null; // 이 그림이 도감의 어느 오바케인지. 아직 안 넣었으면 null
  let finished = false; // 「다 했어!」를 누른 그림인지

  // ---- 획 그리기 ----

  const isRainbow = (stroke) => stroke.color === 'rainbow' && !stroke.eraser && !stroke.sticker;

  // from번째 점부터 그린다. 점과 점 사이는 부드러운 곡선으로 잇는다.
  function paint(stroke, from = 0, pen = ctx) {
    const p = stroke.points;
    if (stroke.sticker) {
      Stickers.paint(pen, stroke.sticker, p[0].x, p[0].y, stroke.size, stroke.color);
      return;
    }
    const mid = (i) => ({ x: (p[i - 1].x + p[i].x) / 2, y: (p[i - 1].y + p[i].y) / 2 });

    if (isRainbow(stroke)) {
      Stickers.paintRainbow(pen, p, stroke.size);
      return;
    }

    pen.globalCompositeOperation = stroke.eraser ? 'destination-out' : 'source-over';
    pen.strokeStyle = Stickers.ink(pen, stroke.color, canvas.width, 5);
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

  // 지금 획만 처음부터 다시 그린다.
  function repaintCurrent() {
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(before, 0, 0);
    paint(current);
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
    const [, , , stickerSize, rainbowSize] = SIZES.find((s) => s[1] === size);
    current = { color, size, eraser, points: [toPaper(event)] };
    if (sticker) Object.assign(current, { sticker, size: stickerSize });
    else if (isRainbow(current)) current.size = rainbowSize;
    const copy = before.getContext('2d');
    copy.clearRect(0, 0, before.width, before.height);
    copy.drawImage(canvas, 0, 0);
    paint(current);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!gate.isActive(event.pointerId)) return;
    if (current.sticker) { // 손을 떼기 전에는 스티커를 끌어서 옮긴다
      current.points = [toPaper(event)];
      repaintCurrent();
      return;
    }
    const from = current.points.length;
    const events = event.getCoalescedEvents?.() ?? [];
    (events.length ? events : [event]).forEach((e) => current.points.push(toPaper(e)));
    if (isRainbow(current)) repaintCurrent(); // 줄의 방향이 바뀌므로 획 전체를 다시 그린다
    else paint(current, from);
  });

  function finish(event) {
    if (!gate.isActive(event.pointerId)) return;
    gate.up(event.pointerId, performance.now());
    history.add(current);
    current = null;
    redraw();
    updateButtons();
    keepDraft();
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
    button.dataset.label = name;
    button.setAttribute('aria-label', Lang.plain(Lang.t(name)));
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
    button.style.background = Stickers.css(value);
    return button;
  });

  const eraserButton = makeButton($('colors'), '지우개', 'eraser', () => {
    eraser = true;
  });
  eraserButton.dataset.t = '';
  eraserButton.textContent = '지우개';

  // 색 자리에 스티커를 보여 준다. 스티커는 고른 색으로 나온다.
  const openStickers = makeButton($('colors'), '스티커', 'eraser open-stickers', () => {
    eraser = false;
    sticker = lastSticker;
  });
  openStickers.dataset.t = '';
  openStickers.textContent = '스티커';

  const stickerButtons = Stickers.LIST.map(([id, name]) => {
    const button = makeButton($('stickers'), name, 'sticker', () => {
      sticker = lastSticker = id;
    });
    const icon = document.createElement('canvas');
    icon.width = icon.height = 128;
    button.append(icon);
    return button;
  });

  const closeStickers = makeButton($('stickers'), '색 고르기', 'to-colors', () => {
    sticker = null;
  });
  closeStickers.dataset.t = '';
  closeStickers.textContent = '색 고르기';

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
    $('sizes').style.setProperty('--ink', eraser ? '#ffffff' : Stickers.css(color));
    $('colors').classList.toggle('away', sticker !== null);
    $('stickers').classList.toggle('away', sticker === null);
    stickerButtons.forEach((b, i) => {
      const id = Stickers.LIST[i][0];
      press(b, id === sticker);
      const pen = b.firstChild.getContext('2d');
      pen.clearRect(0, 0, 128, 128);
      Stickers.paint(pen, id, 64, 64, 120, color);
    });
    $('undo').disabled = !history.canUndo();
    $('clear').disabled = history.isEmpty();
    $('done').disabled = history.isEmpty();
  }

  onTap($('undo'), () => {
    history.undo();
    redraw();
    updateButtons();
    keepDraft();
  });

  // 모두 지우고 그리면 새 오바케다. 도감에 있는 오바케를 덮어쓰지 않는다.
  onTap($('clear'), () => {
    history.clear();
    obakeId = null;
    redraw();
    updateButtons();
    keepDraft();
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
    obakeId = library.addDrawing(obakeId, picture, scale);
    finished = true;
    book.showMoves();
    ghost.show(picture, scale);
  });

  for (const button of document.querySelectorAll('[data-play]')) {
    button.addEventListener('click', () => ghost.play(button.dataset.play));
  }

  // ---- 저장과 이어 그리기 ----

  function keepDraft() {
    library.saveDraft({ id: obakeId, strokes: history.strokes() });
  }

  // 첫 화면에서 왔을 때. 그리던 그림은 이어서, 다 한 그림이면 새 종이에서 시작한다.
  function openDrawing() {
    if (finished) {
      history.clear(); // 되돌리기를 누르면 지난 그림이 돌아온다
      obakeId = null;
      finished = false;
      redraw();
    }
    $('hint').hidden = !history.isEmpty();
    updateButtons();
  }

  $('back').addEventListener('click', () => {
    ghost.stop();
    finished = false;
    $('done-screen').hidden = true;
    $('draw-screen').hidden = false;
    keepDraft();
  });

  onTap($('draw-home'), () => library.goHome());

  updateButtons();
  Lang.refresh(); // 여기서 만든 버튼의 글도 고른 말로 바꾼다

  // 앱을 껐다 켰으면 그리던 그림을 되살린다. 읽는 사이에 새로 그렸으면 그대로 둔다.
  library.loadDraft().then((draft) => {
    if (!draft?.strokes.length || current || finished || history.canUndo()) return;
    draft.strokes.forEach((stroke) => history.add(stroke));
    obakeId = draft.id;
    redraw();
    $('hint').hidden = true;
    updateButtons();
  });
})();
