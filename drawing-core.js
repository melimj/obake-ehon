// 화면과 상관없는 그리기 규칙. tests/drawing-core.test.js 로 확인한다.
(() => {
  // 펜을 뗀 뒤 이 시간 동안은 손바닥이 닿아도 그려지지 않는다.
  const PALM_GUARD_MS = 5000;
  const CLEAR = Symbol('clear');

  function createHistory() {
    const actions = [];
    const strokes = () => actions.slice(actions.lastIndexOf(CLEAR) + 1);
    const isEmpty = () => strokes().length === 0;

    return {
      strokes,
      isEmpty,
      canUndo: () => actions.length > 0,
      add(stroke) {
        if (stroke.eraser && isEmpty()) return;
        actions.push(stroke);
      },
      clear() {
        if (!isEmpty()) actions.push(CLEAR);
      },
      undo() {
        actions.pop();
      },
    };
  }

  // 여러 손가락, 손바닥, 펜이 함께 닿을 때 누가 그릴지 정한다.
  function createPointerGate() {
    let active = null;
    let penUpAt = -Infinity;

    return {
      isActive: (id) => active !== null && active.id === id,
      busy: () => active !== null,
      down(id, type, now) {
        if (active) {
          if (type !== 'pen' || active.type !== 'touch') return 'ignore';
          active = { id, type };
          return 'replace';
        }
        if (type === 'touch' && now - penUpAt < PALM_GUARD_MS) return 'ignore';
        active = { id, type };
        return 'start';
      },
      up(id, now) {
        if (!active || active.id !== id) return;
        if (active.type === 'pen') penUpAt = now;
        active = null;
      },
    };
  }

  globalThis.DrawingCore = { createHistory, createPointerGate };
})();
