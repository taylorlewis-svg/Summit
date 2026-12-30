{
  /* Summit (formerly Caliber): personal calorie and nutrient tracker.
     Data lives on this device (localStorage key 'summit', read from 'caliber' if missing); Setup > Backup saves a copy.
     Optional sign-in syncs it through Supabase (see README).
     For each version: bump VER, add a PATCH entry and bump the cache name in sw.js. */
  const VER = '0.6';
  const PATCH = [
    ['0.6', 'Accounts: sign in to use Summit on your phone and computer with the same logs and recipes. Darker Pine green. Macro bars are the same in every theme: green protein, blue carbs, purple fat.'],
    ['0.5', 'Body weight: log weigh-ins, see your trend, set a goal weight, and let your calorie goal update itself as your weight changes. Bolder themes. Favorite stars stay visible on long food names. Brand search falls back to Open Food Facts when USDA is down.'],
    ['0.4', 'Favorites: star any food, recipe or meal and find it under Favorites when logging. Calorie goal calculator in Setup. Add-food screen sits a little lower.'],
    ['0.3', 'Caliber is now Summit, with a new trail arch logo.'],
    ['0.2', 'Cook this: log a recipe the way you actually made it, as a dated batch. Six themes (Pine is the new default). Protein, carbs and fat up top. Test key button and clearer search errors. Ridgeline logo.'],
    ['0.1', 'First build: Today log by meal, food search (USDA), barcode scanning (USDA + Open Food Facts), custom foods, recipes, saved meals, month history and goals.']
  ];
  const LATER = ['Adaptive calorie goal that learns your real maintenance from your logs'];

  /* ---------- helpers ---------- */
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const pad = n => String(n).padStart(2, '0');
  const ds = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const pd = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
  const addD = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ds(d); };
  const today = () => ds(new Date());
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const WDL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const fdate = s => { const d = pd(s); return WD[d.getDay()] + ', ' + MON[d.getMonth()].slice(0, 3) + ' ' + d.getDate(); };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clone = o => JSON.parse(JSON.stringify(o));
  const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0; };
  const r0 = n => Math.round(n || 0);
  const r1 = n => { const v = Math.round((n || 0) * 10) / 10; return Number.isInteger(v) ? String(v) : v.toFixed(1); };
  const fint = n => r0(n).toLocaleString('en-US');
  const fq = q => r1(q).replace(/\.0$/, '');
  const title = s => String(s || '').toLowerCase().replace(/(^|[\s(\/-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

  /* ---------- nutrients ---------- */
  // [key, label, unit, daily value (FDA), sub-row of]
  const NUT = [
    ['kcal', 'Calories', 'kcal', 0],
    ['fat', 'Fat', 'g', 78],
    ['sat', 'Saturated fat', 'g', 20, 'fat'],
    ['chol', 'Cholesterol', 'mg', 300],
    ['na', 'Sodium', 'mg', 2300],
    ['carb', 'Carbs', 'g', 275],
    ['fib', 'Fiber', 'g', 28, 'carb'],
    ['sug', 'Sugar', 'g', 50, 'carb'],
    ['pro', 'Protein', 'g', 50],
    ['vd', 'Vitamin D', 'µg', 20],
    ['ca', 'Calcium', 'mg', 1300],
    ['fe', 'Iron', 'mg', 18],
    ['k', 'Potassium', 'mg', 4700],
    ['mg', 'Magnesium', 'mg', 420],
    ['zn', 'Zinc', 'mg', 11],
    ['va', 'Vitamin A', 'µg', 900],
    ['vc', 'Vitamin C', 'mg', 90],
    ['b12', 'Vitamin B12', 'µg', 2.4]
  ];
  const NK = NUT.map(n => n[0]);
  const NL = Object.fromEntries(NUT.map(n => [n[0], n]));
  const zeroN = () => Object.fromEntries(NK.map(k => [k, 0]));
  const addN = (a, b, m = 1) => { for (const k of NK) a[k] = (a[k] || 0) + (b?.[k] || 0) * m; return a; };
  const scaleN = (n, m) => addN(zeroN(), n, m);
  const MAC = [['pro', 'Protein', 4], ['carb', 'Carbs', 4], ['fat', 'Fat', 9]];

  // USDA FoodData Central nutrient ids -> our keys (factor converts to our unit)
  const USDA = {
    1008: ['kcal', 1], 2047: ['kcal', 1, 1], 2048: ['kcal', 1, 1], 1003: ['pro', 1], 1004: ['fat', 1], 1005: ['carb', 1], 1079: ['fib', 1],
    2000: ['sug', 1], 1063: ['sug', 1, 1], 1258: ['sat', 1], 1253: ['chol', 1], 1093: ['na', 1], 1092: ['k', 1], 1087: ['ca', 1],
    1089: ['fe', 1], 1090: ['mg', 1], 1095: ['zn', 1], 1106: ['va', 1], 1162: ['vc', 1], 1114: ['vd', 1], 1110: ['vd', 0.025, 1], 1178: ['b12', 1]
  };
  // Open Food Facts *_100g fields are in grams for most nutrients
  const OFF = {
    'energy-kcal': ['kcal', 1], proteins: ['pro', 1], carbohydrates: ['carb', 1], fat: ['fat', 1], fiber: ['fib', 1], sugars: ['sug', 1],
    'saturated-fat': ['sat', 1], cholesterol: ['chol', 1000], sodium: ['na', 1000], potassium: ['k', 1000], calcium: ['ca', 1000],
    iron: ['fe', 1000], magnesium: ['mg', 1000], zinc: ['zn', 1000], 'vitamin-a': ['va', 1e6], 'vitamin-c': ['vc', 1000],
    'vitamin-d': ['vd', 1e6], 'vitamin-b12': ['b12', 1e6]
  };

  const SLOTS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snacks', 'Snacks']];
  const SLN = Object.fromEntries(SLOTS);

  /* ---------- state ---------- */
  const KEY = 'summit';
  const fresh = () => ({
    v: 1,
    settings: { kcal: 2000, mode: 'pct', pct: { pro: 30, carb: 40, fat: 30 }, g: { pro: 150, carb: 200, fat: 67 }, fib: 28, key: '', theme: 'pine', prof: { units: 'us', sex: '', age: '', ft: '', inch: '', cm: '', wt: '', act: 1.375, goal: 'lose', rate: 1 },
      wgoal: { target: '', auto: true } },
    batches: {},
    foods: {}, recipes: {}, meals: {}, log: {}, favs: {}, weights: {}
  });
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem('caliber')) || fresh(); } catch (e) { S = fresh(); }
  function norm(st) {
    const f = fresh();
    st.settings = Object.assign(f.settings, st.settings || {});
    st.settings.prof = Object.assign(fresh().settings.prof, st.settings.prof || {});
    st.settings.wgoal = Object.assign(fresh().settings.wgoal, st.settings.wgoal || {});
    for (const k of ['foods', 'recipes', 'meals', 'batches', 'log', 'favs', 'weights']) st[k] = st[k] || {};
    return st;
  }
  norm(S);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save. Phone storage may be full.'); } scheduleSync(); };

  /* ---------- accounts & sync (Supabase) ---------- */
  // Each person signs in with email + password. Their data is one row in summit_data, readable only by them (row level security).
  // Sync merges per item (each food, recipe, meal, batch, logged day, weigh-in, plus settings): the newest edit of each item wins.
  const SB_URL = 'https://jpvhvlgkubwjhfcqupdh.supabase.co', SB_KEY = 'sb_publishable_1PDSvEnuTuaPfrqAYWcDnQ_l9WyyiCY'; // project URL + publishable key (safe to be public; access is controlled by row level security)
  const AK = 'summit_auth', MK = 'summit_sync', COLS = ['foods', 'recipes', 'meals', 'batches', 'log', 'favs', 'weights'];
  const jget = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const jset = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let AU = jget(AK), M = jget(MK), SY = { st: '', at: 0, err: '' }, syncP = null, syncAgain = false, syncT = null;
  const hsh = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) | 0; return h; };
  function units(st) {
    const o = { settings: st.settings };
    for (const c of COLS) for (const id in st[c]) o[c + ':' + id] = st[c][id];
    return o;
  }
  // record which items changed since the last look (first look: everything counts as old, so the account's copy wins ties)
  function stamp() {
    const u = units(S), now = Date.now(), first = !M;
    if (first) M = { mt: {}, h: {} };
    let ch = false;
    for (const k in u) { const h = hsh(JSON.stringify(u[k])); if (M.h[k] !== h) { M.h[k] = h; M.mt[k] = first ? 0 : now; ch = true; } }
    for (const k in M.h) if (!(k in u)) { delete M.h[k]; M.mt[k] = now; ch = true; }
    if (ch || first) jset(MK, M);
  }
  function mergeIn(R) {
    stamp();
    const lu = units(S), ru = (R && R.u) || {}, rmt = (R && R.mt) || {}, out = {}, mt = {};
    let push = false, changed = false;
    const keys = new Set([...Object.keys(lu), ...Object.keys(ru), ...Object.keys(M.mt), ...Object.keys(rmt)]);
    for (const k of keys) {
      const lt = k in M.mt ? M.mt[k] : -1, rt = k in rmt ? rmt[k] : -1;
      const useR = rt > lt || (rt === lt && k in ru);
      const lj = k in lu ? JSON.stringify(lu[k]) : null, rj = k in ru ? JSON.stringify(ru[k]) : null;
      mt[k] = useR ? rt : lt;
      if (useR) { if (rj !== null) out[k] = ru[k]; if (lj !== rj) changed = true; }
      else { if (lj !== null) out[k] = lu[k]; if (lj !== rj || lt !== rt) push = true; }
    }
    if (changed) {
      const n = fresh();
      n.settings = out.settings || S.settings;
      for (const k in out) if (k !== 'settings') { const i = k.indexOf(':'), c = k.slice(0, i); if (n[c]) n[c][k.slice(i + 1)] = out[k]; }
      S = norm(n);
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
    }
    M.mt = mt; M.h = {};
    const u2 = units(S);
    for (const k in u2) M.h[k] = hsh(JSON.stringify(u2[k]));
    jset(MK, M);
    return { push, changed };
  }
  async function authCall(path, body, tok) {
    const r = await fetch(SB_URL + '/auth/v1/' + path, { method: tok && !body ? 'GET' : (path === 'user' ? 'PUT' : 'POST'), headers: Object.assign({ apikey: SB_KEY, 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.msg || j.error_description || j.message || ('Error ' + r.status)); e.status = r.status; throw e; }
    return j;
  }
  function jwtUser(t) { try { const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return { id: p.sub, email: p.email || '' }; } catch (e) { return null; } }
  function setAuth(j) {
    const user = j.user ? { id: j.user.id, email: j.user.email } : jwtUser(j.access_token);
    AU = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: +j.expires_at || Math.floor(Date.now() / 1000) + (+j.expires_in || 3600), user };
    jset(AK, AU);
  }
  async function token() {
    if (AU.expires_at * 1000 - 60000 > Date.now()) return AU.access_token;
    try { setAuth(await authCall('token?grant_type=refresh_token', { refresh_token: AU.refresh_token })); }
    catch (e) { if (e.status >= 400 && e.status < 500) { AU = null; jset(AK, null); throw new Error('Signed out. Sign in again to keep syncing.'); } throw e; }
    return AU.access_token;
  }
  async function rest(path, opt, tok) {
    const r = await fetch(SB_URL + '/rest/v1/' + path, Object.assign({}, opt, { headers: Object.assign({ apikey: SB_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, (opt && opt.headers) || {}) }));
    const j = await r.json().catch(() => null);
    if (!r.ok) { const e = new Error((j && (j.message || j.hint)) || ('Error ' + r.status)); e.status = r.status; throw e; }
    return j;
  }
  const syncOn = () => !!(SB_URL && AU);
  function scheduleSync(ms) { if (!syncOn()) return; clearTimeout(syncT); syncT = setTimeout(sync, ms == null ? 1500 : ms); }
  function sync() {
    if (!syncOn()) return Promise.resolve(false);
    if (syncP) { syncAgain = true; return syncP; }
    clearTimeout(syncT);
    SY.st = 'busy'; showSync();
    syncP = (async () => {
      let ok = false;
      try {
        for (let tries = 0; tries < 4 && !ok; tries++) {
          stamp();
          const tok = await token();
          const rows = await rest('summit_data?select=data,updated_at', { method: 'GET' }, tok);
          const row = rows && rows[0];
          const { push, changed } = mergeIn(row ? row.data : null);
          if (changed) refreshView();
          if (!push && row) { ok = true; break; }
          const body = { data: { u: units(S), mt: M.mt }, updated_at: new Date().toISOString() };
          if (row) {
            // only overwrite the copy we just read; if another device saved in between, read again and merge
            const res = await rest('summit_data?user_id=eq.' + AU.user.id + '&updated_at=eq.' + encodeURIComponent(row.updated_at), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(body) }, tok);
            ok = !!(res && res.length);
          } else {
            try { await rest('summit_data', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(Object.assign({ user_id: AU.user.id }, body)) }, tok); ok = true; }
            catch (e) { if (e.status !== 409) throw e; }
          }
        }
        SY = ok ? { st: 'ok', at: Date.now(), err: '' } : { st: 'err', at: SY.at, err: 'Another device kept saving at the same time. Will try again.' };
      } catch (e) {
        SY = { st: 'err', at: SY.at, err: navigator.onLine === false ? 'Offline. Changes will sync when you are back online.' : e.message };
      }
      syncP = null; showSync();
      if (syncAgain) { syncAgain = false; scheduleSync(300); }
      return ok;
    })();
    return syncP;
  }
  function refreshView() {
    applyTheme();
    const a = document.activeElement;
    if ($('#sheetWrap').classList.contains('on') || (a && /INPUT|SELECT|TEXTAREA/.test(a.tagName))) { needRender = true; return; }
    render();
  }
  let needRender = false;
  function ago(t) { const s = (Date.now() - t) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' hr ago' : new Date(t).toLocaleDateString(); }
  function syncLine() {
    if (SY.st === 'busy') return '<span class="spin"></span>Syncing…';
    if (SY.st === 'err') return `<span style="color:var(--over)">${esc(SY.err)}</span>`;
    if (SY.st === 'ok') return 'Synced ' + ago(SY.at) + '.';
    return 'Ready to sync.';
  }
  function showSync() { const el = $('#syncSt'); if (el) el.innerHTML = syncLine(); if (!AU && tab === 'setup' && el) render(); }
  function vAccount() {
    if (!SB_URL) return `<h2>Account</h2><div class="card"><p class="sm mute">Syncing between devices isn't switched on yet.</p></div>`;
    if (AU) return `<h2>Account</h2><div class="card"><p class="sm">Signed in as <b>${esc((AU.user && AU.user.email) || '')}</b></p><p class="sm mute" id="syncSt">${syncLine()}</p><p class="hint">Your logs, foods, recipes, meals, weigh-ins and settings sync to every device you sign in on. Only you can see them.</p><div class="grid2"><button class="btn" data-act="syncNow">Sync now</button><button class="btn" data-act="signOut">Sign out</button></div></div>`;
    return `<h2>Account</h2><div class="card"><p class="hint" style="margin-top:0">Sign in to use Summit on your phone and computer with the same logs and recipes. Each account only sees its own data.</p>
      <label class="f"><span>Email</span><input id="auEmail" type="email" autocomplete="username" autocapitalize="off" spellcheck="false"></label>
      <label class="f"><span>Password</span><input id="auPw" type="password" autocomplete="current-password" placeholder="At least 6 characters"></label>
      <p class="keyres" id="auMsg"></p>
      <div class="grid2"><button class="btn pri" data-act="signIn">Sign in</button><button class="btn" data-act="signUp">Create account</button></div>
      <button class="linkbtn" data-act="forgotPw">Forgot password?</button></div>`;
  }
  function vNewPw() {
    return shd('Choose a new password') + `<label class="f"><span>New password</span><input id="npw" type="password" autocomplete="new-password"></label><p class="keyres" id="npMsg"></p><button class="btn pri full" data-act="setPw">Save password</button>`;
  }
  const netMsg = e => (navigator.onLine === false ? "You're offline. Try again when you're connected." : e.message === 'Failed to fetch' || e.name === 'TypeError' ? 'Could not reach the sync server. Try again in a moment.' : e.message);
  const auMsg = (t, ok) => { const el = $('#auMsg'); if (el) { el.textContent = t; el.className = 'keyres' + (ok ? ' ok' : ' bad'); } };
  const auVals = () => ({ email: ($('#auEmail') || {}).value.trim(), password: ($('#auPw') || {}).value });
  async function afterSignIn() {
    M = null; jset(MK, null); // first look: keep anything on this device that the account doesn't have yet
    render();
    await sync();
    toast(SY.st === 'ok' ? 'Signed in. Your data is synced.' : 'Signed in. ' + SY.err);
  }
  // links from Supabase emails (confirm account, reset password) come back with the session in the URL hash
  let pwReset = false;
  {
    const h = location.hash || '';
    if (/access_token=/.test(h)) {
      const q = new URLSearchParams(h.slice(1));
      if (q.get('access_token')) { setAuth({ access_token: q.get('access_token'), refresh_token: q.get('refresh_token'), expires_at: q.get('expires_at'), expires_in: q.get('expires_in') }); pwReset = q.get('type') === 'recovery'; }
      history.replaceState(null, '', location.pathname + '#setup');
    } else if (/error_description=/.test(h)) {
      const q = new URLSearchParams(h.slice(1));
      setTimeout(() => toast(q.get('error_description').replace(/\+/g, ' ')), 500);
      history.replaceState(null, '', location.pathname + '#setup');
    }
  }


  let tab = (location.hash || '').slice(1) || 'today';
  if (!['today', 'history', 'recipes', 'setup'].includes(tab)) tab = 'today';
  let D = today(); // date shown on Today
  let calM = D.slice(0, 7); // month shown on History
  let showNut = false;
  let recTab = 'recipes';
  let recQ = '';
  let histTab = 'cal', wRange = 90;

  /* ---------- themes ---------- */
  // [id, name, swatch colors: bg, card, accent]
  const THEMES = [
    ['pine', 'Pine', '#eef3ef', '#1f5c3b', '#0f1d15'],
    ['glacier', 'Glacier', '#f4f6fb', '#2563eb', '#0f1a2e'],
    ['alpenglow', 'Alpenglow', '#fbf4f7', '#c2416b', '#2a1a21'],
    ['canyon', 'Canyon', '#f6f1e8', '#b4562a', '#2b2118'],
    ['granite', 'Granite', '#1c1e21', '#f08a3c', '#ecebe8'],
    ['night', 'Summit Night', '#121b2e', '#7cc4ff', '#e6edf7']
  ];
  function applyTheme() {
    const t = THEMES.find(x => x[0] === S.settings.theme) || THEMES[0];
    if (t[0] === 'pine') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t[0];
    document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--hb').trim() || '#183f2a';
  }

  /* ---------- goals ---------- */
  function goals() {
    const s = S.settings, g = { kcal: s.kcal, fib: s.fib };
    for (const [k, , cal] of MAC) g[k] = s.mode === 'pct' ? (s.kcal * (s.pct[k] || 0)) / 100 / cal : s.g[k] || 0;
    return g;
  }

  /* ---------- items: foods, recipes, meals ---------- */
  // Each food stores nutrients for one "base" amount and a list of servings, each a multiplier of base.
  function resolve(k, id) {
    if (k === 'food') {
      const f = S.foods[id];
      return f && { name: f.name, sub: f.brand || '', n: f.n, sv: f.sv, def: f.def || 0 };
    }
    if (k === 'recipe') {
      const r = S.recipes[id];
      if (!r) return null;
      const t = itemsN(r.items);
      return { name: r.name, sub: 'Recipe · makes ' + fq(r.yields || 1), n: scaleN(t, 1 / (r.yields || 1)), sv: [{ l: '1 serving', m: 1 }, { l: 'Whole recipe', m: r.yields || 1 }], def: 0 };
    }
    if (k === 'batch') {
      const b = S.batches[id];
      if (!b) return null;
      const y = b.yields || 1, sg = b.cookedG > 0 ? b.cookedG / y : 0;
      const sv = [{ l: '1 serving' + (sg ? ' (' + r1(sg) + ' g)' : ''), m: 1 }];
      if (sg) sv.push({ l: '100 g', m: 100 / sg }, { l: '1 g', m: 1 / sg });
      sv.push({ l: 'Whole batch', m: y });
      return { name: b.name, sub: 'Batch · cooked ' + fdate(b.date) + ' · makes ' + fq(y), n: scaleN(itemsN(b.items), 1 / y), sv, def: 0 };
    }
    if (k === 'meal') {
      const m = S.meals[id];
      return m && { name: m.name, sub: 'Meal · ' + m.items.length + ' item' + (m.items.length === 1 ? '' : 's'), n: itemsN(m.items), sv: [{ l: '1 meal', m: 1 }], def: 0 };
    }
    return null;
  }
  function itemN(it) {
    const r = resolve(it.k, it.id);
    if (!r) return zeroN();
    const sv = r.sv[it.s] || r.sv[0];
    return scaleN(r.n, sv.m * (it.q || 0));
  }
  const itemsN = items => items.reduce((a, it) => addN(a, itemN(it)), zeroN());
  const itemLabel = it => { const r = resolve(it.k, it.id); return r ? (r.sv[it.s] || r.sv[0]).l : ''; };

  /* ---------- favorites ---------- */
  const isFav = (k, id) => !!S.favs[k + ':' + id];
  function favList() {
    return Object.keys(S.favs).map(x => { const i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1)]; }).filter(([k, id]) => resolve(k, id)).sort((a, b) => resolve(a[0], a[1]).name.localeCompare(resolve(b[0], b[1]).name));
  }
  // star the item open in the picker; an online food is saved to your foods first
  function toggleSelFav() {
    const sel = P.sel;
    if (sel.food && !sel.editEntry) { const f = keepFood(sel.food); P.sel = { k: 'food', id: f.id, s: sel.s, q: sel.q }; }
    const { k, id } = P.sel;
    if (!k || !resolve(k, id)) return toast('This item is no longer saved, so it cannot be a favorite.');
    const key = k + ':' + id, on = !S.favs[key];
    if (on) S.favs[key] = Date.now(); else delete S.favs[key];
    save();
    return on;
  }

  /* ---------- log ---------- */
  const dayLog = d => S.log[d] || { breakfast: [], lunch: [], dinner: [], snacks: [] };
  const ensureDay = d => (S.log[d] = S.log[d] || { breakfast: [], lunch: [], dinner: [], snacks: [] });
  const entryN = e => scaleN(e.u, e.q);
  function dayN(d) {
    const L = S.log[d], t = zeroN();
    if (L) for (const [s] of SLOTS) for (const e of L[s] || []) addN(t, entryN(e));
    return t;
  }
  const slotN = (d, s) => (dayLog(d)[s] || []).reduce((a, e) => addN(a, entryN(e)), zeroN());
  const dayHas = d => { const L = S.log[d]; return !!L && SLOTS.some(([s]) => (L[s] || []).length); };
  // snapshot keeps the entry correct even if the food is later edited or deleted
  function makeEntry(it) {
    const r = resolve(it.k, it.id), sv = r.sv[it.s] || r.sv[0];
    return { id: uid(), k: it.k, ref: it.id, s: it.s, q: it.q, name: r.name, sub: r.sub, sl: sv.l, u: scaleN(r.n, sv.m) };
  }
  function recents(slot) {
    const seen = new Set(), out = [], other = [];
    const days = Object.keys(S.log).sort().reverse();
    for (const d of days) {
      for (const [s] of SLOTS) {
        const arr = S.log[d][s] || [];
        for (let i = arr.length - 1; i >= 0; i--) {
          const e = arr[i];
          if (e.k === 'quick' || !resolve(e.k, e.ref)) continue;
          const key = e.k + ':' + e.ref;
          if (seen.has(key)) continue;
          if (s === slot) { seen.add(key); out.push(e); }
        }
      }
      if (out.length >= 20) break;
    }
    if (out.length < 20) {
      for (const d of days) for (const [s] of SLOTS) {
        const arr = S.log[d][s] || [];
        for (let i = arr.length - 1; i >= 0; i--) {
          const e = arr[i], key = e.k + ':' + e.ref;
          if (e.k === 'quick' || seen.has(key) || !resolve(e.k, e.ref)) continue;
          seen.add(key); other.push(e);
        }
      }
    }
    return { mine: out.slice(0, 20), other: other.slice(0, 20 - Math.min(out.length, 20)) };
  }

  /* ---------- online food data ---------- */
  const usdaKey = () => (S.settings.key || '').replace(/\s+/g, '') || 'DEMO_KEY';
  function servingsFromGrams(g, label) {
    const sv = [];
    if (g > 0) sv.push({ l: (label ? label + ' (' + r1(g) + ' g)' : '1 serving (' + r1(g) + ' g)'), m: g / 100 });
    sv.push({ l: '100 g', m: 1 }, { l: '1 g', m: 0.01 }, { l: '1 oz (28 g)', m: 0.2835 });
    return sv;
  }
  function fromUSDA(f) {
    const n = zeroN(), got = {};
    for (const x of f.foodNutrients || []) {
      const id = x.nutrientId ?? x.nutrient?.id, v = x.value ?? x.amount;
      const m = USDA[id];
      if (!m || v == null) continue;
      const [k, fac, fallback] = m;
      if (fallback && got[k]) continue; // a fallback id never overrides the main one
      if (!fallback) got[k] = 1;
      n[k] = Math.max(0, v * fac);
    }
    let sv;
    if (f.dataType === 'Branded') {
      const g = (f.servingSizeUnit || '').toUpperCase().startsWith('G') || (f.servingSizeUnit || '').toUpperCase() === 'MLT' || (f.servingSizeUnit || '').toLowerCase() === 'ml' ? num(f.servingSize) : 0;
      sv = servingsFromGrams(g, f.householdServingFullText ? f.householdServingFullText.toLowerCase() : '');
    } else {
      sv = [];
      for (const m of (f.foodMeasures || []).slice().sort((a, b) => (a.rank || 99) - (b.rank || 99))) {
        if (m.gramWeight > 0 && m.disseminationText && !/quantity not specified/i.test(m.disseminationText)) sv.push({ l: m.disseminationText + ' (' + r1(m.gramWeight) + ' g)', m: m.gramWeight / 100 });
        if (sv.length >= 6) break;
      }
      sv.push(...servingsFromGrams(0));
    }
    const brand = title(f.brandName || f.brandOwner || '');
    return { id: 'usda-' + f.fdcId, src: 'usda', ext: f.fdcId, name: title(f.description), brand, upc: f.gtinUpc || '', n, sv, def: 0 };
  }
  function fromOFF(p, code) {
    const nm = p.nutriments || {}, n = zeroN();
    for (const [k, [ours, fac]] of Object.entries(OFF)) {
      const v = nm[k + '_100g'];
      if (v != null && v !== '') n[ours] = num(v) * fac;
    }
    if (!n.kcal && nm['energy_100g']) n.kcal = num(nm['energy_100g']) / 4.184;
    const g = num(p.serving_quantity);
    const sv = servingsFromGrams(g, p.serving_size ? String(p.serving_size).replace(/\s*\(.*\)\s*$/, '') : '');
    return { id: 'off-' + code, src: 'off', ext: code, name: p.product_name || p.generic_name || 'Unnamed product', brand: (p.brands || '').split(',')[0].trim(), upc: code, n, sv, def: 0 };
  }
  async function getJSON(url) {
    const r = await fetch(url);
    if (r.status === 429) throw new Error('rate');
    if (!r.ok) {
      let code = '', msg = '';
      try { const j = await r.json(); code = j.error?.code || ''; msg = j.error?.message || j.message || ''; } catch (e) {}
      const e = new Error(code === 'OVER_RATE_LIMIT' ? 'rate' : code === 'API_KEY_INVALID' || code === 'API_KEY_MISSING' || code === 'API_KEY_DISABLED' ? 'key' : 'http');
      e.status = r.status; e.detail = (code ? code + ': ' : '') + msg;
      throw e;
    }
    return r.json();
  }
  /* ---------- offline common foods (data/foods.json, built by tools/build_foods.py) ---------- */
  let DB = null, dbLoading = null;
  function loadDB() {
    if (DB || dbLoading) return dbLoading;
    dbLoading = fetch('data/foods.json').then(r => r.ok ? r.json() : Promise.reject(new Error('db ' + r.status))).then(d => {
      const ix = d.keys.map(k => NK.indexOf(k));
      DB = d.foods.map(([name, src, vals, por]) => ({ name, lc: name.toLowerCase(), src, vals, por, ix }));
      if (P && P.view === 'list' && P.q.trim()) { P.db = searchDB(P.q); renderPicker(true); }
    }).catch(e => { console.warn('offline foods not loaded', e); dbLoading = null; });
    return dbLoading;
  }
  const hashId = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  function dbFood(x) {
    const n = zeroN();
    x.vals.forEach((v, i) => { if (x.ix[i] >= 0) n[NK[x.ix[i]]] = v; });
    const sv = x.por.map(([l, g]) => ({ l: l + ' (' + r1(g) + ' g)', m: g / 100 }));
    sv.push(...servingsFromGrams(0));
    return { id: 'g-' + hashId(x.name), src: 'usda', name: x.name, brand: '', upc: '', n, sv, def: 0 };
  }
  function searchDB(q) {
    if (!DB) return null;
    const toks = q.toLowerCase().split(/[\s,]+/).filter(Boolean);
    if (!toks.length) return [];
    const out = [];
    for (const x of DB) {
      let sc = 0, ok = true;
      for (const t of toks) {
        const i = x.lc.indexOf(t);
        if (i < 0) { ok = false; break; }
        if (i === 0) sc += 6; else if (/[\s,(]/.test(x.lc[i - 1])) sc += 3;
      }
      if (!ok) continue;
      if (x.src !== 1) sc += 1; // Foundation and FNDDS are newer than SR Legacy
      if (/\braw\b/.test(x.lc)) sc += 0.5;
      sc -= x.lc.length / 40;
      out.push([sc, x]);
    }
    return out.sort((a, b) => b[0] - a[0]).slice(0, 40).map(a => dbFood(a[1]));
  }

  // backup brand search when USDA is down: Open Food Facts, US products
  async function searchOFF(q) {
    const d = await getJSON('https://world.openfoodfacts.org/cgi/search.pl?search_simple=1&action=process&json=1&page_size=30&tagtype_0=countries&tag_contains_0=contains&tag_0=united-states&fields=code,product_name,generic_name,brands,serving_size,serving_quantity,nutriments&search_terms=' + encodeURIComponent(q));
    return (d.products || []).filter(p => p.code && (p.product_name || p.generic_name)).map(p => fromOFF(p, p.code)).filter(f => f.n.kcal || f.n.pro || f.n.carb || f.n.fat);
  }
  async function searchUSDA(q) {
    const u = 'https://api.nal.usda.gov/fdc/v1/foods/search?api_key=' + encodeURIComponent(usdaKey()) + '&pageSize=30&query=' + encodeURIComponent(q) +
      '&dataType=' + encodeURIComponent(DB ? 'Branded' : 'Foundation,SR Legacy,Survey (FNDDS),Branded');
    let d;
    try { d = await getJSON(u); }
    catch (e) {
      // USDA sometimes answers a filtered search with 400 "Invalid request"; retry once without the filter
      if (e.message !== 'http') throw e;
      d = await getJSON(u.replace(/&dataType=[^&]*/, ''));
      if (DB) d.foods = (d.foods || []).filter(f => f.dataType === 'Branded');
    }
    return (d.foods || []).map(fromUSDA).filter(f => f.n.kcal || f.n.pro || f.n.carb || f.n.fat);
  }
  const codeForms = c => { c = c.replace(/\D/g, ''); const s = c.replace(/^0+/, ''); return [...new Set([c, s, s.padStart(12, '0'), s.padStart(13, '0'), s.padStart(14, '0')])].filter(Boolean); };
  async function lookupBarcode(code) {
    const forms = codeForms(code);
    const local = Object.values(S.foods).find(f => f.upc && forms.includes(String(f.upc).replace(/\D/g, '')));
    if (local) return local;
    let err;
    try {
      const d = await getJSON('https://api.nal.usda.gov/fdc/v1/foods/search?api_key=' + encodeURIComponent(usdaKey()) + '&dataType=Branded&pageSize=5&query=' + encodeURIComponent(code.replace(/\D/g, '')));
      const hit = (d.foods || []).find(f => f.gtinUpc && forms.includes(String(f.gtinUpc).replace(/\D/g, '')));
      if (hit) return fromUSDA(hit);
    } catch (e) { err = e; }
    try {
      const d = await getJSON('https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code.replace(/\D/g, '')) + '.json?fields=code,product_name,generic_name,brands,serving_size,serving_quantity,nutriments');
      if (d.status === 1 && d.product) return fromOFF(d.product, code.replace(/\D/g, ''));
    } catch (e) { err = err || e; }
    if (err && !navigator.onLine) throw err;
    return null;
  }
  function netErr(e) {
    if (e.message === 'rate') return S.settings.key ? 'USDA says your key is over its hourly limit. Try again later.' : 'Search limit reached for the shared demo key. Add your own free USDA key in Setup.';
    if (e.message === 'key') return 'USDA rejected the API key in Setup. Re-paste it there and tap Test key.';
    if (!navigator.onLine) return "You're offline. Saved foods still work.";
    return 'Search failed' + (e.status ? ' (USDA error ' + e.status + (e.detail ? ', ' + e.detail : '') + ')' : ' (no response from USDA)') + '. Try again in a moment.';
  }
  async function testKey() {
    const out = $('#keyRes');
    out.className = 'keyres'; out.innerHTML = '<span class="spin"></span>Testing...';
    try {
      const d = await getJSON('https://api.nal.usda.gov/fdc/v1/foods/search?api_key=' + encodeURIComponent(usdaKey()) + '&pageSize=1&query=apple');
      out.className = 'keyres ok';
      out.textContent = (S.settings.key ? 'Your key works.' : 'The shared demo key works, but it only allows a few searches an hour.') + ' USDA found ' + fint(d.totalHits || 0) + ' results for "apple".';
    } catch (e) {
      out.className = 'keyres bad';
      out.textContent = e.message === 'http' && (e.status === 400 || e.status >= 500) ? "USDA's food service is returning errors right now (error " + e.status + '). This is on their end, not a problem with your key. Search falls back to Open Food Facts until it recovers.' : netErr(e);
    }
  }
  // put an online food into the local library (reusing an existing copy)
  function keepFood(f) {
    if (S.foods[f.id]) return S.foods[f.id];
    const c = clone(f);
    c.added = Date.now();
    S.foods[c.id] = c;
    return c;
  }

  /* ---------- UI plumbing ---------- */
  let undoSnap = null, toastT;
  function toast(msg, undo) {
    const t = $('#toast');
    t.querySelector('span').textContent = msg;
    t.querySelector('button').hidden = !undo;
    undoSnap = undo ? undo : null;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.classList.remove('on'); undoSnap = null; }, undo ? 5000 : 2400);
  }
  const snap = () => clone(S);
  let sheetOnClose = null;
  function sheet(html, tall) {
    const sh = $('#sheet');
    sh.innerHTML = html;
    sh.classList.toggle('tall', !!tall);
    $('#sheetWrap').classList.add('on');
    document.body.style.overflow = 'hidden';
  }
  function closeSheet() {
    $('#sheetWrap').classList.remove('on');
    document.body.style.overflow = '';
    stopScan();
    P = null; ED = null;
    if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
    if (needRender) { needRender = false; render(); }
  }
  const shd = (t, back, extra = '') => `<div class="shd">${back ? `<button class="bk" data-act="${back}" aria-label="Back">‹</button>` : ''}<h3>${t}</h3>${extra}<button class="xbtn" data-act="close" aria-label="Close">×</button></div>`;
  const ICON = {
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    scan: '<svg viewBox="0 0 24 24"><path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3M7 8v8M10 8v8M13 8v8M17 8v8"/></svg>',
    create: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    quick: '<svg viewBox="0 0 24 24"><path d="M13 3L4 14h7l-1 7 9-11h-7z"/></svg>'
  };

  function bar(label, val, goal, color, unit) {
    const pct = goal > 0 ? (val / goal) * 100 : 0, over = goal > 0 && val > goal * 1.02;
    return `<div class="bar"><div class="lbl"><b>${label}</b><span class="v">${fint(val)} / ${fint(goal)} ${unit}</span></div><div class="track"><div class="fill${over ? ' over' : ''}" style="width:${Math.min(100, pct)}%;background-color:${over ? 'var(--over)' : color}"></div></div></div>`;
  }
  function nutTable(n, opts = {}) {
    let h = '<table class="ntable">';
    for (const [k, l, u, dv, sub] of NUT) {
      if (k === 'kcal' && opts.noKcal) continue;
      const v = n[k] || 0;
      h += `<tr class="${sub ? 'sub' : ''}"><td>${l}</td><td class="r">${k === 'kcal' ? fint(v) : u === 'g' ? r1(v) : u === 'µg' ? r1(v) : fint(v)} ${u}</td><td class="p">${dv ? r0((v / dv) * 100) + '%' : ''}</td></tr>`;
    }
    return h + '</table>' + (opts.noKcal ? '' : '<p class="hint" style="margin-top:6px">% is of the standard daily value.</p>');
  }
  const pcf = n => `P ${r0(n.pro)} · C ${r0(n.carb)} · F ${r0(n.fat)}`;

  /* ---------- render ---------- */
  function render() {
    for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.t === tab);
    const v = $('#view');
    try {
      v.innerHTML = tab === 'today' ? vToday() : tab === 'history' ? vHistory() : tab === 'recipes' ? vRecipes() : vSetup();
    } catch (e) {
      console.error(e);
      v.innerHTML = `<div class="card"><h3>Something went wrong showing this page</h3><p class="sm mute">Your log is still saved on this phone. Try another tab, or save a backup from Setup.</p><p class="sm mute">${esc(e.message)}</p></div>`;
    }
  }

  function vToday() {
    const g = goals(), t = dayN(D), left = g.kcal - t.kcal, isT = D === today();
    const dd = pd(D);
    let h = `<div class="datebar"><button class="arrow" data-act="day" data-n="-1" aria-label="Previous day">‹</button><div class="d"><b>${isT ? 'Today' : D === addD(today(), -1) ? 'Yesterday' : WDL[dd.getDay()]}</b><span>${fdate(D)}${isT ? '' : ' · <a href="#" data-act="goToday">Back to today</a>'}</span></div><button class="arrow" data-act="day" data-n="1" aria-label="Next day">›</button></div>`;
    h += `<div class="card sum"><div class="top"><div><div class="big num${left < 0 ? ' over' : ''}">${fint(Math.abs(left))}</div><div class="sm mute">${left < 0 ? 'kcal over goal' : 'kcal left'}</div></div><div class="sm mute" style="text-align:right">${fint(t.kcal)} eaten<br>${fint(g.kcal)} goal</div></div>`;
    h += bar('Calories', t.kcal, g.kcal, 'var(--kcal)', 'kcal') + bar('Protein', t.pro, g.pro, 'var(--pro)', 'g') + bar('Carbs', t.carb, g.carb, 'var(--carb)', 'g') + bar('Fat', t.fat, g.fat, 'var(--fat)', 'g');
    h += `<button class="linkbtn" data-act="togNut">${showNut ? 'Hide' : 'Show'} all nutrients</button>${showNut ? nutTable(t, { noKcal: true }) : ''}</div>`;
    const L = dayLog(D);
    for (const [s, name] of SLOTS) {
      const arr = L[s] || [], sn = slotN(D, s);
      h += `<div class="card flush meal"><div class="mh"><h3 class="grow">${name}</h3><span class="kc">${arr.length ? fint(sn.kcal) + ' kcal' : ''}</span><button class="dots" data-act="slotMenu" data-s="${s}" aria-label="${name} options">•••</button><button class="plus" data-act="add" data-s="${s}" aria-label="Add to ${name}">+</button></div>`;
      for (const e of arr) {
        const n = entryN(e);
        h += `<button class="li" data-act="entry" data-s="${s}" data-id="${e.id}"><div class="grow"><div class="t1"><span class="nm">${esc(e.name)}</span></div><div class="t2">${e.k === 'quick' ? 'Quick add' : esc(fq(e.q) + ' × ' + e.sl)} · ${pcf(n)}</div></div><div class="kc">${fint(n.kcal)}</div></button>`;
      }
      h += '</div>';
    }
    return h;
  }

  function vHistory() {
    const seg = `<div class="seg">${[['cal', 'Calendar'], ['weight', 'Body weight']].map(([k, l]) => `<button class="${histTab === k ? 'on' : ''}" data-act="histTab" data-k="${k}">${l}</button>`).join('')}</div>`;
    if (histTab === 'weight') return seg + vWeight();
    return seg + vCal();
  }
  function vCal() {
    const [y, m] = calM.split('-').map(Number), first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate(), t = today(), g = goals();
    let h = `<div class="datebar"><button class="arrow" data-act="mon" data-n="-1" aria-label="Previous month">‹</button><div class="d"><b>${MON[m - 1]} ${y}</b><span>Tap a day to open it</span></div><button class="arrow" data-act="mon" data-n="1" aria-label="Next month">›</button></div>`;
    h += '<div class="card"><div class="cal">' + WD.map(w => `<div class="wd">${w[0]}</div>`).join('');
    for (let i = 0; i < first.getDay(); i++) h += '<div></div>';
    let logged = 0, sum = zeroN();
    for (let d = 1; d <= days; d++) {
      const k = y + '-' + pad(m) + '-' + pad(d), has = dayHas(k), n = has ? dayN(k) : null;
      if (has) { logged++; addN(sum, n); }
      const over = has && n.kcal > g.kcal * 1.05;
      h += `<button class="${has ? 'has' : ''}${over ? ' over' : ''}${k === t ? ' today' : ''}${k > t ? ' fut' : ''}" data-act="openDay" data-d="${k}">${d}<small>${has ? fint(n.kcal) : ''}</small></button>`;
    }
    h += '</div></div>';
    h += `<h2>${MON[m - 1]} averages</h2><div class="card"><div class="stats3"><div><b>${logged}</b><span>days logged</span></div><div><b>${logged ? fint(sum.kcal / logged) : '–'}</b><span>avg kcal</span></div><div><b>${logged ? fint(sum.pro / logged) : '–'}</b><span>avg protein g</span></div></div></div>`;
    h += '<p class="hint" style="text-align:center">Blue days are at or under your calorie goal, red days are more than 5% over.</p>';
    return h;
  }

  function vRecipes() {
    let h = `<div class="seg">${[['recipes', 'Recipes'], ['meals', 'Meals'], ['foods', 'Foods'], ['favs', '★ Favorites']].map(([k, l]) => `<button class="${recTab === k ? 'on' : ''}" data-act="recTab" data-k="${k}">${l}</button>`).join('')}</div>`;
    if (recTab === 'recipes') {
      h += `<p class="sm mute" style="margin:0 4px 10px">A recipe is your template, like chili or overnight oats. When you make it, tap <b>Cook this</b> and enter what you actually used. That batch is what you log.</p><button class="btn pri full" data-act="newRecipe" style="margin-bottom:12px">+ New recipe</button>`;
      const list = Object.values(S.recipes).sort((a, b) => a.name.localeCompare(b.name));
      h += list.length ? `<div class="card flush">${list.map(r => { const n = resolve('recipe', r.id).n; return `<div class="lrow"><button class="li" data-act="editRecipe" data-id="${r.id}"><div class="grow"><div class="t1"><span class="nm">${esc(r.name)}</span></div><div class="t2">${r.items.length} ingredient${r.items.length === 1 ? '' : 's'} · makes ${fq(r.yields)} · ${fint(n.kcal)} kcal/serv</div></div></button><button class="btn sm cook" data-act="cook" data-id="${r.id}">Cook this</button></div>`; }).join('')}</div>` : '<p class="empty">No recipes yet.</p>';
      const bl = batchList().slice(0, 15);
      if (bl.length) h += `<h2>Batches you've cooked</h2><div class="card flush">${bl.map(b => { const r = resolve('batch', b.id); return `<button class="li" data-act="editBatch" data-id="${b.id}"><div class="grow"><div class="t1"><span class="nm">${esc(b.name)}</span></div><div class="t2">${esc(fdate(b.date))} · makes ${fq(b.yields)}${b.cookedG ? ' · ' + fint(b.cookedG) + ' g cooked' : ''}</div></div><div class="kc">${fint(r.n.kcal)}<small> /serv</small></div></button>`; }).join('')}</div>`;
    } else if (recTab === 'favs') {
      h += `<p class="sm mute" style="margin:0 4px 10px">Favorites show up under ★ when you add food to a meal. Search the database or scan barcodes here to build your list ahead of time.</p><button class="btn pri full" data-act="addFavs" style="margin-bottom:12px">+ Add favorites</button>`;
      const list = favList();
      h += list.length ? `<div class="card flush">${list.map(([k, id]) => { const r = resolve(k, id), sv = r.sv[r.def] || r.sv[0], n = scaleN(r.n, sv.m); return `<button class="li" data-act="favOpen" data-k="${k}" data-id="${esc(id)}"><div class="grow"><div class="t1"><span class="nm">${esc(r.name)}</span>${k !== 'food' ? `<span class="tag">${k === 'recipe' ? 'Recipe' : k === 'batch' ? 'Batch' : 'Meal'}</span>` : ''}</div><div class="t2">${esc(sv.l)}</div></div><div class="kc">${fint(n.kcal)}</div></button>`; }).join('')}</div>` : '<p class="empty">No favorites yet.</p>';
    } else if (recTab === 'meals') {
      h += `<p class="sm mute" style="margin:0 4px 10px">A meal is a group of foods and recipes you often eat together, like your usual breakfast. Log it in one tap. You can also save one from a meal's ••• menu on Today.</p><button class="btn pri full" data-act="newMeal" style="margin-bottom:12px">+ New meal</button>`;
      const list = Object.values(S.meals).sort((a, b) => a.name.localeCompare(b.name));
      h += list.length ? `<div class="card flush">${list.map(m => { const n = itemsN(m.items); return `<button class="li" data-act="editMeal" data-id="${m.id}"><div class="grow"><div class="t1"><span class="nm">${esc(m.name)}</span></div><div class="t2">${m.items.length} item${m.items.length === 1 ? '' : 's'} · ${pcf(n)}</div></div><div class="kc">${fint(n.kcal)}</div></button>`; }).join('')}</div>` : '<p class="empty">No meals yet.</p>';
    } else {
      h += `<button class="btn pri full" data-act="newFood" style="margin-bottom:10px">+ Create a food</button><div class="search">${ICON.search}<input type="search" placeholder="Filter your foods" data-f="recQ" value="${esc(recQ)}"></div>`;
      const q = recQ.toLowerCase();
      const list = Object.values(S.foods).filter(f => !q || (f.name + ' ' + f.brand).toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
      h += list.length ? `<div class="card flush" id="foodList">${list.map(f => foodRow(f, 'editFood')).join('')}</div>` : `<p class="empty">${q ? 'No matches.' : 'Foods you log, scan or create are saved here.'}</p>`;
    }
    return h;
  }
  const batchList = () => Object.values(S.batches).sort((a, b) => (b.date + b.made).localeCompare(a.date + a.made));
  function foodRow(f, act) {
    const sv = f.sv[f.def || 0] || f.sv[0], n = scaleN(f.n, sv.m);
    return `<button class="li" data-act="${act}" data-id="${esc(f.id)}"><div class="grow"><div class="t1"><span class="nm">${esc(f.name)}</span>${f.src === 'custom' ? '<span class="tag g">Mine</span>' : ''}</div><div class="t2">${f.brand ? esc(f.brand) + ' · ' : ''}${esc(sv.l)}</div></div><div class="kc">${fint(n.kcal)}</div></button>`;
  }

  function vSetup() {
    const s = S.settings, g = goals(), tot = (s.pct.pro || 0) + (s.pct.carb || 0) + (s.pct.fat || 0);
    let h = '<h2>Theme</h2><div class="card"><div class="themes">' + THEMES.map(([id, nm, a, b, c]) => `<button class="${(s.theme || 'pine') === id ? 'on' : ''}" data-act="theme" data-k="${id}"><span class="sw"><i style="background:${a}"></i><i style="background:${b}"></i><i style="background:${c}"></i></span>${nm}</button>`).join('') + '</div></div>';
    h += '<h2>Daily goals</h2><div class="card">';
    h += `<label class="f"><span>Calorie goal (kcal)</span><input inputmode="numeric" data-f="kcal" value="${s.kcal}"></label><button class="btn full" data-act="calc" style="margin:-2px 0 14px">Calculate my calorie goal</button>`;
    if (S.settings.wgoal.auto && num(S.settings.wgoal.target) > 0 && Object.keys(S.weights).length) h += `<p class="hint" style="margin:-6px 0 14px">This goal is set automatically from your weight goal in History > Body weight, and updates with each weigh-in.</p>`;
    h += `<div class="seg"><button class="${s.mode === 'pct' ? 'on' : ''}" data-act="mode" data-k="pct">Macros by %</button><button class="${s.mode === 'g' ? 'on' : ''}" data-act="mode" data-k="g">Macros by grams</button></div>`;
    h += '<div class="grid3">' + MAC.map(([k, l]) => `<label class="f"><span>${l} ${s.mode === 'pct' ? '%' : 'g'}</span><input inputmode="decimal" data-f="${s.mode}.${k}" value="${s.mode === 'pct' ? s.pct[k] : s.g[k]}"></label>`).join('') + '</div>';
    if (s.mode === 'pct') h += `<p class="hint ${tot !== 100 ? 'warn' : ''}" id="pctHint">${tot !== 100 ? `Adds up to ${tot}%. Aim for 100%.` : `That's ${r0(g.pro)} g protein, ${r0(g.carb)} g carbs and ${r0(g.fat)} g fat.`}</p>`;
    else h += `<p class="hint" id="pctHint">Those macros add up to ${fint(g.pro * 4 + g.carb * 4 + g.fat * 9)} kcal.</p>`;
    h += `<label class="f"><span>Fiber goal (g)</span><input inputmode="decimal" data-f="fib" value="${s.fib}"></label></div>`;
    h += `<h2>Food database</h2><div class="card"><label class="f"><span>USDA API key</span><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Using the shared demo key" data-f="key" value="${esc(s.key)}"></label><div class="row" style="margin:-2px 0 10px"><button class="btn sm" data-act="testKey">Test key</button></div><p class="keyres" id="keyRes"></p><p class="hint">Search and barcode lookups use the free USDA FoodData Central database, with Open Food Facts as a backup for barcodes. The shared demo key only allows a few searches an hour. Get your own free key at <a href="https://fdc.nal.usda.gov/api-key-signup" target="_blank" rel="noopener">fdc.nal.usda.gov</a> and paste it here.</p></div>`;
    const nDays = Object.keys(S.log).filter(dayHas).length;
    h += vAccount();
    h += `<h2>Your data</h2><div class="card"><p class="sm mute">${syncOn() ? 'On this device and in your account' : 'Saved on this device only'}: ${nDays} logged day${nDays === 1 ? '' : 's'}, ${Object.keys(S.foods).length} foods, ${Object.keys(S.recipes).length} recipes, ${Object.keys(S.meals).length} meals.</p><div class="grid2"><button class="btn" data-act="backup">Save backup</button><button class="btn" data-act="restore">Restore backup</button></div></div>`;
    h += `<h2>About</h2><div class="card"><p><b>Summit v${VER}</b></p>${PATCH.slice().reverse().map(([v, t]) => `<p class="sm"><b>${v}</b> <span class="mute">${esc(t)}</span></p>`).join('')}<p class="sm mute" style="margin:8px 0 0">Coming later: ${LATER.join(', ').toLowerCase()}.</p></div>`;
    return h;
  }

  /* ---------- body weight ---------- */
  // weigh-ins are stored in kg by date; shown in the calculator's units
  const KG = 0.45359237;
  const wU = () => (S.settings.prof.units === 'us' ? 'lb' : 'kg');
  const toU = kg => (S.settings.prof.units === 'us' ? kg / KG : kg);
  const fromU = v => (S.settings.prof.units === 'us' ? v * KG : v);
  const fw = kg => r1(toU(kg));
  // trend: exponential moving average (10% per day) that smooths out water-weight swings
  function weightSeries() {
    const ds = Object.keys(S.weights).sort();
    if (!ds.length) return [];
    const out = [];
    let tr = S.weights[ds[0]], prev = ds[0];
    for (const d of ds) {
      const gap = Math.max(1, Math.round((pd(d) - pd(prev)) / 864e5));
      const a = 1 - Math.pow(0.9, gap);
      tr = d === ds[0] ? S.weights[d] : tr + a * (S.weights[d] - tr);
      out.push({ d, w: S.weights[d], t: tr });
      prev = d;
    }
    return out;
  }
  const trendKg = () => { const s = weightSeries(); return s.length ? s[s.length - 1].t : null; };
  // when auto is on: feed the latest trend weight and direction into the calculator and set the goal
  function autoGoal(quiet) {
    const wg = S.settings.wgoal, p = S.settings.prof, tk = trendKg(), target = num(wg.target);
    if (!wg.auto || !tk || !(target > 0)) return false;
    const diff = toU(tk) - target, close = S.settings.prof.units === 'us' ? 1 : 0.5;
    p.wt = r1(toU(tk));
    p.goal = Math.abs(diff) <= close ? 'maintain' : diff > 0 ? 'lose' : 'gain';
    const r = calcResult();
    if (!r) return false;
    const old = S.settings.kcal;
    S.settings.kcal = r.goal;
    save();
    if (!quiet && old !== r.goal) toast('Calorie goal updated to ' + fint(r.goal) + ' kcal');
    return true;
  }
  const profReady = () => { const p = S.settings.prof; return !!(p.sex && num(p.age) && (p.units === 'us' ? num(p.ft) : num(p.cm))); };

  function vWeight() {
    const ser = weightSeries(), wg = S.settings.wgoal, u = wU(), last = ser[ser.length - 1], target = num(wg.target);
    let h = '';
    if (!ser.length) h += `<div class="card"><h3>Track your body weight</h3><p class="sm mute" style="margin:6px 0 12px">Log a weigh-in whenever you step on the scale. Summit smooths out day-to-day water swings into a trend line, and can keep your calorie goal matched to it.</p><button class="btn pri full" data-act="logW">+ Log weight</button></div>`;
    else {
      const wk = ser.filter(x => x.d >= addD(today(), -7)), wkAgo = ser.filter(x => x.d <= addD(today(), -7)).pop();
      const ch = wkAgo ? toU(last.t - wkAgo.t) : null;
      h += `<div class="card sum"><div class="top"><div><div class="big num">${fw(last.t)}<span style="font-size:18px;font-weight:600"> ${u}</span></div><div class="sm mute">trend weight</div></div><div class="sm mute" style="text-align:right">Last weigh-in ${fw(last.w)} ${u}<br>${fdate(last.d)}</div></div>`;
      const left = target > 0 ? toU(last.t) - target : null;
      h += `<div class="stats3" style="margin:6px 0 12px"><div><b>${ch == null ? '–' : (ch > 0 ? '+' : '') + r1(ch)}</b><span>${u} this week</span></div><div><b>${target > 0 ? r1(target) : '–'}</b><span>goal ${u}</span></div><div><b>${left == null ? '–' : r1(Math.abs(left))}</b><span>${u} to go</span></div></div>`;
      if (left != null && Math.abs(left) > (u === 'lb' ? 1 : 0.5) && num(S.settings.prof.rate) > 0) {
        const weeks = Math.abs(left) / num(S.settings.prof.rate), eta = addD(today(), Math.round(weeks * 7));
        h += `<p class="sm mute" style="margin:-4px 0 10px">At ${S.settings.prof.rate} ${u} a week you'd reach ${r1(target)} ${u} around ${fdate(eta).split(', ')[1]}${eta.slice(0, 4) !== today().slice(0, 4) ? ', ' + eta.slice(0, 4) : ''}.</p>`;
      } else if (left != null) h += `<p class="sm" style="margin:-4px 0 10px;color:var(--blue);font-weight:600">You're at your goal. Summit has switched you to maintenance.</p>`;
      h += `<button class="btn pri full" data-act="logW">+ Log weight</button></div>`;
      h += `<div class="card"><div class="between" style="margin-bottom:6px"><b>Trend</b><div class="seg" style="margin:0;width:170px">${[[30, '1M'], [90, '3M'], [0, 'All']].map(([v, l]) => `<button class="${wRange === v ? 'on' : ''}" data-act="wRange" data-k="${v}">${l}</button>`).join('')}</div></div>${weightChart(ser, target)}</div>`;
    }
    // goal card
    h += `<h2>Weight goal</h2><div class="card"><div class="fgrid"><label class="f"><span>Goal weight (${u})</span><input inputmode="decimal" data-wg="target" value="${esc(wg.target)}" placeholder="e.g. ${u === 'lb' ? 170 : 77}"></label><label class="f"><span>How fast</span><select data-wg="rate">${RATES[S.settings.prof.units].map(v => `<option value="${v}"${num(S.settings.prof.rate) === v ? ' selected' : ''}>${v} ${u} / week</option>`).join('')}</select></label></div>`;
    h += `<label class="chk" style="margin-bottom:6px"><input type="checkbox" data-wg="auto"${wg.auto ? ' checked' : ''}> Update my calorie goal automatically as my weight changes</label>`;
    if (wg.auto && !profReady()) h += `<p class="sm warn" style="margin:0 0 8px">To do that, Summit needs your sex, age, height and activity level.</p><button class="btn full" data-act="calc">Fill in my details</button>`;
    else if (wg.auto && target > 0 && ser.length) h += `<p class="sm mute" style="margin:0">Your calorie goal is <b>${fint(S.settings.kcal)} kcal</b>, worked out from your trend weight. It updates each time you log a weight. Macros in Setup follow it.</p>`;
    else if (wg.auto) h += `<p class="sm mute" style="margin:0">Set a goal weight and log a weigh-in to start.</p>`;
    h += '</div>';
    if (ser.length) h += `<h2>Weigh-ins</h2><div class="card flush">${ser.slice().reverse().slice(0, 60).map(x => `<button class="li" data-act="editW" data-d="${x.d}"><div class="grow"><div class="t1"><span class="nm">${fdate(x.d)}</span></div><div class="t2">trend ${fw(x.t)} ${u}</div></div><div class="kc">${fw(x.w)} <small>${u}</small></div></button>`).join('')}</div>`;
    return h;
  }
  function weightChart(ser, target) {
    const from = wRange ? addD(today(), -wRange) : ser[0].d, pts = ser.filter(x => x.d >= from);
    if (!pts.length) return '<p class="empty">No weigh-ins in this range.</p>';
    const W = 320, H = 150, L = 34, Rp = 8, T = 10, B = 22;
    const t0 = pd(pts[0].d < from ? pts[0].d : from).getTime(), t1 = Math.max(pd(today()).getTime(), t0 + 864e5);
    const vals = pts.flatMap(x => [toU(x.w), toU(x.t)]).concat(target > 0 ? [target] : []);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const padv = Math.max(1, (hi - lo) * 0.15); lo -= padv; hi += padv;
    const X = d => L + ((pd(d).getTime() - t0) / (t1 - t0)) * (W - L - Rp), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    let g = '';
    for (let i = 0; i <= 3; i++) { const v = lo + ((hi - lo) * i) / 3; g += `<line x1="${L}" x2="${W - Rp}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 5}" y="${Y(v) + 4}" text-anchor="end" font-size="10" fill="var(--mute)">${r0(v)}</text>`; }
    if (target > 0 && target > lo && target < hi) g += `<line x1="${L}" x2="${W - Rp}" y1="${Y(target)}" y2="${Y(target)}" stroke="var(--blue)" stroke-dasharray="4 4" opacity=".7"/><text x="${W - Rp}" y="${Y(target) - 4}" text-anchor="end" font-size="10" fill="var(--blue)">goal</text>`;
    g += pts.map(x => `<circle cx="${X(x.d).toFixed(1)}" cy="${Y(toU(x.w)).toFixed(1)}" r="2.6" fill="var(--mute)" opacity=".55"/>`).join('');
    g += `<polyline fill="none" stroke="var(--blue)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(x => X(x.d).toFixed(1) + ',' + Y(toU(x.t)).toFixed(1)).join(' ')}"/>`;
    const fd = d => { const x = pd(d); return MON[x.getMonth()].slice(0, 3) + ' ' + x.getDate(); };
    g += `<text x="${L}" y="${H - 6}" font-size="10" fill="var(--mute)">${fd(ds(new Date(t0)))}</text><text x="${W - Rp}" y="${H - 6}" text-anchor="end" font-size="10" fill="var(--mute)">${fd(today())}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" role="img" aria-label="Weight trend chart">${g}</svg><p class="hint" style="margin:6px 0 0">Dots are weigh-ins, the line is your trend.</p>`;
  }
  function weightSheet(d) {
    const has = d && S.weights[d] != null;
    const dd = d || today();
    let h = shd(has ? 'Edit weigh-in' : 'Log weight');
    h += `<div class="fgrid"><label class="f"><span>Weight (${wU()})</span><input inputmode="decimal" id="wv" value="${has ? fw(S.weights[d]) : ''}"></label><label class="f"><span>Date</span><input type="date" id="wd" value="${dd}" max="${today()}"${has ? ' disabled' : ''}></label></div>`;
    h += `<button class="btn pri full" data-act="saveW" data-d="${has ? d : ''}">Save</button>`;
    if (has) h += `<button class="btn danger full" data-act="delW" data-d="${d}" style="margin-top:8px">Delete weigh-in</button>`;
    h += '<p class="hint" style="margin-top:10px">For the steadiest trend, weigh in first thing in the morning, after the bathroom and before eating.</p>';
    sheet(h);
    setTimeout(() => $('#wv')?.focus(), 80);
  }

  /* ---------- calorie goal calculator (Mifflin-St Jeor) ---------- */
  const ACT = [[1.2, 'Sedentary', 'Desk job, little exercise'], [1.375, 'Lightly active', 'Light exercise 1 to 3 days a week'], [1.55, 'Moderately active', 'Exercise 3 to 5 days a week'], [1.725, 'Very active', 'Hard exercise 6 to 7 days a week'], [1.9, 'Extra active', 'Physical job plus hard training']];
  const RATES = { us: [0.25, 0.5, 1, 1.5, 2], metric: [0.1, 0.25, 0.5, 0.75, 1] };
  function calcResult() {
    const p = S.settings.prof, us = p.units === 'us';
    const kg = us ? num(p.wt) * 0.45359237 : num(p.wt);
    const cm = us ? (num(p.ft) * 12 + num(p.inch)) * 2.54 : num(p.cm);
    const age = num(p.age);
    if (!p.sex || !(kg > 0) || !(cm > 0) || !(age > 0)) return null;
    const bmr = 10 * kg + 6.25 * cm - 5 * age + (p.sex === 'm' ? 5 : -161);
    const tdee = bmr * num(p.act || 1.2);
    const perDay = p.goal === 'maintain' ? 0 : (num(p.rate) * (us ? 3500 : 7700)) / 7;
    const goal = Math.round((tdee + (p.goal === 'gain' ? perDay : -perDay)) / 10) * 10;
    const floor = p.sex === 'm' ? 1500 : 1200;
    return { bmr, tdee, goal, perDay, floor };
  }
  function vCalc() {
    const p = S.settings.prof, us = p.units === 'us', sel = (f, v, cur) => `${cur == v ? ' selected' : ''}`;
    let h = shd('Calorie goal calculator');
    h += `<div class="seg"><button class="${us ? 'on' : ''}" data-act="cUnits" data-k="us">lb / ft</button><button class="${!us ? 'on' : ''}" data-act="cUnits" data-k="metric">kg / cm</button></div>`;
    h += `<div class="card"><div class="fgrid"><label class="f"><span>Sex</span><select data-cf="sex"><option value=""${sel('', '', p.sex)}>Choose</option><option value="m"${sel('', 'm', p.sex)}>Male</option><option value="f"${sel('', 'f', p.sex)}>Female</option></select></label><label class="f"><span>Age</span><input inputmode="numeric" data-cf="age" value="${esc(p.age)}"></label></div>`;
    h += us ? `<label class="f"><span>Height</span><div class="ht"><input inputmode="numeric" data-cf="ft" value="${esc(p.ft)}" placeholder="ft"><input inputmode="decimal" data-cf="inch" value="${esc(p.inch)}" placeholder="in"></div></label>` : `<label class="f"><span>Height (cm)</span><input inputmode="decimal" data-cf="cm" value="${esc(p.cm)}"></label>`;
    h += `<label class="f"><span>Current weight (${us ? 'lb' : 'kg'})</span><input inputmode="decimal" data-cf="wt" value="${esc(p.wt)}"></label>`;
    h += `<label class="f"><span>Activity level</span><select data-cf="act">${ACT.map(([v, l, d]) => `<option value="${v}"${num(p.act) === v ? ' selected' : ''}>${l}: ${d.toLowerCase()}</option>`).join('')}</select></label></div>`;
    h += `<h2>Your goal</h2><div class="card"><div class="seg">${[['lose', 'Lose'], ['maintain', 'Maintain'], ['gain', 'Gain']].map(([k, l]) => `<button class="${p.goal === k ? 'on' : ''}" data-act="cGoal" data-k="${k}">${l}</button>`).join('')}</div>`;
    if (p.goal !== 'maintain') h += `<label class="f"><span>How fast</span><select data-cf="rate">${RATES[p.units].map(v => `<option value="${v}"${num(p.rate) === v ? ' selected' : ''}>${v} ${us ? 'lb' : 'kg'} per week</option>`).join('')}</select></label>`;
    h += `<div id="calcRes">${calcResHtml()}</div></div>`;
    h += '<p class="hint">Uses the Mifflin-St Jeor formula, the same one Cronometer and most dietitians start from. It is an estimate: check your weight trend after 2 to 3 weeks and adjust by 100 to 200 kcal if needed.</p>';
    return h;
  }
  function calcResHtml() {
    const r = calcResult(), p = S.settings.prof, us = p.units === 'us';
    if (!r) return '<p class="empty">Fill in sex, age, height and weight to see your numbers.</p>';
    let h = `<div class="res"><div><b>${fint(r.bmr)}</b><span>at rest (BMR)</span></div><div><b>${fint(r.tdee)}</b><span>to maintain</span></div><div class="hi"><b>${fint(r.goal)}</b><span>daily goal</span></div></div>`;
    if (p.goal !== 'maintain') h += `<p class="sm mute">${p.goal === 'lose' ? 'Eating' : 'Adding'} about ${fint(r.perDay)} kcal ${p.goal === 'lose' ? 'below' : 'above'} maintenance a day to ${p.goal} ${p.rate} ${us ? 'lb' : 'kg'} a week.</p>`;
    if (r.goal < r.floor) h += `<p class="sm warn">That is below ${fint(r.floor)} kcal, which is hard to get enough nutrients on. Consider a slower rate.</p>`;
    h += `<button class="btn pri full" data-act="calcUse" data-v="${r.goal}" style="margin-top:6px">Use ${fint(r.goal)} kcal as my goal</button>`;
    return h;
  }

  /* ---------- food picker (log a food, or pick an ingredient) ---------- */
  // P: { mode:'log'|'pick', slot, allow:[kinds], onPick(item), view, q, tab, results, sel, ... }
  let P = null;
  function openPicker(o) {
    P = Object.assign({ view: 'list', q: '', tab: o.mode === 'log' ? 'recent' : 'foods', results: null, busy: false, err: '' }, o);
    if (P.tab === 'recent') { const r = recents(P.slot); if (!r.mine.length && !r.other.length && favList().length) P.tab = 'favs'; }
    renderPicker();
  }
  function pickerTitle() { return P.mode === 'log' ? 'Add to ' + SLN[P.slot] : P.mode === 'fav' ? 'Add favorites' : P.title || 'Add item'; }
  function renderPicker(keepFocus) {
    if (!P) return;
    loadDB();
    if (P.view === 'item') return sheet(vItem(), true);
    if (P.view === 'scan') return sheet(vScan(), true);
    if (P.view === 'food') return sheet(vFoodForm(), true);
    if (P.view === 'quick') return sheet(vQuick(), true);
    const html = vPickList();
    if (keepFocus && $('#sheetWrap').classList.contains('on') && $('#pickBody')) {
      $('#pickBody').innerHTML = pickBody();
      return;
    }
    sheet(html, true);
  }
  function vPickList() {
    let h = shd(esc(pickerTitle()));
    h += `<div class="search">${ICON.search}<input type="search" id="pq" placeholder="Search foods" enterkeyhint="search" data-f="pq" value="${esc(P.q)}" autocomplete="off"></div>`;
    if (P.mode === 'log') h += `<div class="acts"><button data-act="scan">${ICON.scan}Scan barcode</button><button data-act="newFoodP">${ICON.create}Create food</button><button data-act="quick">${ICON.quick}Quick add</button></div>`;
    else h += `<div class="grid2" style="margin-bottom:12px"><button class="btn" data-act="scan">Scan barcode</button><button class="btn" data-act="newFoodP">Create food</button></div>`;
    return h + `<div id="pickBody">${pickBody()}</div>`;
  }
  const allow = k => !P.allow || P.allow.includes(k);
  function pickRow(k, id, extra) {
    const r = resolve(k, id);
    if (!r) return '';
    const sv = r.sv[r.def] || r.sv[0], n = scaleN(r.n, sv.m);
    return `<button class="li" data-act="pickLocal" data-k="${k}" data-id="${esc(id)}"><div class="grow"><div class="t1"><span class="nm">${esc(r.name)}</span>${isFav(k, id) ? '<span class="fv">★</span>' : ''}${k !== 'food' ? `<span class="tag">${k === 'recipe' ? 'Recipe' : k === 'batch' ? 'Batch' : 'Meal'}</span>` : ''}</div><div class="t2">${extra || (r.sub && k === 'food' ? esc(r.sub) + ' · ' : '') + esc(sv.l)}</div></div><div class="kc">${fint(n.kcal)}</div></button>`;
  }
  function pickBody() {
    const q = P.q.trim().toLowerCase();
    let h = '';
    if (q) {
      const m = s => s.toLowerCase().includes(q);
      const loc = [];
      if (allow('food')) for (const f of Object.values(S.foods)) if (m(f.name + ' ' + f.brand)) loc.push(['food', f.id]);
      if (allow('batch')) for (const b of batchList()) if (m(b.name)) loc.push(['batch', b.id]);
      if (allow('recipe')) for (const r of Object.values(S.recipes)) if (m(r.name)) loc.push(['recipe', r.id]);
      if (allow('meal')) for (const x of Object.values(S.meals)) if (m(x.name)) loc.push(['meal', x.id]);
      if (loc.length) h += `<h2>Saved</h2><div class="card flush">${loc.slice(0, 30).map(([k, id]) => pickRow(k, id)).join('')}</div>`;
      if (P.db && P.db.length) h += `<h2>Common foods</h2><div class="card flush">${P.db.slice(0, P.dbMore ? 40 : 12).map((f, i) => { const sv = f.sv[0], n = scaleN(f.n, sv.m); return `<button class="li" data-act="pickDb" data-i="${i}"><div class="grow"><div class="t1"><span class="nm">${esc(f.name)}</span></div><div class="t2">${esc(sv.l)}</div></div><div class="kc">${fint(n.kcal)}</div></button>`; }).join('')}${P.db.length > 12 && !P.dbMore ? '<button class="li" data-act="dbMore"><div class="grow t2" style="text-align:center;color:var(--blue);font-weight:600">Show more common foods</div></button>' : ''}</div>`;
      h += DB ? '<h2>Brands and packaged foods (online)</h2>' : '<h2>USDA database (online)</h2>';
      if (!P.busy && !P.err && P.via === 'off' && P.results && P.rq === P.q.trim()) h += '<p class="hint" style="margin:-4px 4px 8px">USDA search is not responding, so these come from Open Food Facts.</p>';
      if (P.busy) h += '<p class="empty"><span class="spin"></span>Searching...</p>';
      else if (P.err) h += `<p class="empty warn">${esc(P.err)}</p>`;
      else if (P.results && P.rq === P.q.trim()) {
        h += P.results.length ? `<div class="card flush">${P.results.map((f, i) => { const sv = f.sv[0], n = scaleN(f.n, sv.m); return `<button class="li" data-act="pickOnline" data-i="${i}"><div class="grow"><div class="t1"><span class="nm">${esc(f.name)}</span></div><div class="t2">${f.brand ? esc(f.brand) + ' · ' : ''}${esc(sv.l)}</div></div><div class="kc">${fint(n.kcal)}</div></button>`; }).join('')}</div>` : '<p class="empty">No results. Try fewer words, or create the food yourself.</p>';
      } else h += '<p class="empty">Keep typing to search...</p>';
      return h;
    }
    const tabs = P.mode === 'log' ? [['recent', 'Recent'], ['favs', '★'], ['foods', 'Foods'], ['recipes', 'Recipes'], ['meals', 'Meals']] : P.mode === 'fav' ? [['favs', '★ Favorites'], ['foods', 'Foods'], ['recipes', 'Recipes'], ['meals', 'Meals']] : [['favs', '★'], ['foods', 'Foods'], ...(allow('recipe') ? [['recipes', 'Recipes']] : [])];
    h += `<div class="seg">${tabs.map(([k, l]) => `<button class="${P.tab === k ? 'on' : ''}" data-act="ptab" data-k="${k}">${l}</button>`).join('')}</div>`;
    if (P.tab === 'favs') {
      const list = favList().filter(([k]) => allow(k));
      h += list.length ? `<div class="card flush">${list.map(([k, id]) => pickRow(k, id)).join('')}</div>` : `<p class="empty">No favorites yet. ${P.mode === 'fav' ? 'Search above or pick from your foods, then tap ★ Add to favorites.' : 'Tap the ☆ next to any food to save it here.'}</p>`;
    } else if (P.tab === 'recent') {
      const { mine, other } = recents(P.slot);
      const row = e => pickRow(e.k, e.ref, `${esc(fq(e.q) + ' × ' + e.sl)}`).replace('data-act="pickLocal"', `data-act="pickLocal" data-s="${e.s}" data-q="${e.q}"`);
      if (!mine.length && !other.length) h += '<p class="empty">Nothing logged yet. Search above, scan a barcode, or create a food.</p>';
      if (mine.length) h += `<div class="card flush">${mine.map(row).join('')}</div>`;
      if (other.length) h += `<h2>Recent in other meals</h2><div class="card flush">${other.map(row).join('')}</div>`;
    } else if (P.tab === 'foods') {
      const list = Object.values(S.foods).sort((a, b) => (b.added || 0) - (a.added || 0));
      h += list.length ? `<div class="card flush">${list.map(f => pickRow('food', f.id)).join('')}</div>` : '<p class="empty">No saved foods yet.</p>';
    } else if (P.tab === 'recipes') {
      const list = Object.values(S.recipes).sort((a, b) => a.name.localeCompare(b.name));
      const bl = allow('batch') ? batchList().slice(0, 10) : [];
      if (bl.length) h += `<h2>Batches</h2><div class="card flush">${bl.map(b => pickRow('batch', b.id)).join('')}</div><h2>Recipes</h2>`;
      h += list.length ? `<div class="card flush">${list.map(r => pickRow('recipe', r.id)).join('')}</div>` : '<p class="empty">No recipes yet. Make one in the Recipes tab.</p>';
    } else {
      const list = Object.values(S.meals).sort((a, b) => a.name.localeCompare(b.name));
      h += list.length ? `<div class="card flush">${list.map(m => pickRow('meal', m.id)).join('')}</div>` : '<p class="empty">No meals yet. Make one in the Recipes tab, or save one from a meal on Today.</p>';
    }
    return h;
  }
  let searchT;
  function queueSearch() {
    clearTimeout(searchT);
    const q = P.q.trim();
    if (q.length < 3) { P.results = null; P.busy = false; P.err = ''; return; }
    P.busy = true; P.err = '';
    searchT = setTimeout(async () => {
      try {
        let res, via = 'usda';
        try { res = await searchUSDA(q); }
        catch (e) {
          if (!navigator.onLine) throw e;
          try { res = await searchOFF(q); via = 'off'; } catch (e2) { throw e; }
        }
        if (!P || P.q.trim() !== q) return;
        P.results = res; P.rq = q; P.busy = false; P.via = via;
      } catch (e) {
        if (!P || P.q.trim() !== q) return;
        P.busy = false;
        P.err = netErr(e);
      }
      if (P && P.view === 'list') renderPicker(true);
    }, 450);
  }

  // item detail: choose serving + amount
  function openItem(sel) {
    P.view = 'item';
    P.sel = sel; // { k, id, food (online, unsaved), s, q, editEntry }
    renderPicker();
  }
  function selInfo() {
    const sel = P.sel;
    if (sel.food) return { name: sel.food.name, sub: sel.food.brand, n: sel.food.n, sv: sel.food.sv };
    return resolve(sel.k, sel.id);
  }
  function vItem() {
    const r = selInfo(), sel = P.sel, sv = r.sv[sel.s] || r.sv[0], n = scaleN(r.n, sv.m * num(sel.q));
    const fk = sel.food ? null : sel.k, fid = sel.food ? null : sel.id, fav = fk && isFav(fk, fid);
    const verb = sel.editEntry ? 'Save' : P.mode === 'log' ? 'Add to ' + SLN[P.slot] : P.mode === 'fav' ? (fav ? 'Remove from favorites' : '★ Add to favorites') : P.pickVerb || 'Add';
    const star = P.mode === 'fav' || (sel.food && sel.editEntry) ? '' : `<button class="star${fav ? ' on' : ''}" data-act="fav" aria-label="${fav ? 'Remove from favorites' : 'Add to favorites'}" aria-pressed="${!!fav}">${fav ? '★' : '☆'}</button>`;
    let h = shd(esc(r.name), sel.editEntry ? '' : 'pBack', star);
    if (r.sub) h += `<p class="sm mute" style="margin:0 0 10px">${esc(r.sub)}</p>`;
    h += `<div class="qty"><label class="f"><span>Amount</span><input inputmode="decimal" id="iq" data-f="iq" value="${esc(sel.q)}"></label><label class="f"><span>Serving</span><select data-f="is">${r.sv.map((x, i) => `<option value="${i}"${i === (sel.s || 0) ? ' selected' : ''}>${esc(x.l)}</option>`).join('')}</select></label></div>`;
    h += `<div id="itemN">${itemNHtml(n)}</div>`;
    h += `<button class="btn pri full" data-act="itemGo" style="margin:4px 0 10px">${esc(verb)}</button>`;
    if (P.mode === 'fav') h = h.replace('<div class="qty">', '<div class="qty" style="display:none">').replace('<div id="itemN">', `<p class="sm mute" style="margin:0 0 4px">Per ${esc(sv.l)}</p><div id="itemN">`);
    if (sel.editEntry) h += `<div class="grid2"><button class="btn" data-act="moveEntry">Move to another meal</button><button class="btn danger" data-act="delEntry">Remove</button></div>`;
    h += `<details style="margin-top:12px"><summary class="sm mute">All nutrients for this amount</summary><div id="itemTable">${nutTable(n)}</div></details>`;
    return h;
  }
  const itemNHtml = n => `<div class="macros4"><div><b>${fint(n.kcal)}</b><span>kcal</span></div><div><b>${r1(n.pro)}</b><span>protein</span></div><div><b>${r1(n.carb)}</b><span>carbs</span></div><div><b>${r1(n.fat)}</b><span>fat</span></div></div>`;
  function refreshItem() {
    const r = selInfo(), sv = r.sv[P.sel.s] || r.sv[0], n = scaleN(r.n, sv.m * num(P.sel.q));
    $('#itemN').innerHTML = itemNHtml(n);
    $('#itemTable').innerHTML = nutTable(n);
  }
  function itemGo() {
    if (P.mode === 'fav') {
      const on = toggleSelFav();
      const nm = selInfo()?.name || 'item';
      P.view = 'list'; P.sel = null; renderPicker();
      return toast(on ? '★ ' + nm + ' added to favorites' : 'Removed ' + nm + ' from favorites');
    }
    const sel = P.sel, q = num(sel.q);
    if (!(q > 0)) return toast('Enter an amount above 0.');
    let k = sel.k, id = sel.id;
    if (sel.food) { const f = keepFood(sel.food); k = 'food'; id = f.id; }
    const it = { k, id, s: sel.s || 0, q };
    if (sel.editEntry) {
      const { slot, eid } = sel.editEntry, arr = ensureDay(D)[slot], i = arr.findIndex(e => e.id === eid);
      if (i >= 0) {
        const old = arr[i];
        if (resolve(old.k, old.ref)) arr[i] = Object.assign(makeEntry({ k: old.k, id: old.ref, s: it.s, q }), { id: old.id });
        else arr[i].q = q;
      }
      save(); closeSheet(); render();
      return;
    }
    if (P.mode === 'log') {
      ensureDay(D)[P.slot].push(makeEntry(it));
      save();
      const nm = resolve(k, id).name;
      closeSheet(); render();
      toast('Added ' + nm);
    } else {
      save();
      const cb = P.onPick;
      cb(it);
    }
  }

  // quick add calories
  function vQuick() {
    let h = shd('Quick add', 'pBack');
    h += `<label class="f"><span>Name (optional)</span><input type="text" id="qn" placeholder="Quick add"></label><label class="f"><span>Calories</span><input inputmode="numeric" id="qk"></label><div class="grid3"><label class="f"><span>Protein g</span><input inputmode="decimal" id="qp"></label><label class="f"><span>Carbs g</span><input inputmode="decimal" id="qc"></label><label class="f"><span>Fat g</span><input inputmode="decimal" id="qf"></label></div>`;
    return h + `<button class="btn pri full" data-act="quickGo">Add to ${SLN[P.slot]}</button>`;
  }

  // barcode scanner
  let reader = null, scanBusy = false;
  function vScan() {
    let h = shd('Scan barcode', 'pBack');
    h += `<div class="scan"><video id="scanV" playsinline muted autoplay></video><div class="reticle"></div></div><p class="scanmsg" id="scanMsg">Starting camera...</p>`;
    h += `<div class="row" style="flex-wrap:nowrap"><input inputmode="numeric" id="manCode" placeholder="Or type the barcode number"><button class="btn" data-act="manCode">Look up</button></div>`;
    return h;
  }
  function loadZX() {
    if (window.ZXing) return Promise.resolve();
    return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'vendor/zxing.min.js'; s.onload = ok; s.onerror = () => bad(new Error('Could not load the scanner')); document.head.appendChild(s); });
  }
  const scanMsg = (t, warn) => { const m = $('#scanMsg'); if (m) { m.innerHTML = t; m.classList.toggle('warn', !!warn); } };
  async function startScan() {
    scanBusy = false;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
      await loadZX();
      if (!P || P.view !== 'scan') return;
      const Z = window.ZXing, hints = new Map();
      hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
      hints.set(Z.DecodeHintType.TRY_HARDER, true);
      reader = new Z.BrowserMultiFormatReader(hints, 250);
      await reader.decodeFromConstraints({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } }, 'scanV', res => {
        if (res && !scanBusy) { scanBusy = true; if (navigator.vibrate) navigator.vibrate(40); gotCode(res.getText()); }
      });
      scanMsg('Line the barcode up inside the box.');
    } catch (e) {
      console.warn(e);
      scanMsg(e.name === 'NotAllowedError' ? 'Camera access was blocked. Allow camera access for this app in Settings, or type the number below.' : e.message === 'nocam' ? 'This browser cannot open the camera. Type the number below.' : 'Could not start the camera. Type the number below.', true);
    }
  }
  function stopScan() {
    if (reader) { try { reader.reset(); } catch (e) {} reader = null; }
    const v = document.getElementById('scanV');
    if (v && v.srcObject) { v.srcObject.getTracks().forEach(t => t.stop()); v.srcObject = null; }
  }
  async function gotCode(code) {
    code = String(code).replace(/\D/g, '');
    if (code.length < 6) { scanBusy = false; return toast('That does not look like a barcode.'); }
    stopScan();
    scanMsg(`<span class="spin"></span>Looking up ${esc(code)}...`);
    try {
      const f = await lookupBarcode(code);
      if (!P) return;
      if (f) {
        const saved = S.foods[f.id];
        openItem(saved ? { k: 'food', id: saved.id, s: saved.def || 0, q: 1 } : { food: f, s: 0, q: 1 });
      } else {
        P.view = 'food';
        P.form = { upc: code };
        renderPicker();
        toast('Not found. Add it once and it will scan next time.');
      }
    } catch (e) {
      scanMsg(esc(netErr(e)).replace('Search', 'Lookup'), true);
      scanBusy = false;
    }
  }

  // create / edit a custom food (values per serving)
  function vFoodForm() {
    const f = P.form || {};
    const editing = f.id && S.foods[f.id];
    let h = shd(editing ? 'Edit food' : 'Create food', P.mode ? 'pBack' : '');
    const inp = (k, l, im = 'decimal') => `<label class="f"><span>${l}</span><input inputmode="${im}" data-ff="${k}" value="${esc(f[k] ?? '')}"></label>`;
    h += `<div class="card"><label class="f"><span>Name</span><input type="text" data-ff="name" value="${esc(f.name || '')}" placeholder="e.g. Protein bar"></label><label class="f"><span>Brand (optional)</span><input type="text" data-ff="brand" value="${esc(f.brand || '')}"></label>`;
    h += `<div class="fgrid">${inp('sl', 'Serving size', 'text').replace('inputmode="text"', 'type="text" placeholder="1 bar"')}${inp('sg', 'Serving weight g (optional)')}</div>${inp('upc', 'Barcode (optional)', 'numeric')}</div>`;
    h += `<h2>Per serving</h2><div class="card"><div class="fgrid">${inp('kcal', 'Calories', 'numeric')}${inp('pro', 'Protein g')}${inp('carb', 'Carbs g')}${inp('fat', 'Fat g')}${inp('fib', 'Fiber g')}${inp('sug', 'Sugar g')}${inp('sat', 'Saturated fat g')}${inp('na', 'Sodium mg')}</div>`;
    h += `<details${NK.slice(0).some(k => ['chol', 'k', 'ca', 'fe', 'mg', 'zn', 'va', 'vc', 'vd', 'b12'].includes(k) && f[k]) ? ' open' : ''}><summary class="sm mute" style="margin-bottom:10px">More nutrients</summary><div class="fgrid">${inp('chol', 'Cholesterol mg')}${inp('k', 'Potassium mg')}${inp('ca', 'Calcium mg')}${inp('fe', 'Iron mg')}${inp('mg', 'Magnesium mg')}${inp('zn', 'Zinc mg')}${inp('va', 'Vitamin A µg')}${inp('vc', 'Vitamin C mg')}${inp('vd', 'Vitamin D µg')}${inp('b12', 'Vitamin B12 µg')}</div></details></div>`;
    h += `<button class="btn pri full" data-act="saveFood">${editing ? 'Save changes' : P.mode === 'log' ? 'Save and continue' : 'Save food'}</button>`;
    if (editing) h += `<button class="btn danger full" data-act="delFood" style="margin-top:8px">Delete food</button>`;
    return h;
  }
  function readFoodForm() {
    const f = Object.assign({}, P.form || {});
    for (const el of document.querySelectorAll('[data-ff]')) f[el.dataset.ff] = el.value.trim();
    return f;
  }
  function saveFoodForm() {
    const f = readFoodForm();
    if (!f.name) return toast('Give the food a name.');
    const n = zeroN();
    for (const k of NK) n[k] = num(f[k]);
    const g = num(f.sg), sl = f.sl || '1 serving';
    const sv = [{ l: sl + (g > 0 ? ' (' + r1(g) + ' g)' : ''), m: 1 }];
    if (g > 0) sv.push({ l: '100 g', m: 100 / g }, { l: '1 g', m: 1 / g }, { l: '1 oz (28 g)', m: 28.35 / g });
    const id = f.id && S.foods[f.id] ? f.id : 'c-' + uid();
    const food = { id, src: 'custom', name: f.name, brand: f.brand || '', upc: (f.upc || '').replace(/\D/g, ''), n, sv, def: 0, form: { sl: f.sl, sg: f.sg }, added: S.foods[id]?.added || Date.now() };
    S.foods[id] = food;
    save();
    return food;
  }
  // build form values from an existing custom food
  function foodToForm(f) {
    const o = { id: f.id, name: f.name, brand: f.brand, upc: f.upc, sl: f.form?.sl || f.sv[0].l, sg: f.form?.sg || '' };
    for (const k of NK) o[k] = f.n[k] ? r1(f.n[k]) : '';
    return o;
  }
  function openFoodEditor(id) {
    const f = S.foods[id];
    if (!f) return;
    if (f.src === 'custom') {
      P = { view: 'food', form: foodToForm(f) };
      sheet(vFoodForm(), true);
    } else {
      const sv = f.sv[f.def || 0];
      let h = shd(esc(f.name));
      h += `<p class="sm mute" style="margin:0 0 10px">${f.brand ? esc(f.brand) + ' · ' : ''}From ${f.src === 'usda' ? 'USDA FoodData Central' : 'Open Food Facts'}${f.upc ? ' · Barcode ' + esc(f.upc) : ''}</p>`;
      h += `<label class="f"><span>Name</span><input type="text" id="fnm" value="${esc(f.name)}"></label><label class="f"><span>Default serving</span><select id="fdef">${f.sv.map((x, i) => `<option value="${i}"${i === (f.def || 0) ? ' selected' : ''}>${esc(x.l)}</option>`).join('')}</select></label>`;
      h += `<div class="card"><p class="sm mute" style="margin:0">Per ${esc(sv.l)}</p>${itemNHtml(scaleN(f.n, sv.m))}${nutTable(scaleN(f.n, sv.m))}</div>`;
      h += `<button class="btn pri full" data-act="saveDbFood" data-id="${esc(f.id)}">Save</button><button class="btn danger full" data-act="delFood" data-id="${esc(f.id)}" style="margin-top:8px">Delete food</button>`;
      P = { view: 'dbfood', form: { id: f.id } };
      sheet(h, true);
    }
  }

  /* ---------- recipe & meal editor ---------- */
  let ED = null; // { kind:'recipe'|'meal', id, name, yields, items }
  function openEditor(kind, id) {
    const src = id ? (kind === 'recipe' ? S.recipes[id] : kind === 'batch' ? S.batches[id] : S.meals[id]) : null;
    ED = src ? Object.assign({ kind }, clone(src)) : { kind, id: null, name: '', yields: 1, items: [] };
    sheet(vEditor(), true);
  }
  function vEditor() {
    const kind = ED.kind, isR = kind === 'recipe', isB = kind === 'batch', perServ = kind !== 'meal';
    const tot = itemsN(ED.items), per = perServ ? scaleN(tot, 1 / (num(ED.yields) || 1)) : tot;
    const noun = isR ? 'recipe' : isB ? 'batch' : 'meal';
    let h = shd(isB ? (ED.id ? 'Edit batch' : 'Cooking ' + esc(ED.rname || '')) : ED.id ? 'Edit ' + noun : 'New ' + noun);
    if (isB && !ED.id) h += `<p class="sm mute" style="margin:0 0 12px">Change any amount to what you actually used. Your recipe stays the same unless you tick the box at the bottom.</p>`;
    h += `<label class="f"><span>Name</span><input type="text" data-f="edName" value="${esc(ED.name)}" placeholder="${isR ? 'e.g. Turkey chili' : 'e.g. Usual breakfast'}"></label>`;
    if (perServ) h += `<div class="${isB ? 'fgrid' : ''}"><label class="f"><span>${isB ? 'Servings it made' : 'Number of servings it makes'}</span><input inputmode="decimal" data-f="edYields" value="${esc(ED.yields)}"></label>${isB ? `<label class="f"><span>Cooked weight g (optional)</span><input inputmode="decimal" data-f="edG" value="${esc(ED.cookedG || '')}" placeholder="Whole pot"></label>` : ''}</div>`;
    if (isB) h += '<p class="hint">Weigh the whole finished batch (minus the pot) if you want to log it by grams.</p>';
    h += `<h2>${perServ ? 'Ingredients' : 'Items'}</h2><div class="card flush">`;
    if (!ED.items.length) h += '<p class="empty">Nothing added yet.</p>';
    else if (isB) h += ED.items.map((it, i) => { const r = resolve(it.k, it.id); return `<div class="bi"><div style="min-width:0"><div class="t1"><span class="nm">${esc(r ? r.name : 'Missing item')}</span></div><div class="t2">× ${esc(itemLabel(it))} · <button class="x" data-act="edRemove" data-i="${i}">remove</button></div></div><input inputmode="decimal" data-f="bq" data-i="${i}" value="${esc(fq(it.q))}" aria-label="Amount"></div>`; }).join('');
    else h += ED.items.map((it, i) => { const r = resolve(it.k, it.id), n = itemN(it); return `<button class="li" data-act="edItem" data-i="${i}"><div class="grow"><div class="t1"><span class="nm">${esc(r ? r.name : 'Missing item')}</span>${it.k !== 'food' ? `<span class="tag">${it.k === 'recipe' ? 'Recipe' : 'Batch'}</span>` : ''}</div><div class="t2">${esc(fq(it.q) + ' × ' + itemLabel(it))}</div></div><div class="kc">${fint(n.kcal)}</div></button>`; }).join('');
    h += `</div><button class="btn full" data-act="edAdd" style="margin-bottom:12px">+ Add ${perServ ? 'ingredient' : 'food or recipe'}</button>`;
    h += `<div class="card" id="edPer">${edPerHtml(perServ, per)}</div>`;
    if (isB && !ED.id && S.recipes[ED.rid]) h += `<label class="chk"><input type="checkbox" data-f="edUpd"${ED.upd ? ' checked' : ''}> Also update the recipe with these amounts</label>`;
    if (isR && ED.id) h += `<button class="btn full" data-act="cook" data-id="${ED.id}" style="margin-bottom:8px">Cook this</button>`;
    h += `<button class="btn pri full" data-act="edSave">Save ${noun}</button>`;
    if (ED.id) h += `<button class="btn danger full" data-act="edDel" style="margin-top:8px">Delete ${noun}</button>`;
    return h;
  }
  const edPerHtml = (isR, per) => `<p class="sm mute" style="margin:0">${isR ? 'Per serving' : 'Whole meal'}</p>${itemNHtml(per)}<details><summary class="sm mute">All nutrients</summary>${nutTable(per)}</details>`;
  function editorPick(replaceIdx) {
    const ed = ED;
    const back = () => { ED = ed; P = null; sheet(vEditor(), true); };
    P = Object.assign({ view: 'list', q: '', tab: 'foods', results: null, busy: false, err: '' }, {
      mode: 'pick', title: ed.kind === 'meal' ? 'Add to meal' : 'Add ingredient', allow: ed.kind === 'meal' ? ['food', 'recipe', 'batch'] : ['food'],
      pickVerb: replaceIdx != null ? 'Update' : 'Add',
      onPick: it => { if (replaceIdx != null) ed.items[replaceIdx] = it; else ed.items.push(it); back(); },
      onBack: back
    });
    if (replaceIdx != null) { const it = ed.items[replaceIdx]; P.view = 'item'; P.sel = { k: it.k, id: it.id, s: it.s, q: it.q, fromEditor: true }; }
    ED = null;
    renderPicker();
  }

  /* ---------- slot menu ---------- */
  function slotMenu(s) {
    const L = dayLog(D), arr = L[s] || [], y = addD(D, -1), ya = dayLog(y)[s] || [];
    let h = shd(SLN[s]);
    h += '<div class="card flush">';
    h += `<button class="li" data-act="saveMealFrom" data-s="${s}"${arr.length ? '' : ' disabled'}><div class="grow"><div class="t1">Save as a meal</div><div class="t2">${arr.length ? 'Reuse these ' + arr.length + ' items in one tap' : 'Log something first'}</div></div></button>`;
    h += `<button class="li" data-act="copyY" data-s="${s}"${ya.length ? '' : ' disabled'}><div class="grow"><div class="t1">Copy from the day before</div><div class="t2">${ya.length ? ya.length + ' item' + (ya.length === 1 ? '' : 's') + ', ' + fint(slotN(y, s).kcal) + ' kcal' : 'Nothing logged then'}</div></div></button>`;
    h += `<button class="li" data-act="clearSlot" data-s="${s}"${arr.length ? '' : ' disabled'}><div class="grow"><div class="t1" style="color:var(--over)">Clear ${SLN[s].toLowerCase()}</div></div></button>`;
    h += '</div>';
    sheet(h);
  }

  /* ---------- actions ---------- */
  const A = {
    tab: b => { tab = b.dataset.t; history.replaceState(null, '', '#' + tab); if (tab === 'today' && D !== today() && !A._fromHist) {} render(); window.scrollTo(0, 0); },
    day: b => { D = addD(D, +b.dataset.n); render(); },
    goToday: () => { D = today(); render(); },
    togNut: () => { showNut = !showNut; render(); },
    add: b => openPicker({ mode: 'log', slot: b.dataset.s }),
    slotMenu: b => slotMenu(b.dataset.s),
    entry: b => {
      const s = b.dataset.s, e = (dayLog(D)[s] || []).find(x => x.id === b.dataset.id);
      if (!e) return;
      if (e.k === 'quick') {
        P = { mode: 'log', slot: s, view: 'quickEdit', eid: e.id };
        let h = shd('Quick add');
        h += `<p class="sm mute">${esc(e.name)}: ${fint(e.u.kcal)} kcal · ${pcf(e.u)}</p><div class="grid2"><button class="btn" data-act="moveEntry">Move to another meal</button><button class="btn danger" data-act="delEntry">Remove</button></div>`;
        P.sel = { editEntry: { slot: s, eid: e.id } };
        return sheet(h);
      }
      P = { mode: 'log', slot: s, view: 'item' };
      if (resolve(e.k, e.ref)) P.sel = { k: e.k, id: e.ref, s: e.s, q: e.q, editEntry: { slot: s, eid: e.id } };
      else P.sel = { food: { name: e.name, brand: e.sub, n: e.u, sv: [{ l: e.sl, m: 1 }] }, s: 0, q: e.q, editEntry: { slot: s, eid: e.id } };
      renderPicker();
    },
    delEntry: () => {
      const { slot, eid } = P.sel.editEntry, u = snap(), arr = ensureDay(D)[slot], e = arr.find(x => x.id === eid);
      ensureDay(D)[slot] = arr.filter(x => x.id !== eid);
      save(); closeSheet(); render();
      toast('Removed ' + (e?.name || 'item'), u);
    },
    moveEntry: () => {
      const { slot, eid } = P.sel.editEntry;
      let h = shd('Move to');
      h += `<div class="card flush">${SLOTS.filter(([s]) => s !== slot).map(([s, n]) => `<button class="li" data-act="moveTo" data-s="${s}" data-from="${slot}" data-id="${eid}"><div class="grow t1">${n}</div></button>`).join('')}</div>`;
      sheet(h);
    },
    moveTo: b => {
      const L = ensureDay(D), from = L[b.dataset.from], i = from.findIndex(x => x.id === b.dataset.id);
      if (i >= 0) { L[b.dataset.s].push(from.splice(i, 1)[0]); save(); }
      closeSheet(); render();
    },
    saveMealFrom: b => {
      const s = b.dataset.s, arr = dayLog(D)[s] || [], items = [];
      for (const e of arr) {
        if (e.k === 'meal' && S.meals[e.ref]) for (const it of S.meals[e.ref].items) items.push(Object.assign({}, it, { q: it.q * e.q }));
        else if ((e.k === 'food' || e.k === 'recipe' || e.k === 'batch') && resolve(e.k, e.ref)) items.push({ k: e.k, id: e.ref, s: e.s, q: e.q });
      }
      if (!items.length) return toast('Only saved foods and recipes can go in a meal.');
      ED = { kind: 'meal', id: null, name: SLN[s] + ' ' + fdate(D).split(', ')[1], yields: 1, items };
      sheet(vEditor(), true);
    },
    copyY: b => {
      const s = b.dataset.s, ya = dayLog(addD(D, -1))[s] || [], u = snap();
      ensureDay(D)[s].push(...ya.map(e => Object.assign(clone(e), { id: uid() })));
      save(); closeSheet(); render();
      toast('Copied ' + ya.length + ' item' + (ya.length === 1 ? '' : 's'), u);
    },
    clearSlot: b => {
      const u = snap();
      ensureDay(D)[b.dataset.s] = [];
      save(); closeSheet(); render();
      toast('Cleared ' + SLN[b.dataset.s].toLowerCase(), u);
    },
    // picker
    ptab: b => { P.tab = b.dataset.k; renderPicker(true); },
    pickLocal: b => {
      const k = b.dataset.k, id = b.dataset.id, r = resolve(k, id);
      openItem({ k, id, s: b.dataset.s != null ? +b.dataset.s : r.def || 0, q: b.dataset.q != null ? num(b.dataset.q) : 1 });
    },
    pickDb: b => {
      const f = P.db[+b.dataset.i];
      if (S.foods[f.id]) openItem({ k: 'food', id: f.id, s: S.foods[f.id].def || 0, q: 1 });
      else openItem({ food: f, s: 0, q: 1 });
    },
    dbMore: () => { P.dbMore = true; renderPicker(true); },
    pickOnline: b => {
      const f = P.results[+b.dataset.i];
      if (S.foods[f.id]) openItem({ k: 'food', id: f.id, s: S.foods[f.id].def || 0, q: 1 });
      else openItem({ food: f, s: 0, q: 1 });
    },
    pBack: () => {
      stopScan();
      if (P.view === 'item' && P.sel?.fromEditor && P.onBack) return P.onBack();
      P.view = 'list'; P.sel = null; renderPicker();
      setTimeout(() => { const i = $('#pq'); if (i && P?.q) i.focus(); }, 50);
    },
    itemGo: () => itemGo(),
    fav: () => { const on = toggleSelFav(); if (on === undefined) return; const sc = $('#sheet').scrollTop; renderPicker(); $('#sheet').scrollTop = sc; toast(on ? '★ Added to favorites' : 'Removed from favorites'); },
    addFavs: () => { sheetOnClose = () => render(); openPicker({ mode: 'fav', tab: 'foods' }); },
    favOpen: b => { sheetOnClose = () => render(); openPicker({ mode: 'fav', tab: 'favs' }); openItem({ k: b.dataset.k, id: b.dataset.id, s: 0, q: 1 }); },
    scan: () => { P.view = 'scan'; renderPicker(); startScan(); },
    manCode: () => { const c = $('#manCode').value; if (c.trim()) { scanBusy = true; gotCode(c); } },
    newFoodP: () => { P.view = 'food'; P.form = { name: P.q.trim() ? P.q.trim().replace(/^./, c => c.toUpperCase()) : '' }; renderPicker(); },
    quick: () => { P.view = 'quick'; renderPicker(); setTimeout(() => $('#qk')?.focus(), 80); },
    quickGo: () => {
      const kc = num($('#qk').value);
      if (!(kc > 0)) return toast('Enter calories.');
      const n = zeroN();
      n.kcal = kc; n.pro = num($('#qp').value); n.carb = num($('#qc').value); n.fat = num($('#qf').value);
      ensureDay(D)[P.slot].push({ id: uid(), k: 'quick', ref: null, s: 0, q: 1, name: $('#qn').value.trim() || 'Quick add', sub: '', sl: 'Quick add', u: n });
      save(); closeSheet(); render();
      toast('Added ' + fint(kc) + ' kcal');
    },
    saveFood: () => {
      const f = saveFoodForm();
      if (!f) return;
      if (P.mode) openItem({ k: 'food', id: f.id, s: 0, q: 1 });
      else { closeSheet(); render(); toast('Saved ' + f.name); }
    },
    saveDbFood: b => {
      const f = S.foods[b.dataset.id];
      f.name = $('#fnm').value.trim() || f.name;
      f.def = +$('#fdef').value;
      save(); closeSheet(); render();
    },
    delFood: b => {
      const id = b.dataset.id || P.form.id, f = S.foods[id], u = snap();
      delete S.foods[id];
      save(); closeSheet(); render();
      toast('Deleted ' + (f?.name || 'food') + '. Past log entries are kept.', u);
    },
    // recipes tab
    recTab: b => { recTab = b.dataset.k; render(); },
    newRecipe: () => openEditor('recipe'),
    editRecipe: b => openEditor('recipe', b.dataset.id),
    newMeal: () => openEditor('meal'),
    editMeal: b => openEditor('meal', b.dataset.id),
    newFood: () => { P = { view: 'food', form: {} }; sheet(vFoodForm(), true); },
    editFood: b => openFoodEditor(b.dataset.id),
    edAdd: () => editorPick(),
    cook: b => {
      const r = S.recipes[b.dataset.id];
      if (!r) return;
      const d = pd(today());
      ED = { kind: 'batch', id: null, rid: r.id, rname: r.name, name: r.name + ' · ' + MON[d.getMonth()].slice(0, 3) + ' ' + d.getDate(), date: today(), yields: r.yields || 1, cookedG: '', items: clone(r.items), upd: false };
      sheet(vEditor(), true);
    },
    editBatch: b => openEditor('batch', b.dataset.id),
    edItem: b => {
      const i = +b.dataset.i, it = ED.items[i], r = resolve(it.k, it.id);
      let h = shd(esc(r ? r.name : 'Item'));
      h += `<div class="grid2"><button class="btn" data-act="edChange" data-i="${i}"${r ? '' : ' disabled'}>Change amount</button><button class="btn danger" data-act="edRemove" data-i="${i}">Remove</button></div><button class="btn full" data-act="edBack" style="margin-top:8px">Back</button>`;
      const ed = ED;
      sheet(h);
      ED = ed;
    },
    edChange: b => editorPick(+b.dataset.i),
    edRemove: b => { ED.items.splice(+b.dataset.i, 1); sheet(vEditor(), true); },
    edBack: () => sheet(vEditor(), true),
    edSave: () => {
      const name = (ED.name || '').trim(), ED_wasId = !!ED.id;
      if (!name) return toast('Give it a name.');
      if (!ED.items.length) return toast('Add at least one item.');
      const kind = ED.kind;
      const id = ED.id || (kind === 'recipe' ? 'r-' : kind === 'batch' ? 'b-' : 'm-') + uid();
      const obj = { id, name, items: ED.items };
      if (kind === 'recipe') { obj.yields = num(ED.yields) || 1; S.recipes[id] = obj; }
      else if (kind === 'batch') {
        Object.assign(obj, { rid: ED.rid, date: ED.date, made: ED.made || Date.now(), yields: num(ED.yields) || 1, cookedG: num(ED.cookedG) || 0 });
        S.batches[id] = obj;
        const rec = S.recipes[ED.rid];
        if (ED.upd && rec) { rec.items = clone(ED.items); rec.yields = obj.yields; }
      } else S.meals[id] = obj;
      save(); closeSheet();
      recTab = kind === 'meal' ? 'meals' : 'recipes';
      render();
      toast(kind === 'batch' && !ED_wasId ? 'Saved ' + name + '. Log it from the + on any meal.' : 'Saved ' + name);
    },
    edDel: () => {
      const u = snap(), nm = ED.name;
      if (ED.kind === 'recipe') delete S.recipes[ED.id]; else if (ED.kind === 'batch') delete S.batches[ED.id]; else delete S.meals[ED.id];
      save(); closeSheet(); render();
      toast('Deleted ' + nm + '. Past log entries are kept.', u);
    },
    // history
    histTab: b => { histTab = b.dataset.k; render(); },
    wRange: b => { wRange = +b.dataset.k; render(); },
    logW: () => weightSheet(),
    editW: b => weightSheet(b.dataset.d),
    saveW: b => {
      const v = num($('#wv').value), d = b.dataset.d || $('#wd').value || today();
      if (!(v > 0)) return toast('Enter your weight.');
      if (S.settings.prof.units === 'us' ? v < 50 || v > 900 : v < 25 || v > 400) return toast('That weight looks off. Check the number and units.');
      S.weights[d] = fromU(v);
      save(); closeSheet();
      const changed = autoGoal(true);
      render();
      toast('Saved ' + r1(v) + ' ' + wU() + (changed ? '. Calorie goal is now ' + fint(S.settings.kcal) + ' kcal' : ''));
    },
    delW: b => { const u = snap(); delete S.weights[b.dataset.d]; save(); closeSheet(); autoGoal(true); render(); toast('Weigh-in deleted', u); },
    mon: b => { const [y, m] = calM.split('-').map(Number), d = new Date(y, m - 1 + +b.dataset.n, 1); calM = d.getFullYear() + '-' + pad(d.getMonth() + 1); render(); },
    openDay: b => { D = b.dataset.d; tab = 'today'; history.replaceState(null, '', '#today'); render(); window.scrollTo(0, 0); },
    // setup
    mode: b => { S.settings.mode = b.dataset.k; save(); render(); },
    theme: b => { S.settings.theme = b.dataset.k; save(); applyTheme(); render(); },
    testKey: () => testKey(),
    calc: () => { sheet(vCalc(), true); sheetOnClose = () => { autoGoal(); render(); }; },
    cUnits: b => {
      const p = S.settings.prof, to = b.dataset.k;
      if (p.units === to) return;
      if (to === 'metric') { if (p.wt) p.wt = r1(num(p.wt) * 0.45359237); if (p.ft || p.inch) p.cm = r0((num(p.ft) * 12 + num(p.inch)) * 2.54); p.rate = 0.5; }
      else { if (p.wt) p.wt = r0(num(p.wt) / 0.45359237); if (p.cm) { const t = num(p.cm) / 2.54; p.ft = Math.floor(t / 12); p.inch = r0(t - p.ft * 12); } p.rate = 1; }
      p.units = to; save(); sheet(vCalc(), true);
    },
    cGoal: b => { S.settings.prof.goal = b.dataset.k; save(); sheet(vCalc(), true); },
    calcUse: b => { S.settings.kcal = +b.dataset.v; save(); closeSheet(); toast('Calorie goal set to ' + fint(S.settings.kcal) + ' kcal. Set your macros below.'); },
    calcDone: () => { closeSheet(); },
    backup: () => {
      const blob = new Blob([JSON.stringify(S)], { type: 'application/json' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'summit-backup-' + today() + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },
    restore: () => $('#restoreFile').click(),
    signIn: async b => {
      const v = auVals();
      if (!v.email || !v.password) return auMsg('Enter your email and password.');
      b.disabled = true; auMsg('Signing in…', true);
      try { setAuth(await authCall('token?grant_type=password', v)); await afterSignIn(); }
      catch (e) { auMsg(/invalid/i.test(e.message) ? 'Wrong email or password.' : /confirm/i.test(e.message) ? 'Confirm your email first: open the link we sent you, then sign in here.' : netMsg(e)); b.disabled = false; }
    },
    signUp: async b => {
      const v = auVals();
      if (!v.email || v.password.length < 6) return auMsg('Enter your email and a password of at least 6 characters.');
      b.disabled = true; auMsg('Creating your account…', true);
      try {
        const j = await authCall('signup?redirect_to=' + encodeURIComponent(location.origin + location.pathname), v);
        if (j.access_token) { setAuth(j); await afterSignIn(); }
        else { auMsg('Check your email and tap the link to confirm your account. Then come back here and sign in.', true); b.disabled = false; }
      } catch (e) { auMsg(netMsg(e)); b.disabled = false; }
    },
    forgotPw: async () => {
      const v = auVals();
      if (!v.email) return auMsg('Enter your email above, then tap Forgot password.');
      try { await authCall('recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { email: v.email }); auMsg('If that email has an account, a reset link is on its way.', true); }
      catch (e) { auMsg(/not authorized|sending|smtp/i.test(e.message) ? "Password reset emails aren't set up yet. Ask the person who runs this Summit to reset it for you." : netMsg(e)); }
    },
    setPw: async b => {
      const pw = ($('#npw') || {}).value || '', m = $('#npMsg');
      if (pw.length < 6) { m.textContent = 'Use at least 6 characters.'; return; }
      b.disabled = true;
      try { await authCall('user', { password: pw }, await token()); closeSheet(); toast('Password saved. You are signed in.'); sync(); }
      catch (e) { m.textContent = netMsg(e); b.disabled = false; }
    },
    syncNow: () => sync(),
    signOut: async b => {
      if (b.dataset.sure !== '1') {
        b.disabled = true; b.textContent = 'Syncing…';
        const ok = await sync();
        if (!ok) { b.disabled = false; b.dataset.sure = '1'; b.textContent = 'Sign out anyway'; toast('Some changes have not synced yet. Signing out now would remove them from this device.'); return; }
      }
      const t = AU && AU.access_token;
      if (t) fetch(SB_URL + '/auth/v1/logout', { method: 'POST', headers: { apikey: SB_KEY, Authorization: 'Bearer ' + t } }).catch(() => {});
      AU = null; M = null; SY = { st: '', at: 0, err: '' }; jset(AK, null); jset(MK, null);
      S = fresh(); localStorage.setItem(KEY, JSON.stringify(S));
      applyTheme(); render();
      toast('Signed out. Your data is safe in your account.');
    },
    close: () => closeSheet(),
    closeBg: (b, ev) => { if (ev.target === b) closeSheet(); },
    undo: () => { if (undoSnap) { S = undoSnap; undoSnap = null; save(); render(); $('#toast').classList.remove('on'); } }
  };

  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const f = A[b.dataset.act];
    if (!f) return;
    if (b.tagName === 'A') ev.preventDefault();
    if (b.dataset.act === 'closeBg' && ev.target !== b) return;
    f(b, ev);
  });

  let wgT;
  document.addEventListener('input', ev => {
    const el = ev.target, k = el.dataset.f;
    if (el.dataset.wg === 'target') { S.settings.wgoal.target = el.value.trim(); save(); clearTimeout(wgT); wgT = setTimeout(() => { if (autoGoal()) render(); }, 900); return; }
    if (el.dataset.cf && el.tagName !== 'SELECT') { S.settings.prof[el.dataset.cf] = el.value.trim(); save(); const r = $('#calcRes'); if (r) r.innerHTML = calcResHtml(); return; }
    if (!k) return;
    const s = S.settings;
    if (k === 'pq') { P.q = el.value; P.db = P.q.trim() ? searchDB(P.q) : null; P.dbMore = false; queueSearch(); renderPicker(true); return; }
    if (k === 'iq') { P.sel.q = el.value; refreshItem(); return; }
    if (k === 'recQ') {
      recQ = el.value;
      const q = recQ.toLowerCase(), list = Object.values(S.foods).filter(f => !q || (f.name + ' ' + f.brand).toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
      const box = $('#foodList');
      if (box) box.innerHTML = list.map(f => foodRow(f, 'editFood')).join('') || '<p class="empty">No matches.</p>';
      else render();
      return;
    }
    if (k === 'edName') { ED.name = el.value; return; }
    if (k === 'edG') { ED.cookedG = el.value; return; }
    if (k === 'bq') { ED.items[+el.dataset.i].q = num(el.value); const b = $('#edPer'); if (b) b.innerHTML = edPerHtml(true, scaleN(itemsN(ED.items), 1 / (num(ED.yields) || 1))); return; }
    if (k === 'edYields') { ED.yields = el.value; const b = $('#edPer'); if (b) b.innerHTML = edPerHtml(true, scaleN(itemsN(ED.items), 1 / (num(ED.yields) || 1))); return; }
    if (k === 'kcal') s.kcal = num(el.value);
    else if (k === 'fib') s.fib = num(el.value);
    else if (k === 'key') { s.key = el.value.replace(/\s+/g, ''); const kr = $('#keyRes'); if (kr) kr.textContent = ''; }
    else if (k.startsWith('pct.')) s.pct[k.slice(4)] = num(el.value);
    else if (k.startsWith('g.')) s.g[k.slice(2)] = num(el.value);
    save();
    const hint = $('#pctHint');
    if (hint) {
      const g = goals(), tot = (s.pct.pro || 0) + (s.pct.carb || 0) + (s.pct.fat || 0);
      if (s.mode === 'pct') { hint.classList.toggle('warn', tot !== 100); hint.textContent = tot !== 100 ? `Adds up to ${r1(tot)}%. Aim for 100%.` : `That's ${r0(g.pro)} g protein, ${r0(g.carb)} g carbs and ${r0(g.fat)} g fat.`; }
      else hint.textContent = `Those macros add up to ${fint(g.pro * 4 + g.carb * 4 + g.fat * 9)} kcal.`;
    }
  });
  document.addEventListener('change', ev => {
    const el = ev.target;
    if (el.dataset.wg === 'rate') { S.settings.prof.rate = num(el.value); save(); autoGoal(); render(); return; }
    if (el.dataset.wg === 'auto') { S.settings.wgoal.auto = el.checked; save(); autoGoal(); render(); return; }
    if (el.dataset.wg === 'target') { clearTimeout(wgT); autoGoal(); render(); return; }
    if (el.dataset.cf && el.tagName === 'SELECT') { S.settings.prof[el.dataset.cf] = el.value; save(); const r = $('#calcRes'); if (r) r.innerHTML = calcResHtml(); }
    if (el.dataset.f === 'is') { P.sel.s = +el.value; refreshItem(); }
    if (el.dataset.f === 'edUpd' && ED) ED.upd = el.checked;
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && ev.target.id === 'manCode') A.manCode();
    if (ev.key === 'Enter' && ev.target.id === 'pq') ev.target.blur();
    if (ev.key === 'Escape' && $('#sheetWrap').classList.contains('on')) closeSheet();
  });
  $('#restoreFile').addEventListener('change', async ev => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (!d || typeof d !== 'object' || !d.settings || !d.log) throw new Error('bad');
      const u = snap();
      S = Object.assign(fresh(), d);
      S.settings = Object.assign(fresh().settings, d.settings);
      save(); render();
      toast('Backup restored', u);
    } catch (e) { toast('That file is not a Summit backup.'); }
  });
  // roll the Today view over at midnight if the app stays open
  let lastDay = today();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { if (syncT) sync(); return; }
    scheduleSync(0);
    const t = today();
    if (t !== lastDay) { if (D === lastDay) D = t; lastDay = t; if (!$('#sheetWrap').classList.contains('on')) render(); }
  });

  applyTheme();
  $('#ver').textContent = 'v' + VER;
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  window.addEventListener('online', () => scheduleSync(0));
  setInterval(() => { if (document.visibilityState === 'visible') scheduleSync(0); }, 60000);
  if (syncOn()) scheduleSync(0);
  if (pwReset && AU) sheet(vNewPw());
  window.__summit = { S: () => S, sync, fromUSDA, fromOFF, lookupBarcode, searchUSDA };
}
