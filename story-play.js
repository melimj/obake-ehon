// 이름 짓기와 이야기 화면. 오바케 무대는 그대로 두고 아래 판만 바꾼다.
// 다른 코드에 알리는 신호: obake:name, obake:story, obake:choice, obake:ending
(() => {
  const NAMES = ['콩콩이', '몽실이', '말랑이', '포실이', '동글이', '방울이', '보들이', '또롱이', '살랑이',
    '깜콩', '별콩', '솜솜', '뭉게', '찰떡', '까망'];
  const TAP_REST = 500; // 장이 바뀐 직후의 터치는 받지 않는다 (0.5초)

  const $ = (id) => document.getElementById(id);
  const PANELS = ['move-panel', 'name-panel', 'story-panel'];

  function create({ ghost, onNewDrawing }) {
    const { cleanName, createStory, createPicker, toSpeech } = StoryCore;
    const voice = Voice.create();
    const pickStory = createPicker(STORIES.map((s) => s.번호));
    const pickName = createPicker(NAMES);
    const input = $('name-input');

    let name = '';
    let story = null;
    let play = null;
    let voiceOn = false;
    let shownAt = 0;

    const tell = (type, detail) => document.dispatchEvent(new CustomEvent(type, { detail }));

    function showPanel(id) {
      voice.stop();
      PANELS.forEach((p) => { $(p).hidden = p !== id; });
    }

    const showMoves = () => showPanel('move-panel');

    // ---- 이름 ----

    $('to-name').addEventListener('click', () => showPanel('name-panel'));
    $('name-back').addEventListener('click', () => {
      input.blur();
      showMoves();
    });
    $('name-pick').addEventListener('click', () => { input.value = pickName(); });

    input.addEventListener('input', (event) => {
      if (!event.isComposing && [...input.value].length > 8) input.value = [...input.value].slice(0, 8).join('');
    });

    $('name-panel').addEventListener('submit', (event) => {
      event.preventDefault();
      input.blur(); // 키보드를 내린다
      globalThis.scrollTo(0, 0); // 키보드 때문에 밀린 화면을 되돌린다
      name = cleanName(input.value);
      tell('obake:name', { name });
      openStory(pickStory());
    });

    // ---- 이야기 ----

    function openStory(number) {
      story = STORIES.find((s) => s.번호 === number);
      play = createStory(story, name);
      tell('obake:story', { story: number, name });
      showPanel('story-panel');
      showPage();
    }

    function motionFor(page) {
      if (page.kind === 'start') return 'sway';
      if (page.kind === 'scene') return page.safe ? 'sway' : 'jump';
      if (page.kind === 'ending') return page.ending === '스스로 지켰다' ? 'sway' : 'grow';
      return page.ending === '스스로 지켰다' && story.묶음 !== '몸과 비밀' ? 'dance' : 'jump';
    }

    function buttonsFor(page) {
      if (page.choices.length) return page.choices.map(({ id, label }) => [label, () => choose(id)]);
      if (page.kind === 'ending') return [['다음', () => { play.next(); showPage(); }, true]];
      return [
        ['다시 읽기', () => openStory(story.번호)],
        ['다른 이야기', () => openStory(pickStory()), true],
        ['새로 그리기', newDrawing],
      ];
    }

    function choose(id) {
      play.choose(id);
      const path = play.path();
      const { ending } = play.page();
      tell('obake:choice', { story: story.번호, path });
      if (ending) tell('obake:ending', { story: story.번호, path, ending });
      showPage();
    }

    function newDrawing() {
      input.value = '';
      showMoves();
      onNewDrawing();
    }

    function showPage() {
      const page = play.page();
      shownAt = performance.now();
      $('story-title').textContent = page.title;
      $('story-ending').hidden = page.kind !== 'promise';
      $('story-ending').textContent = page.ending ?? '';

      $('story-text').replaceChildren(...page.lines.flatMap((line) => {
        const span = document.createElement('span');
        span.textContent = line;
        return [span, ' '];
      }));

      $('story-buttons').replaceChildren(...buttonsFor(page).map(([label, action, main]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        if (main) button.className = 'main';
        button.addEventListener('click', () => {
          if (performance.now() - shownAt >= TAP_REST) action();
        });
        return button;
      }));

      ghost.play(motionFor(page));
      readPage();
    }

    $('story-quit').addEventListener('click', showMoves);

    // ---- 음성과 자막 ----

    function readPage() {
      voice.stop();
      if (!voiceOn) return;
      const page = play.page();
      const items = [...$('story-text').children].map((e) => ({ text: toSpeech(e.textContent), element: e }));
      if (page.kind === 'promise') items.unshift({ text: page.ending, element: $('story-ending') });
      if (page.choices.length) {
        [...$('story-buttons').children].forEach((e, i) => {
          items.push({ text: `${['첫 번째', '두 번째'][i]}, ${toSpeech(e.textContent)}.`, element: e });
        });
      }
      voice.read(items);
    }

    $('voice').addEventListener('click', () => {
      const missing = !voice.available();
      $('voice-note').hidden = !missing;
      voiceOn = !voiceOn && !missing;
      $('voice').setAttribute('aria-pressed', String(voiceOn));
      $('voice').textContent = voiceOn ? '🔊 읽는 중' : '🔊 읽어 줘';
      readPage();
    });

    return { showMoves };
  }

  globalThis.StoryPlay = { create };
})();
