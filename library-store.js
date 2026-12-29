// 기기 안(IndexedDB)에 저장한다. 밖으로 보내지 않는다. 모든 함수는 Promise를 돌려준다.
//   obake: 오바케 기록,  state: 그리던 그림(draft)과 본 이야기 번호(seen)
(() => {
  const OPEN_LIMIT = 5000; // 이 시간 안에 안 열리면 실패로 본다
  let opening = null;

  function open() {
    opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('obake-ehon', 1);
      let late = false;
      const timer = setTimeout(() => {
        late = true;
        reject(new Error('저장소가 열리지 않는다'));
      }, OPEN_LIMIT);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('obake', { keyPath: 'id' });
        request.result.createObjectStore('state');
      };
      request.onsuccess = () => {
        clearTimeout(timer);
        const db = request.result;
        if (late) {
          db.close();
          return;
        }
        db.onclose = () => { opening = null; };
        db.onversionchange = () => { db.close(); opening = null; };
        resolve(db);
      };
      request.onerror = () => {
        clearTimeout(timer);
        reject(request.error);
      };
    });
    return opening;
  }

  async function attempt(store, mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const work = db.transaction(store, mode);
      const request = action(work.objectStore(store));
      work.oncomplete = () => resolve(request.result);
      work.onabort = work.onerror = () => reject(work.error ?? request.error);
    });
  }

  // 아이패드가 쉬는 동안 연결이 끊길 수 있어서, 실패하면 새로 열어 한 번 더 해 본다.
  async function run(...job) {
    try {
      return await attempt(...job);
    } catch (error) {
      if (error?.name === 'QuotaExceededError') throw error;
      opening = null;
      return attempt(...job);
    }
  }

  globalThis.LibraryStore = {
    all: () => run('obake', 'readonly', (s) => s.getAll()),
    get: (id) => run('obake', 'readonly', (s) => s.get(id)),
    put: (record) => run('obake', 'readwrite', (s) => s.put(record)),
    remove: (id) => run('obake', 'readwrite', (s) => s.delete(id)),
    getState: (key) => run('state', 'readonly', (s) => s.get(key)),
    putState: (key, value) => run('state', 'readwrite', (s) => s.put(value, key)),
    removeState: (key) => run('state', 'readwrite', (s) => s.delete(key)),
  };
})();
