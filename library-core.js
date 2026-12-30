// 도감의 규칙. 화면과 저장은 다루지 않는다. tests/library-core.test.js 로 확인한다.
(() => {
  // 오바케 하나의 기록. 그림(picture, scale)은 library.js가 붙인다.
  //   reading: 읽던 이야기 번호,  stories: 끝까지 읽은 이야기 [{ story, path, ending }]
  function newRecord(now) {
    const id = `${now}-${Math.random().toString(36).slice(2, 10)}`;
    return { id, createdAt: now, name: '', reading: null, stories: [] };
  }

  const newestFirst = (records) => [...records].sort((a, b) => b.createdAt - a.createdAt);

  // form: 날짜를 쓰는 모양
  function dateText(time, form = '{년}년 {월}월 {일}일') {
    const d = new Date(time);
    return form.replace('{년}', d.getFullYear()).replace('{월}', d.getMonth() + 1).replace('{일}', d.getDate());
  }

  // 같은 이야기를 같은 길로 다시 읽었으면 늘리지 않고 앞으로 옮긴다.
  function addFinished(list, done) {
    const key = (s) => `${s.story}:${s.path.join('')}`;
    return [done, ...list.filter((s) => key(s) !== key(done))];
  }

  function nextStep(record) {
    if (!record.name) return 'name';
    return record.reading || !record.stories.length ? 'story' : null;
  }

  // 다시 읽을 수 있는 이야기. story.js에서 빠진 이야기는 뺀다.
  function rereadable(record, stories) {
    return record.stories.flatMap(({ story: number, path }) => {
      const story = stories.find((s) => s.번호 === number);
      if (!story) return [];
      const { ending } = StoryCore.createStory(story, record.name, path).page();
      return ending ? [{ story: number, path, ending, title: story.제목 }] : [];
    });
  }

  // 본 이야기 번호. 다 봤으면 처음부터 다시 센다.
  function markSeen(seen, number, total) {
    if (seen.length >= total) return [number];
    return seen.includes(number) ? seen : [...seen, number];
  }

  const failureKind = (error) => (error?.name === 'QuotaExceededError' ? 'full' : 'error');

  globalThis.LibraryCore = {
    newRecord, newestFirst, dateText, addFinished, nextStep, rereadable, markSeen, failureKind,
  };
})();
