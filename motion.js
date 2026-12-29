// 오바케를 움직이게 한다. 움직이는 모양과 시간은 style.css의 @keyframes 에 있다.
//   const ghost = Motion.create(상자);
//   ghost.show(그림, 배율);   그림을 넣고 나타나게 한다
//   ghost.play('sway' | 'jump' | 'grow' | 'dance');   하던 움직임을 멈추고 새로 시작한다
//   ghost.stop();
(() => {
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const css = (c) => `rgb(${c.join(',')})`;

  // 만화 엉덩이: 아래가 둥근 ω 모양 선, 가운데 짧은 선, 발그레한 색
  function drawButt(pen, { x, y, size }, body) {
    const dark = body[0] * 0.3 + body[1] * 0.6 + body[2] * 0.1 < 110;
    const r = size * 0.28;
    for (const side of [-1, 1]) {
      const cx = x + side * r;
      const cy = y + r * 0.25;
      const blush = pen.createRadialGradient(cx, cy, 0, cx, cy, r);
      blush.addColorStop(0, 'rgba(255, 130, 165, 0.32)');
      blush.addColorStop(0.7, 'rgba(255, 130, 165, 0.28)');
      blush.addColorStop(1, 'rgba(255, 130, 165, 0)');
      pen.fillStyle = blush;
      pen.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    pen.lineWidth = Math.max(4, size * 0.06);
    pen.lineCap = pen.lineJoin = 'round';
    pen.strokeStyle = css(dark ? mix(body, [255, 255, 255], 0.75) : mix(body, [90, 40, 70], 0.75));
    pen.beginPath();
    pen.arc(x - r, y, r, Math.PI * 1.1, 0, true); // 왼쪽 볼기
    pen.arc(x + r, y, r, Math.PI, Math.PI * 1.9, true); // 오른쪽 볼기
    pen.moveTo(x, y);
    pen.lineTo(x, y - r * 0.75);
    pen.stroke();
  }

  function create(box) {
    const add = (parent, tag, name) => {
      const element = document.createElement(tag);
      element.className = name;
      parent.append(element);
      return element;
    };
    const move = add(add(box, 'div', 'ghost-float'), 'div', 'ghost-move');
    const [front, back, butt] = ['front', 'back', 'butt'].map((n) => add(move, 'canvas', `ghost-${n}`));
    const judge = MotionCore.createTapJudge();

    function stop() {
      delete box.dataset.motion;
    }

    function play(name) {
      stop();
      void box.offsetWidth; // 같은 움직임도 처음부터 다시 시작하게 한다
      box.dataset.motion = name;
    }

    function show(picture, scale = 1) {
      const { width, height } = picture;
      box.style.setProperty('--ratio', width / height);
      for (const canvas of [front, back, butt]) Object.assign(canvas, { width, height });

      const pen = front.getContext('2d');
      pen.drawImage(picture, 0, 0);
      const image = pen.getImageData(0, 0, width, height);
      const behind = MotionCore.makeBack(image, scale);
      image.data.set(behind.data);
      back.getContext('2d').putImageData(image, 0, 0);
      if (behind.butt) drawButt(butt.getContext('2d'), behind.butt, behind.body);

      judge.reset();
      play('appear');
    }

    // 끝나면 둥실둥실만 남는다.
    move.addEventListener('animationend', (event) => {
      if (event.target === move && event.animationName === box.dataset.motion) stop();
    });

    box.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return; // 함께 닿은 다른 손가락은 세지 않는다
      const name = judge.tap(event.timeStamp);
      if (name) play(name);
    });
    for (const type of ['touchstart', 'touchmove']) {
      box.addEventListener(type, (event) => event.preventDefault(), { passive: false });
    }

    return { show, play, stop };
  }

  globalThis.Motion = { create };
})();
