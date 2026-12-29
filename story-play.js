// 이름 짓기와 이야기 화면. 오바케 무대는 그대로 두고 아래 판만 바꾼다.
// 다른 코드에 알리는 신호: obake:name, obake:story, obake:choice, obake:ending
(() => {
  const NAMES = ['콩콩이', '몽실이', '말랑이', '포실이', '동글이', '방울이', '보들이', '또롱이', '살랑이',
    '깜콩', '별콩', '솜솜', '뭉게', '찰떡', '까망'];
  const TAP_REST = 500; // 장이 바뀐 직후의 터치는 받지 않는다 (0.5초)

  const $ = (id) => document.getElementById(id);
  const PANELS = ['move-panel', 'name-panel', 'story-panel'];

  // onHome, onLibrary: 이야기 끝의 버튼을 눌렀을 때
  function create({ ghost, onHome, onLibrary }) {
    const { cleanName, createStory, createPicker, toSpeech } = StoryCore;
    const voice = Voice.create();
    const numbers = STORIES.map((s) => s.번호);
    let pickStory = createPicker(numbers);
    const pickName = createPicker(NAMES);
    const input = $('name-input');

    let name = '';
    let story = null;
    let play = null;
    let replaying = null; // 도감에서 다시 읽는 중이면 { story, path, onDone }
    let voiceOn = false;
    let shownAt = 0;

    const tell = (type, detail) => document.dispatchEvent(new CustomEvent(type, { detail }));

    function showPanel(id) {
      voice.stop();
      PANELS.forEach((p) => { $(p).hidden = p !== id; });
    }

    const showMoves = () => showPanel('move-panel');
    const showName = () => showPanel('name-panel');

    // ---- 이름 ----

    $('to-name').addEventListener('click', showName);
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
      replaying = null;
      story = STORIES.find((s) => s.번호 === number);
      play = createStory(story, name);
      tell('obake:story', { story: number, name });
      showPanel('story-panel');
      showPage();
    }

    // 도감: 읽던 이야기를 처음부터 연다. 없으면 새로 뽑는다.
    function start(savedName, number) {
      name = savedName;
      openStory(numbers.includes(number) ? number : pickStory());
    }

    // 도감: 전에 고른 길 그대로 다시 읽는다. 저장 신호는 보내지 않는다.
    function replay({ name: savedName, story: number, path, onDone }) {
      name = savedName;
      replaying = { story: number, path, onDone };
      story = STORIES.find((s) => s.번호 === number);
      play = createStory(story, name);
      showPanel('story-panel');
      showPage();
    }

    // 다시 읽을 때는 그때 고른 버튼만 보여 준다.
    function choicesOf(page) {
      if (!replaying) return page.choices;
      return page.choices.filter(({ id }) => id === replaying.path[play.path().length]);
    }

    function motionFor(page) {
      if (page.kind === 'start') return 'sway';
      if (page.kind === 'scene') return page.safe ? 'sway' : 'jump';
      if (page.kind === 'ending') return page.ending === '스스로 지켰다' ? 'sway' : 'grow';
      return page.ending === '스스로 지켰다' && story.묶음 !== '몸과 비밀' ? 'dance' : 'jump';
    }

    function buttonsFor(page) {
      if (page.choices.length) return choicesOf(page).map(({ id, label }) => [label, () => choose(id)]);
      if (page.kind === 'ending') return [['다음', () => { play.next(); showPage(); }, true]];
      if (replaying) return [['한 번 더 읽기', () => replay({ name, ...replaying })], ['도감으로', replaying.onDone, true]];
      return [
        ['다시 읽기', () => openStory(story.번호)],
        ['다른 이야기', () => openStory(pickStory()), true],
        ['도감 보기', onLibrary],
        ['처음으로', onHome],
      ];
    }

    function choose(id) {
      play.choose(id);
      if (replaying) {
        showPage();
        return;
      }
      const path = play.path();
      const { ending } = play.page();
      tell('obake:choice', { story: story.번호, path });
      if (ending) tell('obake:ending', { story: story.번호, path, ending });
      showPage();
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

    $('story-quit').addEventListener('click', () => (replaying ? replaying.onDone() : showMoves()));

    // ---- 음성과 자막 ----

    function readPage() {
      voice.stop();
      if (!voiceOn) return;
      const page = play.page();
      const items = [...$('story-text').children].map((e) => ({ text: toSpeech(e.textContent), element: e }));
      if (page.kind === 'promise') items.unshift({ text: page.ending, element: $('story-ending') });
      if (page.choices.length) {
        [...$('story-buttons').children].forEach((e, i) => {
          const order = replaying ? '' : `${['첫 번째', '두 번째'][i]}, `;
          items.push({ text: `${order}${toSpeech(e.textContent)}.`, element: e });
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

    return {
      showMoves,
      showName,
      start,
      replay,
      stop: voice.stop,
      setName: (saved) => { input.value = saved; },
      setSeen: (seen) => { pickStory = createPicker(numbers, Math.random, seen); },
    };
  }

  globalThis.StoryPlay = { create };
})();
