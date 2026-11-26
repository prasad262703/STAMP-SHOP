/* या उपकरणावरचा डेटाबेस (IndexedDB). ॲप अपडेट झालं तरी हा डेटा बदलत नाही. */
window.LocalDB = (function () {
  const empty = () => ({ items: {}, orders: {}, settings: {} });
  const listeners = [];
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('stamp-shop') : null;
  let opening = null;

  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      const req = indexedDB.open('stamp-shop', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { opening = null; reject(req.error); };
    });
    return opening;
  }

  /* एकाच व्यवहारात वाचून लिहिणे, म्हणजे दोन खिडक्या एकमेकांची नोंद पुसत नाहीत */
  async function transact(mode, work) {
    const idb = await open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('kv', mode);
      const store = tx.objectStore('kv');
      const got = {};
      let result, failure;
      let left = 3;
      ['state', 'meta', 'undo'].forEach(key => {
        const r = store.get(key);
        r.onsuccess = () => {
          got[key] = r.result;
          if (--left) return;
          try {
            result = work({ state: got.state || empty(), meta: got.meta || {}, undo: got.undo || null }, (k, v) => store.put(v, k));
          } catch (e) { failure = e; tx.abort(); }
        };
      });
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => reject(failure || tx.error);
    });
  }

  const read = () => transact('readonly', d => d);

  async function emit() {
    const d = await read();
    listeners.forEach(l => l.fn(d));
  }
  async function committed() {
    if (channel) channel.postMessage('changed');
    await emit();
  }
  if (channel) channel.onmessage = () => emit();

  async function mutate(change) {
    await transact('readwrite', (d, put) => {
      change(d.state);
      put('state', d.state);
      d.meta.changedAt = Date.now();
      put('meta', d.meta);
    });
    await committed();
  }

  function listen(fn, error) {
    const l = { fn };
    listeners.push(l);
    read().then(fn, error);
  }

  function newId() {
    const b = crypto.getRandomValues(new Uint8Array(12));
    return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  }

  function docRef(col, id) {
    return {
      id,
      set: data => mutate(s => { s[col][id] = Object.assign({}, data); }),
      update: data => mutate(s => {
        if (!s[col][id]) throw Object.assign(new Error('missing'), { code: 'missing' });
        s[col][id] = Object.assign({}, s[col][id], data);
      }),
      delete: () => mutate(s => { delete s[col][id]; }),
      onSnapshot: (next, error) => listen(d => {
        const v = d.state[col][id];
        next({ exists: !!v, data: () => v });
      }, error)
    };
  }

  function query(col, order) {
    return {
      doc: id => docRef(col, id || newId()),
      orderBy: (field, dir) => query(col, { field, dir }),
      onSnapshot: (next, error) => listen(d => {
        const docs = Object.entries(d.state[col]).map(([id, v]) => ({ id, data: () => v }));
        if (order) docs.sort((a, b) => (a.data()[order.field] - b.data()[order.field]) * (order.dir === 'desc' ? -1 : 1));
        next({ docs });
      }, error)
    };
  }

  /* बाहेरून आलेली बॅकअप फाईल तपासणे */
  function validate(file) {
    const bad = () => { throw Object.assign(new Error('invalid backup'), { code: 'bad_backup' }); };
    const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
    if (!isObj(file) || file.app !== 'stamp-shop' || file.format !== 1 || !isObj(file.data)) bad();
    const str = (v, max) => { if (v === undefined || v === null) return ''; if (typeof v !== 'string' || v.length > max) bad(); return v; };
    const num = v => { const n = Number(v || 0); if (!Number.isFinite(n) || n < 0) bad(); return n; };
    const date = v => { const s = str(v, 10); if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) bad(); return s; };
    const each = (src, map) => {
      if (!isObj(src)) bad();
      const out = {};
      for (const id of Object.keys(src)) {
        if (!/^[A-Za-z0-9_-]{1,100}$/.test(id) || id in {} || id === 'prototype' || !isObj(src[id])) bad();
        out[id] = map(src[id]);
      }
      return out;
    };
    const shop = isObj(file.data.settings) && file.data.settings.shop;
    return {
      items: each(file.data.items, v => ({ name: str(v.name, 200), unit: str(v.unit, 40), qty: num(v.qty), min: num(v.min) })),
      orders: each(file.data.orders, v => {
        const status = num(v.status);
        if (!Number.isInteger(status) || status > 4) bad();
        return { no: num(v.no), created: date(v.created), customer: str(v.customer, 200), phone: str(v.phone, 20), type: str(v.type, 80), size: str(v.size, 80), qty: num(v.qty), text: str(v.text, 2000), total: num(v.total), paid: num(v.paid), due: date(v.due), status };
      }),
      settings: shop ? { shop: { name: str(shop.name, 200), address: str(shop.address, 400), phone: str(shop.phone, 40), gstin: str(shop.gstin, 15), rate: num(shop.rate) } } : {}
    };
  }

  const wrap = state => ({ app: 'stamp-shop', format: 1, exportedAt: new Date().toISOString(), data: state });

  return {
    collection: col => query(col),
    doc: path => { const [col, id] = path.split('/'); return docRef(col, id); },
    watch: listen,
    validate,
    async exportData() { return wrap((await read()).state); },
    async info() { const d = await read(); return { meta: d.meta, hasUndo: !!d.undo }; },
    async setMeta(patch) {
      await transact('readwrite', (d, put) => put('meta', Object.assign(d.meta, patch)));
      await committed();
    },
    /* आणलेली माहिती सध्याची माहिती बदलते; आधीची माहिती "undo" मध्ये राहते */
    async importData(file) {
      const next = validate(file);
      await transact('readwrite', (d, put) => {
        put('undo', d.state);
        put('state', next);
        put('meta', Object.assign(d.meta, { changedAt: Date.now() }));
      });
      await committed();
    },
    async undoImport() {
      await transact('readwrite', (d, put) => {
        if (!d.undo) return;
        put('state', d.undo);
        put('undo', d.state);
        put('meta', Object.assign(d.meta, { changedAt: Date.now() }));
      });
      await committed();
    }
  };
})();
