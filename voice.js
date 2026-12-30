// 기기에 들어 있는 목소리(한국어, 일본어)로 문장을 차례로 읽는다. 글을 밖으로 보내지 않는다.
//   const voice = Voice.create();
//   voice.read([{ text, element }]);   읽는 동안 element에 reading 클래스를 붙인다
//   voice.stop();
//   voice.available();   지금 고른 말의 목소리가 있는지
(() => {
  const synth = globalThis.speechSynthesis;

  // 고른 말의 목소리
  function voices() {
    const lang = Lang.current();
    return (synth?.getVoices() ?? []).filter((v) => v.lang.slice(0, 2).toLowerCase() === lang);
  }

  // 인터넷을 쓰는 목소리는 쓰지 않는다. 아이패드에서는 한국어 '유나', 일본어 'Kyoko'를 먼저 고른다.
  function choose() {
    const local = voices().filter((v) => v.localService);
    const score = (v) => (/yuna|유나|kyoko/i.test(v.name + v.voiceURI) ? 2 : 0)
      + (/premium|enhanced|고품질|향상|プレミアム|拡張/i.test(v.name + v.voiceURI) ? 1 : 0);
    return local.sort((a, b) => score(b) - score(a))[0];
  }

  function create() {
    let turn = 0; // stop 뒤에 늦게 도착한 신호를 버린다
    let lit = null;
    let speaking = null; // 읽는 도중 지워지지 않게 붙잡아 둔다

    function light(element) {
      lit?.classList.remove('reading');
      lit = element;
      lit?.classList.add('reading');
    }

    function stop() {
      turn++;
      light(null);
      speaking = null;
      if (synth?.speaking || synth?.pending) synth.cancel();
    }

    function read(items) {
      stop();
      const mine = turn;
      const voice = choose();
      if (!voice) return;
      const say = (i) => {
        if (mine !== turn) return;
        if (i >= items.length) {
          light(null);
          return;
        }
        const { text, element } = items[i];
        speaking = new SpeechSynthesisUtterance(text);
        speaking.voice = voice;
        speaking.lang = voice.lang;
        speaking.rate = 0.95;
        speaking.onend = () => say(i + 1);
        speaking.onerror = () => { if (mine === turn) light(null); };
        light(element);
        synth.speak(speaking);
      };
      say(0);
    }

    synth?.getVoices(); // 목소리 목록을 미리 불러 둔다
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
    globalThis.addEventListener('pagehide', stop);

    return { read, stop, available: () => Boolean(choose()) };
  }

  globalThis.Voice = { create };
})();
