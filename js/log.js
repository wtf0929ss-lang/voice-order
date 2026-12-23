/* 測試紀錄：存在這台裝置的瀏覽器（localStorage），不含錄音，不會上傳。 */
(function (root) {
  const KEY = 'voice-order-log-v1', COND = 'voice-order-conditions-v1', MAX = 2000;
  let memory = [], memoryCond = {}; // localStorage 無法使用時的備援
  const read = (k, fallback) => { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : fallback; } catch (e) { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 改用記憶體 */ } };

  const log = {
    KEY,
    all: () => read(KEY, memory),
    save(list) { memory = list.slice(-MAX); write(KEY, memory); },
    add(entry) {
      const e = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, time: new Date().toISOString(), ...log.conditions(), ...entry };
      log.save([...log.all(), e]);
      return e.id;
    },
    update(id, patch) { log.save(log.all().map((e) => (e.id === id ? { ...e, ...patch } : e))); },
    clear() { log.save([]); },
    conditions: () => read(COND, memoryCond),
    setConditions(c) { memoryCond = c; write(COND, c); },
  };
  root.VO = root.VO || {};
  root.VO.log = log;
})(globalThis);
