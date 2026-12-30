// 첫 화면, 도감, 자동 저장. 규칙은 library-core.js, 기기 안에 저장하는 일은 library-store.js가 한다.
(() => {
  const $ = (id) => document.getElementById(id);
  const SCREENS = ['home-screen', 'draw-screen', 'done-screen', 'library-screen', 'obake-screen'];
  const Core = LibraryCore;
  const Store = LibraryStore;
  const { t, put } = Lang;

  // ghost, book: 그리기와 이야기에서 쓰는 오바케 무대와 이야기 화면
  // onDraw: [오바케 그리기]를 눌렀을 때 할 일
  function create({ ghost, book, onDraw }) {
    const bigGhost = Motion.create($('obake-ghost')); // 도감에서 하나를 골랐을 때의 무대
    const records = new Map(); // 앱을 켠 뒤에 그린 오바케
    const unsaved = new Map(); // 저장하지 못한 오바케
    let failure = null; // 'full' | 'error'
    let active = null; // 지금 이야기 화면에 있는 오바케
    let opened = null; // 도감에서 골라 보고 있는 오바케
    let seen = [];
    let urls = []; // 목록에서 쓰는 그림 주소
    let doneDraft = null; // 다 그렸지만 아직 저장을 확인하지 못한 그림의 오바케 id
    let visit = 0; // 늦게 도착한 목록이나 그림을 버린다

    function show(id) {
      visit++;
      if (id !== 'done-screen') {
        book.stop();
        ghost.stop();
      }
      SCREENS.forEach((s) => { $(s).hidden = s !== id; });
      if (id !== 'library-screen') {
        urls.forEach((url) => URL.revokeObjectURL(url));
        urls = [];
        $('cards').replaceChildren();
      }
    }

    // ---- 저장: 한 번에 하나씩 차례로 ----

    let queue = Promise.resolve();
    function inTurn(job) {
      const result = queue.then(job);
      queue = result.catch(() => {});
      return result;
    }

    // canvas: 아직 저장하지 못한 그림. 실패하면 남겨 두고 다음에 다시 바꿔 본다.
    async function write(record) {
      const { canvas, ...saved } = record;
      if (canvas) saved.picture = await toPng(canvas);
      await Store.put(saved);
      if (canvas && record.canvas === canvas) { // 그사이 새 그림으로 바뀌었으면 둔다
        record.picture = saved.picture;
        delete record.canvas;
      }
    }

    // 저장이 안 되어도 놀이는 멈추지 않는다. 이야기를 마치고 나갈 때 알려 준다.
    function save(record) {
      return inTurn(async () => {
        try {
          await write(record);
          unsaved.delete(record.id);
          if (doneDraft === record.id) {
            doneDraft = null;
            await Store.removeState('draft').catch(() => {}); // 도감에 들어갔으니 그리던 그림은 비운다
          }
          return true;
        } catch (error) {
          unsaved.set(record.id, record);
          failure = Core.failureKind(error);
          return false;
        }
      });
    }

    async function saveAgain() {
      await Promise.all([...unsaved.values()].map(save));
      return unsaved.size === 0;
    }

    // 그리던 그림. 실패해도 그리는 아이를 방해하지 않는다.
    function saveDraft(draft) {
      doneDraft = null;
      inTurn(() => Store.putState('draft', draft)).catch(() => {});
    }

    function toPng(canvas) {
      return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob.arrayBuffer()) : reject(new Error('그림을 만들지 못했다'))), 'image/png');
      });
    }

    // 「다 했어!」: 도감에 넣고 id를 돌려준다. 전에 넣은 오바케면 그림만 바꾼다.
    function addDrawing(id, canvas, scale) {
      const record = records.get(id) ?? Core.newRecord(Date.now());
      records.set(record.id, record);
      record.canvas = canvas;
      record.scale = scale;
      active = record;
      $('back').hidden = false;
      book.setName(record.name);
      show('done-screen');
      doneDraft = record.id;
      save(record);
      navigator.storage?.persist?.().catch(() => {}); // 지우지 말아 달라고 부탁한다
      return record.id;
    }

    // 앱을 껐다 켰을 때 그리던 그림을 돌려준다.
    async function loadDraft() {
      try {
        const draft = await Store.getState('draft');
        const record = draft?.id && await Store.get(draft.id);
        if (record) records.set(record.id, record);
        return draft;
      } catch {
        return undefined;
      }
    }

    inTurn(() => Store.getState('seen')).then((saved) => {
      if (!saved) return;
      seen = saved;
      book.setSeen(seen);
    }).catch(() => {});

    // ---- 이야기에서 오는 신호 ----

    document.addEventListener('obake:name', ({ detail }) => {
      active.name = detail.name;
    });
    document.addEventListener('obake:story', ({ detail }) => {
      active.reading = detail.story;
      save(active);
      inTurn(() => {
        seen = Core.markSeen(seen, detail.story, STORIES.length);
        return Store.putState('seen', seen);
      }).catch(() => {});
    });
    document.addEventListener('obake:ending', ({ detail: { story, path, ending } }) => {
      active.reading = null;
      active.stories = Core.addFinished(active.stories, { story, path, ending });
      save(active);
    });

    // ---- 물어보는 창 ----

    function ask(text, buttons) {
      put($('ask-text'), t(text));
      $('ask-buttons').replaceChildren(...buttons.map(([label, action, main]) => {
        const button = document.createElement('button');
        button.type = 'button';
        put(button, t(label));
        if (main) button.className = 'main';
        button.addEventListener('click', () => {
          $('ask').hidden = true;
          action();
        });
        return button;
      }));
      $('ask').hidden = false;
    }

    // 저장하지 못한 오바케가 있으면 알린다.
    async function checkSaved() {
      const mine = visit;
      await queue;
      if (mine !== visit || !unsaved.size || !$('ask').hidden) return;
      const again = ['다시 해 보기', async () => {
        const saved = await saveAgain();
        if (mine !== visit) return; // 그사이 다른 화면으로 갔다
        if (!saved) {
          checkSaved();
          return;
        }
        if (!$('library-screen').hidden) openList();
        ask('이제 도감에 들어갔어!', [['좋아!', () => {}, true]]);
      }];
      if (failure === 'full') {
        ask('도감이 꽉 찼어. 엄마를 불러 줘!', [again, ['도감 보기', openList, true]]);
      } else {
        ask('이번 오바케는 도감에 못 넣었어.', [['처음으로', () => show('home-screen')], [...again, true]]);
      }
    }

    // ---- 첫 화면 ----

    function goHome() {
      show('home-screen');
      checkSaved();
    }

    $('go-draw').addEventListener('click', () => {
      show('draw-screen');
      onDraw();
    });
    $('go-library').addEventListener('click', () => {
      show('library-screen');
      $('cards').scrollTop = 0; // 하나 보고 돌아올 때는 보던 자리를 지킨다
      openList();
    });
    $('done-home').addEventListener('click', goHome);

    // ---- 도감 목록 ----

    function pictureUrl(record) {
      const url = URL.createObjectURL(new Blob([record.picture], { type: 'image/png' }));
      urls.push(url);
      return url;
    }

    function card(record) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'card';
      const image = document.createElement('img');
      image.loading = 'lazy';
      image.alt = '';
      image.draggable = false;
      image.src = pictureUrl(record);
      const name = document.createElement('span');
      if (record.name) name.textContent = record.name;
      else put(name.appendChild(document.createElement('b')), t('이름을 지어 줘'));
      button.append(image, name);
      button.addEventListener('click', () => openObake(record));
      return button;
    }

    function note(text, label, action) {
      $('library-note').hidden = !text;
      put($('library-note-text'), t(text));
      put($('library-note-button'), t(label));
      $('library-note-button').hidden = !label;
      $('library-note-button').onclick = action;
    }

    async function openList() {
      show('library-screen');
      const mine = visit;
      note('도감을 여는 중이야.', '');
      try {
        await queue; // 방금 한 저장이 끝난 뒤에 읽는다
        const list = Core.newestFirst(await Store.all());
        if (mine !== visit) return;
        if (list.length) note('', '');
        else note('아직 오바케가 없어. 하나 그려 볼까?', '오바케 그리기', () => $('go-draw').click());
        $('cards').replaceChildren(...list.map(card));
      } catch {
        if (mine === visit) note('도감을 못 열었어.', '다시 해 보기', openList);
      }
    }

    $('library-home').addEventListener('click', goHome);

    // ---- 오바케 하나 ----

    async function toCanvas(record) {
      const url = URL.createObjectURL(new Blob([record.picture], { type: 'image/png' }));
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        return canvas;
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    async function openObake(record) {
      const mine = ++visit;
      let canvas;
      try {
        canvas = await toCanvas(record);
      } catch {
        if (mine === visit) ask('이 그림을 못 열었어.', [['도감으로', () => {}, true]]);
        return;
      }
      if (mine !== visit) return;
      // 앱을 켠 뒤에 그린 오바케는 같은 기록을 이어 쓴다. 따로 쓰면 서로 덮어쓴다.
      record = records.get(record.id) ?? record;
      records.set(record.id, record);
      opened = { record, canvas };
      show('obake-screen');
      if (record.name) $('obake-name').textContent = record.name;
      else put($('obake-name'), t('아직 이름이 없어'));
      $('obake-date').textContent = Core.dateText(record.createdAt, t('{년}년 {월}월 {일}일'));

      const stories = Core.rereadable(record, Lang.stories());
      const next = Core.nextStep({ ...record, stories });
      $('obake-next').hidden = !next;
      put($('obake-next'), t(next === 'name' ? '이름 짓기' : '이야기 읽기'));

      $('reread-title').hidden = stories.length < 2;
      $('reread').hidden = !stories.length;
      $('reread').scrollTop = 0;
      $('reread').replaceChildren(...stories.map((story) => {
        const button = document.createElement('button');
        button.type = 'button';
        const label = document.createElement('b');
        put(label, (stories.length < 2 ? t('다시 읽기: ') : '') + story.title);
        const ending = document.createElement('span');
        put(ending, t(story.ending));
        button.append(label, ending);
        button.addEventListener('click', () => {
          toStage();
          book.replay({ name: record.name, story: story.story, path: story.path, onDone: () => openObake(record) });
        });
        return button;
      }));
      bigGhost.show(canvas, record.scale);
    }

    // 고른 오바케를 이야기 무대에 올린다. 원래 획은 없으므로 [계속 그리기]는 숨긴다.
    function toStage() {
      active = opened.record;
      bigGhost.stop();
      show('done-screen');
      $('back').hidden = true;
      book.setName(active.name);
      book.showMoves();
      ghost.show(opened.canvas, active.scale);
    }

    $('obake-next').addEventListener('click', () => {
      const next = Core.nextStep(opened.record);
      toStage();
      if (next === 'name') book.showName();
      else book.start(active.name, active.reading);
    });

    $('obake-back').addEventListener('click', openList);

    $('obake-remove').addEventListener('click', () => {
      ask('정말 지울까? 지우면 다시 못 봐.', [
        ['지울래', () => remove(opened.record)],
        ['그대로 둘래', () => {}, true],
      ]);
    });

    async function remove(record) {
      show('library-screen'); // 지우는 동안 이 오바케의 다른 버튼을 누를 수 없게 먼저 나간다
      note('지우는 중이야.', '');
      const mine = visit;
      try {
        await inTurn(() => Store.remove(record.id));
      } catch {
        if (mine === visit) openList();
        ask('못 지웠어. 오바케는 그대로 있어.', [['알았어', () => {}, true]]);
        return;
      }
      records.delete(record.id);
      unsaved.delete(record.id);
      await saveAgain(); // 자리가 생겼으니 못 넣은 오바케를 다시 넣어 본다
      if (mine === visit) openList();
    }

    // 이야기 끝에서 [도감 보기]를 눌렀을 때
    function leaveToList() {
      openList();
      checkSaved();
    }

    return { addDrawing, saveDraft, loadDraft, goHome, leaveToList };
  }

  globalThis.Library = { create };
})();
