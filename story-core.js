// 이야기의 규칙: 이름과 조사, 이야기 길, 이야기 뽑기. 화면은 다루지 않는다.
(() => {
  const NAME_LENGTH = 8;
  const DEFAULT_NAME = '오바케';
  const DIGIT_HAS_FINAL = [true, true, false, true, false, false, true, true, true, false]; // 영 일 이 삼 …

  function cleanName(raw) {
    return [...raw.trim()].slice(0, NAME_LENGTH).join('').trim() || DEFAULT_NAME;
  }

  // 마지막 소리에 받침이 있는지. 영어와 ㅋㅋ 같은 글자는 받침이 없는 것으로 본다.
  function hasFinal(name) {
    const last = name.match(/[가-힣ㄱ-ㅣa-zA-Z0-9](?=[^가-힣ㄱ-ㅣa-zA-Z0-9]*$)/)?.[0];
    if (!last) return false;
    if (/[0-9]/.test(last)) return DIGIT_HAS_FINAL[last];
    return /[가-힣]/.test(last) && (last.charCodeAt(0) - 0xac00) % 28 > 0;
  }

  // {이름은/는} → 콩콩은, 보리는
  function fill(text, name) {
    const final = hasFinal(name);
    return text.replace(/\{이름(?:([^/}]+)\/([^}]+))?\}/g, (_, withFinal = '', without = '') =>
      name + (final ? withFinal : without));
  }

  // 한 줄에 여러 문장이 있으면 나눈다. 따옴표 안은 나누지 않는다.
  function splitLine(line) {
    const parts = [];
    let from = 0;
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') quoted = !quoted;
      if (!quoted && line[i] === ' ' && /[.?!]/.test(line[i - 1])) {
        parts.push(line.slice(from, i));
        from = i + 1;
      }
    }
    parts.push(line.slice(from));
    return parts;
  }

  // 화면의 글을 소리 내어 읽기 좋은 말로 바꾼다.
  function toSpeech(text) {
    return text
      .replace(/12:05를/g, '열두 시 오 분을')
      .replace(/12:00으로/g, '열두 시로')
      .replace(/\d+/g, (number) => ({ 112: '일일이', 119: '일일구' })[number] ?? number)
      .replace(/CCTV/g, '씨씨티비')
      .replace(/["“”'‘’]/g, '');
  }

  // path에 고른 선택(id)을 주면 그 자리에서 연다.
  function createStory(story, name, path = []) {
    const picked = []; // 고른 선택지
    let promised = false;

    const here = () => picked[picked.length - 1] ?? story;

    function choose(id) {
      const choice = here().선택?.find((c) => c.id === id);
      if (choice) picked.push(choice);
      return Boolean(choice);
    }

    function next() {
      if (here().결말) promised = true;
    }

    function page() {
      const now = here();
      const kind = promised ? 'promise' : now === story ? 'start' : now.결말 ? 'ending' : 'scene';
      const lines = promised ? story.약속 : now === story ? story.시작 : now.글;
      return {
        kind,
        title: story.제목,
        ending: now.결말,
        safe: now.안전,
        lines: lines.flatMap((line) => splitLine(fill(line, name))),
        choices: (now.선택 ?? []).map((c) => ({ id: c.id, label: fill(c.버튼, name) })),
      };
    }

    path.forEach(choose);
    return { choose, next, page, path: () => picked.map((c) => c.id) };
  }

  // 다 나올 때까지 같은 것이 나오지 않게 뽑는다. seen은 전에 이미 나온 것.
  function createPicker(ids, random = Math.random, seen = []) {
    let left = ids.filter((id) => !seen.includes(id));
    let last;
    return () => {
      if (!left.length) left = [...ids];
      const choices = left.length > 1 ? left.filter((id) => id !== last) : left;
      last = choices[Math.floor(random() * choices.length)];
      left = left.filter((id) => id !== last);
      return last;
    };
  }

  globalThis.StoryCore = { cleanName, fill, splitLine, toSpeech, createStory, createPicker };
})();
