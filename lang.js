// 한국어와 일본어를 바꾼다. 고른 말은 이 기기에만 기억한다.
//   Lang.t('다음')            지금 말로 바꾼 글. 후리가나 표시 車(くるま)가 들어 있을 수 있다
//   Lang.put(element, 글)     글을 화면에 넣는다. 후리가나는 한자 위에 작게 보인다
//   Lang.plain(글)            후리가나를 뺀 글 (소리 내어 읽기, 이름표)
//   Lang.stories()            지금 말로 된 이야기
// index.html에서 data-t가 붙은 글은 저절로 바뀐다. 말이 바뀌면 lang:change 신호를 보낸다.
(() => {
  const KEY = 'obake-lang';
  const RUBY = /([一-鿿々]+)\(([ぁ-んー]+)\)/;
  const originals = new Map(); // data-t가 붙은 곳의 원래 한국어
  let now = 'ko';

  function load() {
    try {
      return localStorage.getItem(KEY) === 'ja' ? 'ja' : 'ko';
    } catch {
      return 'ko';
    }
  }

  function remember() {
    try {
      localStorage.setItem(KEY, now);
    } catch {
      // 기억하지 못해도 지금은 바뀐 말로 놀 수 있다
    }
  }

  const t = (text) => (now === 'ja' ? TEXT_JA[text] ?? text : text);
  const plain = (text) => text.replace(new RegExp(RUBY, 'g'), '$1');

  function put(element, text) {
    const parts = now === 'ja' ? text.split(RUBY) : [text]; // [글, 한자, 읽는 법, 글, …]
    element.replaceChildren();
    for (let i = 0; i < parts.length; i += 3) {
      if (parts[i]) element.append(parts[i]);
      if (i + 1 >= parts.length) break;
      const ruby = document.createElement('ruby');
      const small = document.createElement('rt');
      small.textContent = parts[i + 2];
      ruby.append(parts[i + 1], small);
      element.append(ruby);
    }
  }

  function apply() {
    document.documentElement.lang = now;
    document.title = plain(t('오바케 그림책'));
    document.querySelectorAll('[data-t]').forEach((element) => {
      if (!originals.has(element)) originals.set(element, element.innerHTML);
      const original = originals.get(element);
      if (now === 'ko') element.innerHTML = original;
      else put(element, t(original));
    });
    document.querySelectorAll('[data-label]').forEach((element) => {
      element.setAttribute('aria-label', plain(t(element.dataset.label)));
    });
    const button = document.getElementById('lang');
    button.textContent = now === 'ja' ? '한국어' : '日本語';
    button.lang = now === 'ja' ? 'ko' : 'ja';
  }

  function start() {
    now = load();
    apply();
    document.getElementById('lang').addEventListener('click', () => {
      now = now === 'ja' ? 'ko' : 'ja';
      remember();
      apply();
      document.dispatchEvent(new CustomEvent('lang:change'));
    });
  }

  globalThis.Lang = {
    start,
    refresh: apply,
    t,
    put,
    plain,
    current: () => now,
    stories: () => (now === 'ja' ? STORIES_JA : STORIES),
  };
})();
