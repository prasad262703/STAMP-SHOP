/* Google Drive बॅकअप. परवानगी फक्त या ॲपने बनवलेल्या फाईल्सपुरती (drive.file). */
window.Drive = (function () {
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const API = 'https://www.googleapis.com/drive/v3/files';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  let token = null, expires = 0, loading = null;
  const fail = (code, message) => Object.assign(new Error(message || code), { code });
  const ready = () => !!(window.google && google.accounts && google.accounts.oauth2);

  function load() {
    if (ready()) return Promise.resolve();
    if (!loading) loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { loading = null; s.remove(); reject(fail('offline')); };
      document.head.append(s);
    });
    return loading;
  }

  const connected = () => !!token && Date.now() < expires;

  /* बटण दाबल्याबरोबर बोलवावं, नाहीतर ब्राउझर Google ची खिडकी अडवतो */
  function connect(clientId) {
    if (connected()) return Promise.resolve();
    if (!clientId) return Promise.reject(fail('no_client'));
    if (!ready()) { load().catch(() => {}); return Promise.reject(fail('loading')); }
    return new Promise((resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: r => {
          if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return reject(fail('denied'));
          token = r.access_token;
          expires = Date.now() + (Number(r.expires_in) - 60) * 1000;
          resolve();
        },
        error_callback: e => reject(fail(e && e.type === 'popup_failed_to_open' ? 'popup' : 'denied'))
      });
      client.requestAccessToken({ prompt: '' });
    });
  }

  async function call(url, options) {
    if (!connected()) throw fail('expired');
    let res;
    try {
      res = await fetch(url, Object.assign({}, options, { headers: Object.assign({ Authorization: 'Bearer ' + token }, options && options.headers) }));
    } catch (e) { throw fail('offline'); }
    if (res.status === 401) { token = null; throw fail('expired'); }
    if (!res.ok) throw fail('drive', 'Drive ' + res.status);
    return res;
  }

  async function find(q) {
    const params = new URLSearchParams({ q: q + ' and trashed=false', orderBy: 'modifiedTime desc', pageSize: '30', fields: 'files(id,name,modifiedTime)' });
    return (await (await call(API + '?' + params)).json()).files || [];
  }

  async function backup(name, content) {
    const existing = await find("name='" + name + "'");
    if (existing.length) {
      await call(UPLOAD + '/' + encodeURIComponent(existing[0].id) + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: content });
      return;
    }
    const boundary = 'stampshop' + Date.now();
    const body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify({ name, mimeType: 'application/json' }) +
      '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + content + '\r\n--' + boundary + '--';
    await call(UPLOAD + '?uploadType=multipart', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body });
  }

  return {
    load, connect, connected, backup,
    list: () => find("name contains 'stamp-shop-backup'"),
    download: async id => (await call(API + '/' + encodeURIComponent(id) + '?alt=media')).json()
  };
})();
