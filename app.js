/* Тестове – приложение (учители и ученици) */
'use strict';

const C = window.APP_CONFIG;
const S = { token: null, exp: 0, user: null, bank: null, imgCache: {}, exam: null };
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const app = () => $('#app');

const TYPES = {
  single: 'Един верен отговор', multi: 'Няколко верни отговора', short: 'Кратък отговор', number: 'Число',
  output: 'Какво ще изведе кодът', match: 'Свързване', table: 'Таблица за попълване',
  code_js: 'Писане на код (JavaScript)', code_web: 'Писане на код (HTML/CSS)', open: 'Свободен отговор'
};
const LEVELS = { 1: 'лесен', 2: 'среден', 3: 'труден' };

/* ---------- Помощни ---------- */

function esc(s) {
  return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('bg-BG') + ' ' + d.toLocaleTimeString('bg-BG', { hour: '2-digit', minute: '2-digit' });
}
function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast' + (err ? ' err' : '');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.add('hidden'), err ? 6000 : 2500);
}
function modal(html, wide) {
  const box = $('#modal-box');
  box.className = 'modal-box' + (wide ? ' wide' : '');
  box.innerHTML = html;
  $('#modal').classList.remove('hidden');
  return box;
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modal-box').innerHTML = ''; }
function ask(question, okText = 'Да', cancelText = 'Отказ') {
  return new Promise(resolve => {
    const box = modal(`<p>${question}</p><div class="actions"><span class="spacer"></span>
      <button data-r="0">${esc(cancelText)}</button><button class="primary" data-r="1">${esc(okText)}</button></div>`);
    box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { closeModal(); resolve(b.dataset.r === '1'); });
  });
}
async function busy(btn, fn) {
  if (btn) btn.disabled = true;
  try { return await fn(); }
  catch (e) { toast(e.message, true); throw e; }
  finally { if (btn) btn.disabled = false; }
}
function download(name, text, mime) {
  const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- Връзка с бекенда ---------- */

async function api(action, data) {
  if (window.MOCK) return window.MOCK(action, data || {}, S.user ? S.user.email : S.mockEmail);
  if (!S.token || Date.now() / 1000 > S.exp - 30) await relogin();
  let res;
  try {
    res = await fetch(C.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, data: data || {}, token: S.token })
    });
  } catch (e) {
    throw new Error('Няма връзка със сървъра. Проверете интернет връзката.');
  }
  const j = await res.json();
  if (!j.ok) {
    if (/^AUTH:/.test(j.error)) { S.token = null; sessionStorage.removeItem('tok'); }
    if (/^NOACCESS:/.test(j.error)) { showNoAccess(); }
    throw new Error(j.error.replace(/^(AUTH|NOACCESS): /, ''));
  }
  return j.data;
}

/* ---------- Вход с Google ---------- */

function decodeJwt(t) {
  const p = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(decodeURIComponent(atob(p).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')));
}
function setToken(tok) {
  const p = decodeJwt(tok);
  S.token = tok;
  S.exp = p.exp;
  sessionStorage.setItem('tok', tok);
}
function initGis(cb) {
  const wait = () => {
    if (!window.google || !google.accounts || !google.accounts.id) return setTimeout(wait, 100);
    google.accounts.id.initialize({
      client_id: C.CLIENT_ID, hd: C.DOMAIN, auto_select: true, cancel_on_tap_outside: false,
      callback: r => {
        setToken(r.credential);
        if (S.onLogin) { const f = S.onLogin; S.onLogin = null; f(); }
        else if (!S.user && cb) cb();
      }
    });
    S.gisReady = true;
    cb && S.token && cb();
  };
  wait();
}
function renderGisButton(el) {
  const go = () => {
    if (!S.gisReady) return setTimeout(go, 100); // първо initialize(), после бутонът
    google.accounts.id.renderButton(el, { theme: 'filled_blue', size: 'large', text: 'signin_with', shape: 'pill', locale: 'bg' });
  };
  go();
}
function relogin() {
  return new Promise(resolve => {
    S.onLogin = () => { closeModal(); resolve(); };
    const box = modal(`<h3>Влезте отново</h3><p class="muted">Входът ви е изтекъл. Отговорите ви са запазени на това устройство.</p><div id="gbtn2"></div>`);
    renderGisButton($('#gbtn2', box));
    try { if (S.gisReady) google.accounts.id.prompt(); } catch (e) {}
  });
}
function logout() {
  sessionStorage.removeItem('tok');
  S.token = null; S.user = null;
  try { google.accounts.id.disableAutoSelect(); } catch (e) {}
  location.hash = '';
  location.reload();
}
function showLogin() {
  $('#nav').innerHTML = ''; $('#who').innerHTML = '';
  app().innerHTML = `<div class="login"><div class="card">
    <h1>Вход</h1>
    <p class="muted">Влезте с училищния си акаунт<br><b>@${esc(C.DOMAIN)}</b></p>
    <div id="gbtn" style="display:flex;justify-content:center;margin:20px 0"></div>
    <p class="small muted">${esc(C.SCHOOL || '')}</p></div></div>`;
  if (window.MOCK) {
    $('#gbtn').innerHTML = `<select id="mockuser">${window.MOCK_USERS.map(u => `<option>${u}</option>`).join('')}</select>
      <button class="primary" id="mocklogin">Вход (проба)</button>`;
    $('#mocklogin').onclick = () => { S.mockEmail = $('#mockuser').value; start(); };
    return;
  }
  renderGisButton($('#gbtn'));
}
function showNoAccess() {
  app().innerHTML = `<div class="login"><div class="card"><h1>Нямате достъп</h1>
    <p class="muted">Акаунтът ви не е добавен в системата. Обърнете се към учителя си.</p>
    <button onclick="logout()">Изход</button></div></div>`;
}

/* ---------- Старт и навигация ---------- */

async function start() {
  try {
    S.user = await api('me');
  } catch (e) {
    if (!S.user) { if (/достъп/i.test(e.message)) showNoAccess(); else showLogin(); return; }
  }
  const t = S.user.role !== 'student';
  const links = t
    ? [['#/bank', 'Банка с въпроси'], ['#/tests', 'Тестове'], ['#/students', 'Ученици']].concat(S.user.role === 'admin' ? [['#/teachers', 'Учители']] : [])
    : [['#/home', 'Моите тестове']];
  $('#nav').innerHTML = links.map(([h, l]) => `<a href="${h}">${l}</a>`).join('');
  $('#who').innerHTML = `<span>${esc(S.user.name)}</span><button class="small" onclick="logout()">Изход</button>`;
  if (!location.hash || location.hash === '#/') location.hash = t ? '#/tests' : '#/home';
  route();
}

window.addEventListener('hashchange', () => route());

async function route() {
  if (!S.user) return;
  if (S.exam && !location.hash.startsWith('#/exam/')) { exitExamMode(); }
  const h = location.hash.slice(2).split('/');
  $$('#nav a').forEach(a => a.classList.toggle('active', location.hash.startsWith(a.getAttribute('href'))));
  const teacher = S.user.role !== 'student';
  try {
    if (teacher) {
      if (h[0] === 'bank') return await viewBank();
      if (h[0] === 'q') return await viewQuestionEditor(h[1]);
      if (h[0] === 'tests') return await viewTests();
      if (h[0] === 't' && h[2] === 'edit') return await viewTestEditor(h[1]);
      if (h[0] === 't' && h[1] === 'new') return await viewTestEditor();
      if (h[0] === 't') return await viewResults(h[1]);
      if (h[0] === 'a') return await viewAttempt(h[1]);
      if (h[0] === 'students') return await viewStudents();
      if (h[0] === 'teachers') return await viewTeachers();
      location.hash = '#/tests';
    } else {
      if (h[0] === 'exam') return await viewExam(h[1]);
      if (h[0] === 'review') return await viewReview(h[1]);
      return await viewHome();
    }
  } catch (e) {
    app().innerHTML = `<div class="card"><b>Грешка:</b> ${esc(e.message)}</div>`;
  }
}

/* ---------- Изобразяване на текст: код, таблици, картинки ---------- */

function inline(s) {
  return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
}
function rich(text) {
  if (!text) return '';
  const out = [];
  const re = /```(\w*)\n?([\s\S]*?)```/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    out.push(richBlock(text.slice(last, m.index)));
    out.push(`<pre class="code"><code>${esc(m[2].replace(/\n$/, ''))}</code></pre>`);
    last = re.lastIndex;
  }
  out.push(richBlock(text.slice(last)));
  return `<div class="qtext">${out.join('')}</div>`;
}
function richBlock(t) {
  const lines = t.split('\n');
  const html = [];
  let para = [], tbl = [];
  const flushP = () => { if (para.length) html.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; };
  const flushT = () => {
    if (tbl.length >= 2) {
      const rows = tbl.map(l => l.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map(c => c.trim()))
        .filter(r => !r.every(c => /^:?-{2,}:?$/.test(c)));
      html.push('<table>' + rows.map((r, i) => '<tr>' + r.map(c => i === 0 ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</table>');
    } else para.push(...tbl);
    tbl = [];
  };
  lines.forEach(l => {
    if (l.includes('|') && l.split('|').length >= 2 && l.trim()) { flushP(); tbl.push(l); }
    else if (!l.trim()) { flushT(); flushP(); }
    else { flushT(); para.push(l); }
  });
  flushT(); flushP();
  return html.join('');
}
function imgTag(id, cls = 'qimg') {
  return id ? `<img class="${cls}" data-img="${esc(id)}" alt="картинка">` : '';
}
async function hydrateImages(root) {
  for (const img of $$('img[data-img]', root)) {
    const id = img.dataset.img;
    try {
      if (!S.imgCache[id]) S.imgCache[id] = (await api('img.get', { id })).dataUrl;
      img.src = S.imgCache[id];
      img.onclick = () => modal(`<img src="${img.src}" style="max-width:100%"><div class="actions"><span class="spacer"></span><button onclick="closeModal()">Затвори</button></div>`, true);
    } catch (e) { img.alt = 'Картинката не се зареди'; }
  }
}
function codeBlock(code) { return code ? `<pre class="code"><code>${esc(code)}</code></pre>` : ''; }
function codeArea(attrs, value) {
  return `<textarea class="code" spellcheck="false" autocomplete="off" autocapitalize="off" ${attrs}>${esc(value || '')}</textarea>`;
}
function enableTab(root) {
  $$('textarea.code', root).forEach(ta => ta.addEventListener('keydown', e => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ta.selectionStart;
      ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(ta.selectionEnd);
      ta.selectionStart = ta.selectionEnd = s + 2;
      ta.dispatchEvent(new Event('input'));
    }
  }));
}

/* ---------- Въпрос: изглед за решаване / преглед ---------- */

/**
 * mode: 'exam' (ученикът отговаря), 'review' (само четене, с ключ ако има).
 * ans: текущ отговор; key: верен отговор (само при review).
 */
function itemHtml(it, ans, mode, key) {
  const ro = mode !== 'exam';
  const k = it.key_id;
  let body = '';
  const head = `<div class="row" style="align-items:center"><h3 style="margin:0">Въпрос ${it.n}</h3>
    <span class="fit muted small">${it.points} т.</span></div>`;
  const common = rich(it.text) + imgTag(it.image) + codeBlock(it.code);
  switch (it.type) {
    case 'single':
    case 'multi': {
      const sel = it.type === 'multi' ? (ans || []).map(Number) : (ans === undefined || ans === null || ans === '' ? [] : [Number(ans)]);
      const corr = key ? key.correct : [];
      body = it.options.map((o, i) => {
        let cls = sel.includes(i) ? ' sel' : '';
        if (key) cls += corr.includes(i) ? ' right' : (sel.includes(i) ? ' wrong' : '');
        return `<label class="opt${cls}"><input type="${it.type === 'multi' ? 'checkbox' : 'radio'}" name="${k}" value="${i}" ${sel.includes(i) ? 'checked' : ''} ${ro ? 'disabled' : ''}>
          <span>${String.fromCharCode(1072 + i)}) ${inline(o.text)}${imgTag(o.image)}</span></label>`;
      }).join('');
      if (it.type === 'multi' && !ro) body = '<p class="small muted">Изберете всички верни отговори.</p>' + body;
      break;
    }
    case 'short':
    case 'number':
      body = `<input data-k="${k}" ${it.type === 'number' ? 'inputmode="decimal"' : ''} class="${it.type === 'short' ? 'code' : ''}" value="${esc(ans || '')}" ${ro ? 'disabled' : ''} placeholder="Вашият отговор" autocomplete="off" spellcheck="false">`;
      if (key) body += `<p class="small">Верен отговор: <code>${esc(it.type === 'number' ? key.answer : (key.answers || []).join('  или  '))}</code></p>`;
      break;
    case 'output':
      body = `<label>Какво ще се изведе (всеки ред на нов ред):</label>${codeArea(`data-k="${k}" rows="4" style="min-height:90px" ${ro ? 'disabled' : ''}`, ans)}`;
      if (key) body += `<p class="small">Верен отговор:</p>${codeBlock(key.expected)}`;
      break;
    case 'match': {
      const a = ans || [];
      body = it.lefts.map((l, i) => `<div class="match-row"><div class="left">${inline(l)}</div>
        <select data-k="${k}" data-i="${i}" ${ro ? 'disabled' : ''}><option value="">– изберете –</option>
        ${it.rights.map((r, j) => `<option value="${j}" ${String(a[i]) === String(j) ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
        ${key ? `<span class="fit tag ${Number(a[i]) === key.matchKey[i] ? 'ok' : 'bad'}">${esc(it.rights[key.matchKey[i]])}</span>` : ''}</div>`).join('');
      break;
    }
    case 'table': {
      const a = ans || {};
      body = `<table class="grid fill">${it.rows.map((r, ri) => `<tr>${r.map(c => {
        const tag = it.header && ri === 0 ? 'th' : 'td';
        if (c && c.blank) {
          const v = a[c.blank] || '';
          const right = key ? String(key.blanks[c.blank]) : null;
          return `<${tag}><input data-k="${k}" data-b="${c.blank}" value="${esc(v)}" ${ro ? 'disabled' : ''} autocomplete="off">${right !== null ? `<div class="small ${v.trim().toLowerCase() === right.toLowerCase() ? 'muted' : ''}">✔ ${esc(right)}</div>` : ''}</${tag}>`;
        }
        return `<${tag}>${inline(c)}</${tag}>`;
      }).join('')}</tr>`).join('')}</table>`;
      break;
    }
    case 'code_js':
      body = (it.tests && it.tests.length ? `<p class="small muted">Примерни проверки: ${it.tests.map(t => `<code>${esc(t.expr)}</code> → <code>${esc(t.expected)}</code>`).join(', ')}</p>` : '') +
        codeArea(`data-k="${k}" ${ro ? 'disabled' : ''}`, ans === undefined ? it.starter : ans) +
        (!ro && it.tests && it.tests.length ? `<div class="actions"><button data-run="${k}">Провери с примерите</button><span class="small" id="run-${k}"></span></div>` : '');
      break;
    case 'code_web':
      body = codeArea(`data-k="${k}" ${ro ? 'disabled' : ''}`, ans === undefined ? it.starter : ans) +
        (!ro ? `<div class="actions"><button data-preview="${k}">Виж как изглежда</button></div><iframe class="preview hidden" id="pv-${k}" sandbox></iframe>` : '');
      break;
    case 'open':
      body = `<textarea data-k="${k}" rows="6" ${ro ? 'disabled' : ''}>${esc(ans || '')}</textarea>`;
      break;
  }
  return `<div class="card q" data-item="${k}">${head}${common}${body}</div>`;
}

/** Взима отговора от DOM на един въпрос. */
function readAnswer(card, it) {
  const k = it.key_id;
  switch (it.type) {
    case 'single': { const c = $(`input[name="${k}"]:checked`, card); return c ? Number(c.value) : ''; }
    case 'multi': return $$(`input[name="${k}"]:checked`, card).map(c => Number(c.value));
    case 'match': return $$('select', card).map(s => s.value === '' ? '' : Number(s.value));
    case 'table': { const o = {}; $$('input[data-b]', card).forEach(i => o[i.dataset.b] = i.value); return o; }
    default: { const el = $(`[data-k="${k}"]`, card); return el ? el.value : ''; }
  }
}
function isAnswered(it, a) {
  if (a === undefined || a === null || a === '') return false;
  if (Array.isArray(a)) return a.some(x => x !== '' && x !== null);
  if (typeof a === 'object') return Object.values(a).some(v => String(v).trim());
  if (it.type === 'code_js' || it.type === 'code_web') return String(a).trim() !== String(it.starter || '').trim();
  return String(a).trim() !== '';
}

/* ---------- Изпълнение на код (в браузъра, изолирано) ---------- */

const WORKER_SRC = `
const post = self.postMessage.bind(self);
self.onmessage = e => {
  const { code, tests, nonce } = e.data;
  const fmt = v => { if (typeof v === 'string') return v; if (v === undefined) return 'undefined';
    try { return JSON.stringify(v); } catch (x) { return String(v); } };
  const res = tests.map(t => {
    try {
      const logs = []; const console = { log: (...a) => logs.push(a.map(fmt).join(' ')) };
      const v = (new Function('console', code + '\\n;return (' + t.expr + ');'))(console);
      return { got: fmt(v) };
    } catch (err) { return { got: 'Грешка: ' + err.message }; }
  });
  post({ nonce, res });
};`;
function normCmp(a, b) {
  const n = s => String(s).replace(/\s+/g, '').replace(/^"(.*)"$/, '$1').replace(/'/g, '"');
  return n(a) === n(b);
}
function runJsTests(code, tests, timeoutMs = 2000) {
  return new Promise(resolve => {
    const w = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })));
    const timer = setTimeout(() => { w.terminate(); resolve(tests.map(t => ({ ...t, got: 'Прекъснато: безкраен цикъл или твърде бавно', pass: false }))); }, timeoutMs);
    const nonce = Math.random().toString(36).slice(2) + Date.now();
    w.onmessage = e => {
      if (!e.data || e.data.nonce !== nonce) return; // съобщение не от проверката
      clearTimeout(timer); w.terminate();
      const res = e.data.res;
      resolve(tests.map((t, i) => ({ ...t, got: res[i].got, pass: normCmp(res[i].got, t.expected) })));
    };
    w.postMessage({ code, tests: tests.map(t => ({ expr: t.expr })), nonce });
  });
}
function runWebChecks(html, checks, iframe) {
  return new Promise(resolve => {
    iframe.setAttribute('sandbox', 'allow-same-origin'); // без скриптове на ученика
    iframe.onload = () => {
      const doc = iframe.contentDocument;
      const res = checks.map(c => {
        try {
          const els = doc.querySelectorAll(c.selector);
          if (c.count !== undefined && c.count !== '' && c.count !== null) {
            return { ...c, pass: els.length === Number(c.count), got: els.length + ' бр.' };
          }
          if (!els.length) return { ...c, pass: false, got: 'няма такъв елемент' };
          if (c.prop) {
            const probe = doc.createElement('div');
            probe.style.setProperty(c.prop, c.value);
            doc.body.appendChild(probe);
            const want = iframe.contentWindow.getComputedStyle(probe).getPropertyValue(c.prop);
            probe.remove();
            const got = iframe.contentWindow.getComputedStyle(els[0]).getPropertyValue(c.prop);
            return { ...c, pass: got === want || got === c.value, got };
          }
          if (c.text) return { ...c, pass: Array.from(els).some(e => e.textContent.includes(c.text)), got: els[0].textContent.slice(0, 40) };
          return { ...c, pass: true, got: els.length + ' бр.' };
        } catch (e) { return { ...c, pass: false, got: 'Грешка: ' + e.message }; }
      });
      resolve(res);
    };
    iframe.srcdoc = html;
  });
}

/* ================= УЧЕНИК ================= */

async function viewHome() {
  app().innerHTML = '<div class="center muted">Зареждане…</div>';
  const tests = await api('s.tests');
  const rows = tests.map(t => {
    const a = t.attempt;
    let st, btn = '';
    if (!a && t.open) { st = '<span class="tag">отворен</span>'; btn = `<button class="primary" onclick="location.hash='#/exam/${t.id}'">Започни</button>`; }
    else if (a && a.status === 'started' && t.open) { st = '<span class="tag warn">започнат</span>'; btn = `<button class="primary" onclick="location.hash='#/exam/${t.id}'">Продължи</button>`; }
    else if (a && a.grade && t.released) { st = `<span class="tag ok">${esc(a.grade)}</span>`; btn = `<button onclick="location.hash='#/review/${t.id}'">Преглед</button>`; }
    else if (a) st = '<span class="tag">предаден, чака резултат</span>';
    else st = '<span class="tag bad">затворен</span>';
    return `<div class="card"><div class="row" style="align-items:center">
      <div class="grow"><b>${esc(t.title)}</b><div class="small muted">${esc(t.subject)} · ${fmtDate(t.start)} – ${fmtDate(t.end)} · ${t.duration} мин.</div></div>
      <div class="fit">${st}</div><div class="fit">${btn}</div></div></div>`;
  }).join('');
  app().innerHTML = `<h1>Моите тестове</h1>${rows || '<div class="card muted">В момента няма отворени тестове за вас.</div>'}`;
}

async function viewReview(testId) {
  const list = await api('s.tests');
  const t = list.find(x => x.id === testId);
  if (!t || !t.attempt) throw new Error('Няма резултат.');
  const r = await api('s.review', { testId });
  renderReview(r, false);
}

function renderReview(r, teacher) {
  const leaves = (r.events || []).filter(e => ['blur', 'hidden', 'fullscreen-exit'].includes(e.e)).length;
  app().innerHTML = `
    <div class="print-only"><b>${esc(C.SCHOOL || '')}</b></div>
    <div class="card">
      <h1>${esc(r.test.title)}</h1>
      <div class="row">
        <div><label>Ученик</label><b>${esc(r.name)}</b><div class="small muted">${esc(r.email)} · ${esc(r.class || '')}</div></div>
        <div><label>Започнат / предаден</label>${fmtDate(r.started)}<br>${fmtDate(r.submitted) || '<span class="tag warn">не е предаден</span>'}</div>
        <div><label>Точки</label><b id="pts">${r.score === '' ? '–' : r.score} / ${r.max || '–'}</b></div>
        <div><label>Оценка</label><span class="grade-big">${esc(r.grade || '–')}</span></div>
        ${teacher ? `<div><label>Излизания от теста</label><b>${leaves}</b></div>` : ''}
      </div>
      <div class="actions no-print">${teacher ? `<button onclick="history.back()">← Назад</button>` : ''}<span class="spacer"></span><button onclick="window.print()">Печат / PDF</button></div>
    </div>
    <div id="items"></div>
    ${teacher ? `<div class="card"><h3>Действия по време на теста</h3><table class="grid small">${(r.events || []).map(e => `<tr><td>${fmtDate(e.t)}:${new Date(e.t).getSeconds().toString().padStart(2, '0')}</td><td>${esc(eventName(e.e))}</td></tr>`).join('')}</table></div>` : ''}`;
  const box = $('#items');
  if (!r.items.length) { box.innerHTML = '<div class="card muted">Учителят е публикувал само оценката.</div>'; return; }
  box.innerHTML = r.items.map(x => {
    const it = x.q;
    const got = x.manual !== undefined && x.manual !== null && x.manual !== '' ? Number(x.manual) : (x.auto && !x.auto.pending ? x.auto.points : null);
    return itemHtml(it, x.answer, 'review', x.key).replace('</h3>', `</h3><span class="fit tag ${got === null ? 'warn' : got >= it.points ? 'ok' : got > 0 ? 'warn' : 'bad'}">${got === null ? 'чака проверка' : got + ' / ' + it.points + ' т.'}</span>`);
  }).join('');
  hydrateImages(box);
}
function eventName(e) {
  return { start: 'Започна теста', hidden: 'Скри прозореца (друго приложение/раздел)', blur: 'Излезе от прозореца',
    'fullscreen-exit': 'Излезе от цял екран', 'paste-blocked': 'Опит за поставяне на текст', 'copy-blocked': 'Опит за копиране',
    back: 'Върна се в теста', submit: 'Предаде', autosubmit: 'Автоматично предаване (изтекло време)' }[e] || e;
}

/* ---------- Решаване на тест ---------- */

async function viewExam(testId) {
  app().innerHTML = '<div class="center muted">Подготвям вашия вариант…</div>';
  if (!window.MOCK && S.exp - Date.now() / 1000 < 50 * 60) {
    // Входът трябва да издържи целия тест
    await new Promise(res => {
      S.onLogin = () => { closeModal(); res(); };
      const box = modal(`<h3>Преди да започнете</h3><p>Потвърдете входа си, за да не изтече по време на теста.</p><div id="gb3"></div>`);
      renderGisButton($('#gb3', box));
    });
  }
  const v = await api('s.start', { testId });
  const local = JSON.parse(localStorage.getItem('ans_' + v.attemptId) || '{}');
  S.exam = {
    id: v.attemptId, testId, title: v.title, items: v.items, answers: Object.assign({}, v.answers, local),
    deadline: new Date(v.deadline).getTime(), offset: new Date(v.serverNow).getTime() - Date.now(),
    cur: 0, dirty: {}, events: [], settings: v.settings, submitting: false
  };
  enterExamMode();
  renderExam();
}

function enterExamMode() {
  document.body.classList.add('exam');
  const E = S.exam;
  const ev = name => { if (S.exam && !S.exam.submitting) { E.events.push({ t: new Date().toISOString(), e: name }); } };
  E.handlers = {
    vis: () => document.hidden ? ev('hidden') : ev('back'),
    blur: () => ev('blur'),
    fs: () => { if (!document.fullscreenElement && E.settings.fullscreen) { ev('fullscreen-exit'); showFsOverlay(); } },
    before: e => { if (S.exam && !S.exam.submitting) { e.preventDefault(); e.returnValue = ''; } },
    copy: e => { if (!e.target.closest || !e.target.closest('textarea,input')) { e.preventDefault(); ev('copy-blocked'); } },
    ctx: e => e.preventDefault()
  };
  document.addEventListener('visibilitychange', E.handlers.vis);
  window.addEventListener('blur', E.handlers.blur);
  document.addEventListener('fullscreenchange', E.handlers.fs);
  window.addEventListener('beforeunload', E.handlers.before);
  document.addEventListener('copy', E.handlers.copy);
  document.addEventListener('contextmenu', E.handlers.ctx);
  E.tick = setInterval(examTick, 1000);
  E.saver = setInterval(() => saveExam(false), 15000);
  if (E.settings.fullscreen && document.documentElement.requestFullscreen && !document.fullscreenElement) {
    showFsOverlay(true);
  }
}
function exitExamMode() {
  const E = S.exam;
  if (!E) return;
  document.removeEventListener('visibilitychange', E.handlers.vis);
  window.removeEventListener('blur', E.handlers.blur);
  document.removeEventListener('fullscreenchange', E.handlers.fs);
  window.removeEventListener('beforeunload', E.handlers.before);
  document.removeEventListener('copy', E.handlers.copy);
  document.removeEventListener('contextmenu', E.handlers.ctx);
  clearInterval(E.tick); clearInterval(E.saver);
  document.body.classList.remove('exam');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  S.exam = null;
}
function showFsOverlay(first) {
  const box = modal(`<h3>${first ? 'Тестът се решава на цял екран' : 'Излязохте от цял екран'}</h3>
    <p>${first ? 'Всяко излизане от прозореца на теста се записва и учителят го вижда.' : 'Излизането е записано. Върнете се, за да продължите.'}</p>
    <div class="actions"><span class="spacer"></span><button class="primary" id="fsgo">${first ? 'Започни' : 'Върни се в теста'}</button></div>`);
  $('#fsgo', box).onclick = () => { document.documentElement.requestFullscreen().catch(() => {}); closeModal(); };
}

function examTick() {
  const E = S.exam;
  if (!E) return;
  const left = Math.max(0, Math.floor((E.deadline - (Date.now() + E.offset)) / 1000));
  const el = $('#timer');
  if (el) {
    el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    el.classList.toggle('low', left < 120);
  }
  if (left <= 0 && !E.submitting) submitExam(true);
}

function renderExam() {
  const E = S.exam;
  const it = E.items[E.cur];
  const oneByOne = E.settings.oneByOne !== false;
  const nav = E.items.map((x, i) => `<button class="${i === E.cur ? 'cur' : ''} ${isAnswered(x, E.answers[x.key_id]) ? 'done' : ''}" data-go="${i}">${i + 1}</button>`).join('');
  const shown = oneByOne ? [it] : E.items;
  app().innerHTML = `
    <div class="exam-bar"><span class="title">${esc(E.title)}</span><span class="saved" id="saved"></span><span class="timer" id="timer">–:–</span></div>
    <div class="qnav">${nav}</div>
    <div id="qs">${shown.map(x => itemHtml(x, E.answers[x.key_id], 'exam')).join('')}</div>
    <div class="actions">
      ${oneByOne ? `<button id="prev" ${E.cur === 0 ? 'disabled' : ''}>← Предишен</button><button id="next" ${E.cur === E.items.length - 1 ? 'disabled' : ''}>Следващ →</button>` : ''}
      <span class="spacer"></span><button class="primary" id="submit">Предай теста</button>
    </div>`;
  examTick();
  const qs = $('#qs');
  enableTab(qs);
  hydrateImages(qs);
  const onChange = card => {
    const x = E.items.find(i => i.key_id === card.dataset.item);
    E.answers[x.key_id] = readAnswer(card, x);
    E.dirty[x.key_id] = true;
    localStorage.setItem('ans_' + E.id, JSON.stringify(E.answers));
    const b = $(`.qnav [data-go="${E.items.indexOf(x)}"]`);
    if (b) b.classList.toggle('done', isAnswered(x, E.answers[x.key_id]));
    $$('.opt', card).forEach(o => o.classList.toggle('sel', $('input', o).checked));
  };
  $$('.card.q', qs).forEach(card => {
    card.addEventListener('input', () => onChange(card));
    card.addEventListener('change', () => onChange(card));
    $$('textarea.code, input.code', card).forEach(ta => ta.addEventListener('paste', e => {
      e.preventDefault(); E.events.push({ t: new Date().toISOString(), e: 'paste-blocked' }); toast('Поставянето на текст е забранено.', true);
    }));
  });
  $$('[data-run]', qs).forEach(b => b.onclick = async () => {
    const x = E.items.find(i => i.key_id === b.dataset.run);
    const res = await runJsTests(E.answers[x.key_id] !== undefined ? E.answers[x.key_id] : x.starter, x.tests);
    $('#run-' + x.key_id).innerHTML = res.map(r => `<span class="tag ${r.pass ? 'ok' : 'bad'}">${esc(r.expr)} → ${esc(r.got)}</span>`).join(' ');
  });
  $$('[data-preview]', qs).forEach(b => b.onclick = () => {
    const x = E.items.find(i => i.key_id === b.dataset.preview);
    const fr = $('#pv-' + x.key_id);
    fr.classList.remove('hidden');
    fr.srcdoc = E.answers[x.key_id] !== undefined ? E.answers[x.key_id] : x.starter;
  });
  $$('[data-go]').forEach(b => b.onclick = () => go(Number(b.dataset.go)));
  if ($('#prev')) $('#prev').onclick = () => go(E.cur - 1);
  if ($('#next')) $('#next').onclick = () => go(E.cur + 1);
  $('#submit').onclick = async () => {
    const empty = E.items.filter(x => !isAnswered(x, E.answers[x.key_id])).length;
    if (await ask(empty ? `Имате <b>${empty}</b> въпроса без отговор. Сигурни ли сте, че искате да предадете?` : 'Да предам ли теста? След това не може да се променя.', 'Предай'))
      submitExam(false);
  };
  function go(i) { saveExam(false); E.cur = Math.max(0, Math.min(E.items.length - 1, i)); renderExam(); window.scrollTo(0, 0); }
}

async function saveExam(force) {
  const E = S.exam;
  if (!E || E.submitting) return;
  const keys = Object.keys(E.dirty);
  if (!keys.length && !E.events.length && !force) return;
  const answers = {};
  keys.forEach(k => answers[k] = E.answers[k]);
  const events = E.events.splice(0);
  E.dirty = {};
  try {
    await api('s.save', { attemptId: E.id, answers, events });
    const s = $('#saved'); if (s) s.textContent = 'Запазено ' + new Date().toLocaleTimeString('bg-BG', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    keys.forEach(k => E.dirty[k] = true);
    E.events.unshift(...events);
    const s = $('#saved'); if (s) s.textContent = 'Няма връзка – отговорите са пазени на устройството';
  }
}

async function submitExam(auto) {
  const E = S.exam;
  if (!E || E.submitting) return;
  E.submitting = true;
  E.events.push({ t: new Date().toISOString(), e: auto ? 'autosubmit' : 'submit' });
  app().innerHTML = '<div class="center">Предаване…</div>';
  for (let i = 0; i < 5; i++) {
    try {
      await api('s.submit', { attemptId: E.id, answers: E.answers, events: E.events });
      localStorage.removeItem('ans_' + E.id);
      exitExamMode();
      app().innerHTML = `<div class="login"><div class="card"><h1>Тестът е предаден</h1>
        <p>${auto ? 'Времето изтече и отговорите ви бяха предадени автоматично.' : 'Отговорите ви са записани.'}</p>
        <p class="muted">Резултатът ще се появи в „Моите тестове“, когато учителят го публикува.</p>
        <button onclick="location.hash='#/home'">Към моите тестове</button></div></div>`;
      return;
    } catch (e) {
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  E.submitting = false;
  app().innerHTML = `<div class="card"><h3>Неуспешно предаване</h3><p>Няма връзка със сървъра. Отговорите са запазени на това устройство.</p>
    <button class="primary" onclick="submitExam(${auto})">Опитай отново</button></div>`;
}

/* ================= УЧИТЕЛ ================= */

async function loadBank(force) {
  if (!S.bank || force) S.bank = await api('q.list');
  return S.bank;
}
function uniq(arr) { return Array.from(new Set(arr.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'bg')); }

async function viewBank() {
  app().innerHTML = '<div class="center muted">Зареждане…</div>';
  const bank = await loadBank(true);
  const subjects = uniq(bank.map(q => q.subject));
  app().innerHTML = `
    <div class="row" style="align-items:center"><h1 class="grow" style="margin:0">Банка с въпроси <span class="muted small">(${bank.length})</span></h1>
      <button class="fit primary" onclick="location.hash='#/q/new'">+ Нов въпрос</button>
      <button class="fit" id="imp">Внос от JSON</button></div>
    <div class="card row">
      <div><label>Предмет</label><select id="fs"><option value="">Всички</option>${subjects.map(s => `<option>${esc(s)}</option>`).join('')}</select></div>
      <div><label>Тема</label><select id="ft"><option value="">Всички</option></select></div>
      <div><label>Вид</label><select id="fy"><option value="">Всички</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label>Трудност</label><select id="fl"><option value="">Всички</option>${Object.entries(LEVELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div class="grow"><label>Търсене</label><input id="fq" placeholder="дума от условието"></div>
    </div>
    <div id="list"></div>`;
  const draw = () => {
    const f = { s: $('#fs').value, t: $('#ft').value, y: $('#fy').value, l: $('#fl').value, q: $('#fq').value.toLowerCase() };
    const topics = uniq(bank.filter(q => !f.s || q.subject === f.s).map(q => q.topic));
    const ft = $('#ft');
    if (ft.dataset.for !== f.s) { ft.innerHTML = '<option value="">Всички</option>' + topics.map(t => `<option>${esc(t)}</option>`).join(''); ft.dataset.for = f.s; f.t = ''; }
    const list = bank.filter(q => (!f.s || q.subject === f.s) && (!f.t || q.topic === f.t) && (!f.y || q.type === f.y) &&
      (!f.l || String(q.level) === f.l) && (!f.q || (q.data.text || '').toLowerCase().includes(f.q)));
    $('#list').innerHTML = list.map(q => `<div class="card"><div class="row" style="align-items:flex-start">
      <div class="grow"><div class="small"><span class="tag">${esc(q.subject)}</span><span class="tag">${esc(q.topic)}</span>
        <span class="tag">${TYPES[q.type]}</span><span class="tag">${LEVELS[q.level] || ''}</span><span class="tag">${q.points} т.</span>
        ${q.data.params && Object.keys(q.data.params).length ? '<span class="tag warn">с параметри</span>' : ''}
        ${q.owner !== S.user.email ? `<span class="tag">от ${esc(q.owner)}</span>` : ''}</div>
        <div style="margin-top:6px">${esc((q.data.text || '').slice(0, 220))}${(q.data.text || '').length > 220 ? '…' : ''}</div></div>
      <div class="fit"><button onclick="location.hash='#/q/${q.id}'">Отвори</button></div></div></div>`).join('') ||
      '<div class="card muted">Няма въпроси по този филтър.</div>';
  };
  ['#fs', '#ft', '#fy', '#fl'].forEach(s => $(s).onchange = draw);
  $('#fq').oninput = draw;
  draw();
  $('#imp').onclick = () => {
    const box = modal(`<h3>Внос на въпроси</h3><p class="small muted">Поставете масив с въпроси във формат JSON (същия като на примерните въпроси).</p>
      <textarea class="code" id="impj" style="min-height:260px"></textarea>
      <div class="actions"><span class="spacer"></span><button onclick="closeModal()">Отказ</button><button class="primary" id="impgo">Внеси</button></div>`);
    $('#impgo', box).onclick = async e => busy(e.target, async () => {
      const arr = JSON.parse($('#impj').value);
      for (const q of arr) await api('q.save', q);
      closeModal(); toast(`Внесени ${arr.length} въпроса.`); viewBank();
    });
  };
}

/* ---------- Редактор на въпрос ---------- */

function paramsToText(p) {
  return Object.entries(p || {}).map(([k, v]) => v.list ? `${k} = ${v.list.join(', ')}` : `${k} = ${v.min}..${v.max}${v.step && Number(v.step) !== 1 ? ' стъпка ' + v.step : ''}`).join('\n');
}
function textToParams(t) {
  const out = {};
  t.split('\n').map(l => l.trim()).filter(Boolean).forEach(l => {
    const m = l.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
    if (!m) throw new Error('Неразбран параметър: ' + l);
    const r = m[2].match(/^(-?[\d.]+)\s*\.\.\s*(-?[\d.]+)(?:\s*(?:стъпка|step)\s*([\d.]+))?$/);
    if (r) out[m[1]] = { min: Number(r[1]), max: Number(r[2]), step: r[3] ? Number(r[3]) : 1 };
    else out[m[1]] = { list: m[2].split(',').map(s => s.trim()).map(s => isNaN(Number(s)) ? s : Number(s)) };
  });
  return out;
}

async function viewQuestionEditor(id) {
  const bank = await loadBank();
  const q = id && id !== 'new' ? bank.find(x => x.id === id) : { subject: '', topic: '', level: 1, type: 'single', points: 1, shared: '', data: { text: '', options: [{ text: '', correct: true }, { text: '' }, { text: '' }, { text: '' }] } };
  if (!q) throw new Error('Няма такъв въпрос.');
  const mine = !q.owner || q.owner === S.user.email || S.user.role === 'admin';
  const d = q.data;
  const subjects = uniq(bank.map(x => x.subject)), topics = uniq(bank.map(x => x.topic));
  app().innerHTML = `
    <h1>${id === 'new' ? 'Нов въпрос' : 'Въпрос'}</h1>
    <div class="card">
      <div class="row">
        <div><label>Предмет</label><input id="e-subject" list="dl-s" value="${esc(q.subject)}"><datalist id="dl-s">${subjects.map(s => `<option>${esc(s)}</option>`).join('')}</datalist></div>
        <div><label>Тема</label><input id="e-topic" list="dl-t" value="${esc(q.topic)}"><datalist id="dl-t">${topics.map(s => `<option>${esc(s)}</option>`).join('')}</datalist></div>
        <div><label>Трудност</label><select id="e-level">${Object.entries(LEVELS).map(([k, v]) => `<option value="${k}" ${String(q.level) === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div><label>Точки</label><input id="e-points" type="number" min="0.5" step="0.5" value="${q.points}"></div>
      </div>
      <div class="row" style="margin-top:10px">
        <div class="grow"><label>Вид въпрос</label><select id="e-type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${q.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="grow"><label>Споделен с (имейли на колеги, разделени със запетая, или all)</label><input id="e-shared" value="${esc(q.shared)}"></div>
      </div>
    </div>
    <div class="card">
      <label>Условие</label>
      <textarea id="e-text" rows="5">${esc(d.text)}</textarea>
      <p class="small muted">Код: оградете с <code>\`\`\`</code> на отделни редове. Таблица: редове с колони, разделени с <code>|</code> (първият ред е заглавен). Параметри: <code>{A}</code>.</p>
      <div class="row" style="align-items:center">
        <div class="grow"><label>Картинка към условието</label><input type="file" id="e-img" accept="image/*"></div>
        <div class="fit" id="e-imgprev">${imgTag(d.image)}</div>
        <div class="fit">${d.image ? '<button class="link" id="e-imgdel">Махни картинката</button>' : ''}</div>
      </div>
      <div id="e-codewrap"><label>Код към условието (показва се на ученика)</label>${codeArea('id="e-code" style="min-height:110px"', d.code)}</div>
      <label style="margin-top:10px">Параметри (по един на ред: <code>A = 1..10</code>, <code>B = 2..40 стъпка 2</code>, <code>C = червен, син, зелен</code>)</label>
      <textarea id="e-params" class="code" style="min-height:60px">${esc(paramsToText(d.params))}</textarea>
    </div>
    <div class="card" id="e-specific"></div>
    <div class="actions">
      <button onclick="location.hash='#/bank'">← Към банката</button><span class="spacer"></span>
      ${id !== 'new' && mine ? '<button class="danger" id="e-del">Изтрий</button>' : ''}
      <button id="e-preview">Преглед като ученик</button>
      ${mine ? '<button class="primary" id="e-save">Запази</button>' : '<span class="muted small">Споделен въпрос – само за четене</span>'}
    </div>`;
  let image = d.image || '';
  enableTab(app());
  hydrateImages(app());
  const specific = () => {
    const t = $('#e-type').value;
    $('#e-codewrap').classList.toggle('hidden', t === 'code_js' || t === 'code_web');
    const box = $('#e-specific');
    const optRows = (opts, multi) => (opts || []).map((o, i) => `<div class="row opt-row" style="align-items:center;margin-bottom:6px">
      <div class="fit"><input type="${multi ? 'checkbox' : 'radio'}" name="corr" ${o.correct ? 'checked' : ''} title="верен"></div>
      <div class="grow"><input class="o-text" value="${esc(o.text)}" placeholder="Отговор ${i + 1}"></div>
      <div class="fit"><input type="file" class="o-img" accept="image/*" title="картинка" style="width:190px"><span class="o-imgid" data-id="${esc(o.image || '')}">${o.image ? '🖼' : ''}</span></div>
      <div class="fit"><button class="link o-del">✕</button></div></div>`).join('');
    switch (t) {
      case 'single': case 'multi':
        box.innerHTML = `<h3>Отговори <span class="small muted">(отбележете ${t === 'multi' ? 'верните' : 'верния'})</span></h3><div id="opts">${optRows(d.options, t === 'multi')}</div>
          <div class="actions"><button id="o-add">+ Отговор</button>${t === 'multi' ? `<label style="margin:0"><input type="checkbox" id="e-partial" ${d.partial !== false ? 'checked' : ''}> частични точки</label>` : ''}
          <label style="margin:0"><input type="checkbox" id="e-shuffle" ${d.shuffle !== false ? 'checked' : ''}> разбъркване на отговорите</label></div>`;
        $('#o-add').onclick = () => { d.options = collectOptions(); d.options.push({ text: '' }); specific(); };
        $$('.o-del', box).forEach((b, i) => b.onclick = () => { d.options = collectOptions(); d.options.splice(i, 1); specific(); });
        $$('.o-img', box).forEach(inp => inp.onchange = async () => {
          const up = await uploadImage(inp.files[0]);
          const span = inp.parentElement.querySelector('.o-imgid'); span.dataset.id = up.id; span.textContent = '🖼';
        });
        break;
      case 'short':
        box.innerHTML = `<h3>Верни отговори</h3><p class="small muted">По един приет вариант на ред. Сравнението не гледа излишните интервали.</p>
          <textarea id="e-answers" class="code">${esc((d.answers || []).join('\n'))}</textarea>
          <label><input type="checkbox" id="e-case" ${d.caseSensitive ? 'checked' : ''}> разлика между малки и главни букви</label>`;
        break;
      case 'number':
        box.innerHTML = `<h3>Верен отговор</h3><div class="row"><div><label>Число или израз с параметри (напр. <code>{W}+2*{P}</code>)</label><input id="e-answer" class="code" value="${esc(d.answer === undefined ? '' : d.answer)}"></div>
          <div><label>Допустимо отклонение</label><input id="e-tol" type="number" step="any" value="${esc(d.tolerance || 0)}"></div></div>`;
        break;
      case 'output':
        box.innerHTML = `<h3>Верен отговор</h3><p class="small muted">Изчислява се автоматично, като кодът от условието се изпълни с параметрите на всеки ученик. Попълнете долу само ако искате да го зададете ръчно.</p>
          <textarea id="e-expected" class="code" style="min-height:60px">${esc(d.expected || '')}</textarea>`;
        break;
      case 'match':
        box.innerHTML = `<h3>Двойки</h3><p class="small muted">По една двойка на ред: <code>ляво =&gt; дясно</code>. Дясната колона се разбърква.</p>
          <textarea id="e-pairs" class="code">${esc((d.pairs || []).map(p => p.left + ' => ' + p.right).join('\n'))}</textarea>`;
        break;
      case 'table':
        box.innerHTML = `<h3>Таблица</h3><p class="small muted">Редове с колони, разделени с <code>|</code>. Празна клетка за попълване: <code>[[верен отговор]]</code>, може и <code>[[={A}*2]]</code>.</p>
          <textarea id="e-rows" class="code">${esc((d.rows || []).map(r => r.join(' | ')).join('\n'))}</textarea>
          <label><input type="checkbox" id="e-header" ${d.header !== false ? 'checked' : ''}> първият ред е заглавен</label>`;
        break;
      case 'code_js':
        box.innerHTML = `<h3>Начален код за ученика</h3>${codeArea('id="e-starter"', d.starter)}
          <h3>Тестове</h3><p class="small muted">По един на ред: <code>израз =&gt; очакван резултат</code>. Със <code>*</code> в началото тестът се показва на ученика като пример. Пример: <code>*sum(2, 3) =&gt; 5</code></p>
          <textarea id="e-tests" class="code">${esc((d.tests || []).map(x => (x.visible ? '*' : '') + x.expr + ' => ' + x.expected).join('\n'))}</textarea>`;
        break;
      case 'code_web':
        box.innerHTML = `<h3>Начален код за ученика</h3>${codeArea('id="e-starter"', d.starter)}
          <h3>Автоматични проверки</h3><p class="small muted">По една на ред, с <code>|</code>:<br>
          <code>Описание | селектор | брой</code>, напр. <code>Списъкът има 3 елемента | ul &gt; li | 3</code><br>
          <code>Описание | селектор | CSS свойство | стойност</code>, напр. <code>Текстът е червен | ul li | color | red</code><br>
          <code>Описание | селектор | текст:</code>съдържа, напр. <code>Има заглавие | h1 | текст:Меню</code></p>
          <textarea id="e-checks" class="code">${esc((d.checks || []).map(c => [c.label, c.selector].concat(c.count !== undefined && c.count !== '' ? [c.count] : c.prop ? [c.prop, c.value] : c.text ? ['текст:' + c.text] : []).join(' | ')).join('\n'))}</textarea>`;
        break;
      case 'open':
        box.innerHTML = `<h3>Указания за проверка (вижда ги само учителят)</h3><textarea id="e-guide">${esc(d.guide || '')}</textarea>`;
        break;
    }
    enableTab(box);
  };
  const collectOptions = () => $$('.opt-row').map(r => ({ text: $('.o-text', r).value, correct: $('input[name=corr]', r).checked, image: $('.o-imgid', r).dataset.id || '' }));
  const collect = () => {
    const t = $('#e-type').value;
    const data = { text: $('#e-text').value.trim(), image, code: t === 'code_js' || t === 'code_web' ? '' : $('#e-code').value.replace(/\s+$/, ''), params: textToParams($('#e-params').value) };
    switch (t) {
      case 'single': case 'multi':
        data.options = collectOptions().filter(o => o.text.trim() || o.image);
        if (!data.options.some(o => o.correct)) throw new Error('Отбележете поне един верен отговор.');
        data.shuffle = $('#e-shuffle').checked;
        if (t === 'multi') data.partial = $('#e-partial').checked;
        break;
      case 'short': data.answers = $('#e-answers').value.split('\n').map(s => s.trim()).filter(Boolean); data.caseSensitive = $('#e-case').checked; break;
      case 'number': data.answer = $('#e-answer').value.trim(); data.tolerance = Number($('#e-tol').value) || 0; break;
      case 'output': if ($('#e-expected').value.trim()) data.expected = $('#e-expected').value; break;
      case 'match': data.pairs = $('#e-pairs').value.split('\n').filter(l => l.includes('=>')).map(l => { const [a, ...b] = l.split('=>'); return { left: a.trim(), right: b.join('=>').trim() }; }); break;
      case 'table': data.rows = $('#e-rows').value.split('\n').filter(l => l.trim()).map(l => l.split('|').map(c => c.trim())); data.header = $('#e-header').checked; break;
      case 'code_js':
        data.starter = $('#e-starter').value;
        data.tests = $('#e-tests').value.split('\n').filter(l => l.includes('=>')).map(l => {
          const vis = l.trim().startsWith('*'); const [a, ...b] = l.trim().replace(/^\*/, '').split('=>');
          return { expr: a.trim(), expected: b.join('=>').trim(), visible: vis };
        });
        break;
      case 'code_web':
        data.starter = $('#e-starter').value;
        data.checks = $('#e-checks').value.split('\n').filter(l => l.includes('|')).map(l => {
          const p = l.split('|').map(s => s.trim());
          const c = { label: p[0], selector: p[1] };
          if (p.length === 3 && /^текст:/.test(p[2])) c.text = p[2].replace(/^текст:/, '');
          else if (p.length === 3) c.count = Number(p[2]);
          else if (p.length >= 4) { c.prop = p[2]; c.value = p[3]; }
          return c;
        });
        break;
      case 'open': data.guide = $('#e-guide').value; break;
    }
    return { id: q.id, subject: $('#e-subject').value.trim(), topic: $('#e-topic').value.trim(), level: Number($('#e-level').value),
      type: t, points: Number($('#e-points').value) || 1, shared: $('#e-shared').value.trim(), data };
  };
  $('#e-type').onchange = () => {
    const t = $('#e-type').value;
    if ((t === 'single' || t === 'multi') && !(d.options && d.options.length)) d.options = [{ text: '', correct: true }, { text: '' }, { text: '' }];
    specific();
  };
  $('#e-img').onchange = async () => { const up = await uploadImage($('#e-img').files[0]); image = up.id; $('#e-imgprev').innerHTML = imgTag(image); hydrateImages($('#e-imgprev')); };
  if ($('#e-imgdel')) $('#e-imgdel').onclick = () => { image = ''; $('#e-imgprev').innerHTML = ''; };
  specific();
  $('#e-preview').onclick = e => busy(e.target, async () => {
    const c = collect();
    const p = await api('q.preview', c);
    const it = Object.assign({ n: 1, key_id: 'pv' }, p.student);
    const box = modal(`<h3>Така го вижда ученикът (един случаен вариант)</h3>${itemHtml(it, undefined, 'exam')}
      <h3>Верен отговор за този вариант</h3><pre class="code"><code>${esc(JSON.stringify(keyPreview(p.key), null, 2))}</code></pre>
      <div class="actions"><span class="spacer"></span><button onclick="closeModal()">Затвори</button></div>`, true);
    hydrateImages(box);
  });
  if ($('#e-save')) $('#e-save').onclick = e => busy(e.target, async () => {
    const c = collect();
    if (!c.subject || !c.topic) throw new Error('Попълнете предмет и тема.');
    const saved = await api('q.save', c);
    S.bank = null;
    toast('Запазено.');
    location.hash = '#/q/' + saved.id;
  });
  if ($('#e-del')) $('#e-del').onclick = async () => {
    if (!await ask('Да изтрия ли въпроса от банката? Тестовете, които вече са решени, не се променят.', 'Изтрий')) return;
    await api('q.delete', { id: q.id }); S.bank = null; location.hash = '#/bank';
  };
}
function keyPreview(k) {
  const o = { параметри: k.vals };
  if (k.options) o.отговори = k.options.map((x, i) => `${String.fromCharCode(1072 + i)}) ${x.text}${x.correct ? '  ✔' : ''}`);
  if (k.answers) o.верни = k.answers;
  if (k.answer !== undefined) o.отговор = k.answer;
  if (k.expected !== undefined) o.изход = k.expected;
  if (k.matchKey) o.двойки = k.lefts.map((l, i) => l + ' → ' + k.rights[k.matchKey[i]]);
  if (k.blanks) o.клетки = k.blanks;
  if (k.tests) o.тестове = k.tests.map(t => t.expr + ' → ' + t.expected);
  if (k.checks) o.проверки = k.checks.map(c => c.label);
  return o;
}
function uploadImage(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('Няма файл.'));
    if (file.size > 2 * 1024 * 1024) { toast('Картинката е над 2 MB.', true); return reject(new Error('голяма')); }
    const r = new FileReader();
    r.onload = async () => {
      try { const up = await api('img.upload', { base64: String(r.result).split(',')[1], mime: file.type, name: file.name }); toast('Картинката е качена.'); resolve(up); }
      catch (e) { toast(e.message, true); reject(e); }
    };
    r.readAsDataURL(file);
  });
}

/* ---------- Тестове ---------- */

async function viewTests() {
  app().innerHTML = '<div class="center muted">Зареждане…</div>';
  const tests = await api('t.list');
  tests.sort((a, b) => String(b.start).localeCompare(String(a.start)));
  const now = Date.now();
  app().innerHTML = `<div class="row" style="align-items:center"><h1 class="grow" style="margin:0">Тестове</h1>
    <button class="fit primary" onclick="location.hash='#/t/new'">+ Нов тест</button></div><div style="height:14px"></div>
    ${tests.map(t => {
      const st = now < new Date(t.start) ? '<span class="tag">предстои</span>' : now <= new Date(t.end) ? '<span class="tag ok">отворен</span>' : '<span class="tag bad">приключил</span>';
      return `<div class="card"><div class="row" style="align-items:center">
        <div class="grow"><b>${esc(t.title)}</b> ${st} ${t.settings.released ? '<span class="tag ok">оценките са публикувани</span>' : ''}
        <div class="small muted">${esc(t.subject)} · ${t.classes.map(esc).join(', ')} · ${fmtDate(t.start)} – ${fmtDate(t.end)} · ${t.duration} мин.</div>
        <div class="small">Предадени: ${t.stats.submitted} от ${t.stats.attempts} започнати${t.stats.pending ? ` · <span class="tag warn">${t.stats.pending} чакат проверка</span>` : ''}</div></div>
        <div class="fit"><button onclick="location.hash='#/t/${t.id}/edit'">Настройки</button> <button class="primary" onclick="location.hash='#/t/${t.id}'">Резултати</button></div></div></div>`;
    }).join('') || '<div class="card muted">Още няма тестове.</div>'}`;
}

async function viewTestEditor(id) {
  app().innerHTML = '<div class="center muted">Зареждане…</div>';
  const [bank, tests, users] = await Promise.all([loadBank(true), id ? api('t.list') : Promise.resolve([]), api('users.list')]);
  const t = id ? tests.find(x => x.id === id) : null;
  if (id && !t) throw new Error('Няма такъв тест.');
  const classes = uniq(users.filter(u => u.role === 'student').flatMap(u => String(u.classes).split(',').map(s => s.trim())));
  const now = new Date(); now.setMinutes(0, 0, 0);
  const T = t || { title: '', subject: '', classes: [], start: new Date(now.getTime() + 86400000).toISOString(), end: new Date(now.getTime() + 86400000 + 3600000).toISOString(),
    duration: 40, blueprint: [{ subject: '', topic: '', level: '', type: '', count: 5 }],
    settings: { shuffleQuestions: true, oneByOne: true, fullscreen: true, review: true, showKey: true, released: false, scale: { type: 'formula' } } };
  const sc = T.settings.scale || { type: 'formula' };
  const subjects = uniq(bank.map(q => q.subject));
  app().innerHTML = `
    <h1>${t ? 'Настройки на теста' : 'Нов тест'}</h1>
    ${t && t.stats.attempts ? '<div class="card" style="background:var(--warn-l)">Тестът вече има започнати опити. Промените в структурата важат само за учениците, които още не са започнали.</div>' : ''}
    <div class="card">
      <div class="row"><div class="grow"><label>Заглавие</label><input id="t-title" value="${esc(T.title)}" placeholder="напр. Контролна работа – Масиви"></div>
        <div><label>Предмет</label><input id="t-subject" list="dl-s" value="${esc(T.subject)}"><datalist id="dl-s">${subjects.map(s => `<option>${esc(s)}</option>`).join('')}</datalist></div></div>
      <label style="margin-top:10px">Класове</label>
      <div class="row" id="t-classes">${classes.map(c => `<label class="fit" style="margin:0;color:var(--ink)"><input type="checkbox" value="${esc(c)}" ${T.classes.includes(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('') || '<span class="muted small">Добавете първо ученици (меню „Ученици“).</span>'}</div>
      <div class="row" style="margin-top:10px">
        <div><label>Отваря се</label><input type="datetime-local" id="t-start" value="${toLocalInput(T.start)}"></div>
        <div><label>Затваря се</label><input type="datetime-local" id="t-end" value="${toLocalInput(T.end)}"></div>
        <div><label>Продължителност (мин.)</label><input type="number" id="t-dur" min="1" value="${T.duration}"></div>
      </div>
    </div>
    <div class="card">
      <h3>Структура (спецификация)</h3>
      <p class="small muted">Всеки ред тегли случайни въпроси от банката. Всеки ученик получава свой вариант.</p>
      <table class="grid" id="bp"><tr><th>Предмет</th><th>Тема</th><th>Трудност</th><th>Вид</th><th>Брой</th><th>Точки за 1 (по избор)</th><th>В банката</th><th></th></tr></table>
      <div class="actions"><button id="bp-add">+ Ред</button><span class="spacer"></span><b id="bp-total"></b></div>
    </div>
    <div class="card">
      <h3>Скала за оценяване</h3>
      <label style="color:var(--ink)"><input type="radio" name="scale" value="formula" ${sc.type !== 'table' ? 'checked' : ''}> Формула: оценка = 2 + 4 × точки / максимум (Слаб 2 под 3,00 · Среден 3 до 3,49 · Добър 4 до 4,49 · Много добър 5 до 5,49 · Отличен 6 от 5,50)</label>
      <label style="color:var(--ink)"><input type="radio" name="scale" value="table" ${sc.type === 'table' ? 'checked' : ''}> Таблица с прагове (% от максимума)</label>
      <div class="row" id="sc-table">${[6, 5, 4, 3].map(g => {
        const r = (sc.rows || []).find(x => Number(x.grade) === g);
        const def = { 6: 90, 5: 75, 4: 60, 3: 45 }[g];
        return `<div><label>${{ 6: 'Отличен 6', 5: 'Много добър 5', 4: 'Добър 4', 3: 'Среден 3' }[g]} от %</label><input type="number" data-g="${g}" value="${r ? r.min : def}"></div>`;
      }).join('')}</div>
    </div>
    <div class="card">
      <h3>Правила</h3>
      ${[['shuffleQuestions', 'Разбъркване на реда на въпросите'], ['oneByOne', 'По един въпрос на екран'], ['fullscreen', 'Цял екран и запис на излизанията'],
        ['review', 'След публикуване ученикът вижда своите отговори'], ['showKey', 'След публикуване ученикът вижда и верните отговори']]
        .map(([k, l]) => `<label style="color:var(--ink)"><input type="checkbox" data-set="${k}" ${T.settings[k] !== false ? 'checked' : ''}> ${l}</label>`).join('')}
    </div>
    <div class="actions">
      <button onclick="location.hash='#/tests'">← Назад</button>
      ${t ? '<button id="t-spec">Печат на спецификацията</button><button class="danger" id="t-del">Изтрий теста</button>' : ''}
      <span class="spacer"></span><button class="primary" id="t-save">Запази</button>
    </div>`;
  const bpRows = T.blueprint.slice();
  const topicsFor = s => uniq(bank.filter(q => !s || q.subject === s).map(q => q.topic));
  const countFor = b => bank.filter(q => (!b.subject || q.subject === b.subject) && (!b.topic || q.topic === b.topic) &&
    (!b.level || String(q.level) === String(b.level)) && (!b.type || q.type === b.type)).length;
  const drawBp = () => {
    const tbl = $('#bp');
    $$('tr', tbl).slice(1).forEach(r => r.remove());
    let total = 0, n = 0;
    bpRows.forEach((b, i) => {
      const avail = countFor(b);
      const avgPts = (() => { const p = bank.filter(q => (!b.subject || q.subject === b.subject) && (!b.topic || q.topic === b.topic) && (!b.level || String(q.level) === String(b.level)) && (!b.type || q.type === b.type)); return p.length ? p.reduce((s, q) => s + q.points, 0) / p.length : 0; })();
      total += (Number(b.points) || avgPts) * (Number(b.count) || 0); n += Number(b.count) || 0;
      const tr = document.createElement('tr');
      tr.innerHTML = `<td><select data-f="subject"><option value="">всички</option>${subjects.map(s => `<option ${b.subject === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></td>
        <td><select data-f="topic"><option value="">всички</option>${topicsFor(b.subject).map(s => `<option ${b.topic === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></td>
        <td><select data-f="level"><option value="">всички</option>${Object.entries(LEVELS).map(([k, v]) => `<option value="${k}" ${String(b.level) === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
        <td><select data-f="type"><option value="">всички</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${b.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
        <td><input type="number" min="1" data-f="count" value="${b.count || 1}" style="width:70px"></td>
        <td><input type="number" min="0" step="0.5" data-f="points" value="${b.points || ''}" style="width:80px"></td>
        <td><span class="tag ${avail >= (b.count || 0) ? (avail >= 2 * (b.count || 0) ? 'ok' : 'warn') : 'bad'}">${avail}</span></td>
        <td><button class="link" data-del>✕</button></td>`;
      $$('[data-f]', tr).forEach(el => el.onchange = () => { b[el.dataset.f] = el.value; if (el.dataset.f === 'subject') b.topic = ''; drawBp(); });
      $('[data-del]', tr).onclick = () => { bpRows.splice(i, 1); drawBp(); };
      tbl.appendChild(tr);
    });
    $('#bp-total').textContent = `${n} въпроса · около ${Math.round(total * 10) / 10} точки`;
  };
  drawBp();
  $('#bp-add').onclick = () => { bpRows.push({ subject: '', topic: '', level: '', type: '', count: 1 }); drawBp(); };
  const collect = () => {
    const settings = Object.assign({}, T.settings);
    $$('[data-set]').forEach(c => settings[c.dataset.set] = c.checked);
    const st = $('input[name=scale]:checked').value;
    settings.scale = st === 'table' ? { type: 'table', rows: $$('#sc-table [data-g]').map(i => ({ grade: Number(i.dataset.g), min: Number(i.value) })) } : { type: 'formula' };
    const classesSel = $$('#t-classes input:checked').map(i => i.value);
    const start = new Date($('#t-start').value), end = new Date($('#t-end').value);
    if (!$('#t-title').value.trim()) throw new Error('Попълнете заглавие.');
    if (!classesSel.length) throw new Error('Изберете поне един клас.');
    if (!(end > start)) throw new Error('Краят трябва да е след началото.');
    return { id: t ? t.id : undefined, title: $('#t-title').value.trim(), subject: $('#t-subject').value.trim(), classes: classesSel,
      start: start.toISOString(), end: end.toISOString(), duration: Number($('#t-dur').value),
      blueprint: bpRows.map(b => ({ subject: b.subject || '', topic: b.topic || '', level: b.level ? Number(b.level) : '', type: b.type || '', count: Number(b.count) || 1, points: b.points ? Number(b.points) : '' })),
      settings };
  };
  $('#t-save').onclick = e => busy(e.target, async () => { const r = await api('t.save', collect()); toast('Тестът е запазен.'); location.hash = '#/t/' + r.id; });
  if ($('#t-del')) $('#t-del').onclick = async () => {
    const withRes = t.stats.attempts > 0;
    if (!await ask(withRes ? `Тестът има <b>${t.stats.attempts}</b> опита с резултати. Изтриването ще изтрие и тях окончателно. Сигурни ли сте?` : 'Да изтрия ли теста?', 'Изтрий')) return;
    await api('t.delete', { id: t.id, withResults: withRes }); location.hash = '#/tests';
  };
  if ($('#t-spec')) $('#t-spec').onclick = () => printSpec(collect(), bank);
}

function printSpec(T, bank) {
  const rows = T.blueprint.map((b, i) => `<tr><td>${i + 1}</td><td>${esc(b.subject || 'всички')}</td><td>${esc(b.topic || 'всички')}</td><td>${LEVELS[b.level] || 'всички'}</td><td>${TYPES[b.type] || 'всички'}</td><td>${b.count}</td><td>${b.points || 'по банката'}</td></tr>`).join('');
  const scale = T.settings.scale.type === 'table'
    ? T.settings.scale.rows.map(r => `${{ 6: 'Отличен 6', 5: 'Много добър 5', 4: 'Добър 4', 3: 'Среден 3' }[r.grade]}: от ${r.min}%`).join('; ') + '; Слаб 2: под ' + Math.min(...T.settings.scale.rows.map(r => r.min)) + '%'
    : 'Оценка = 2 + 4 × получени точки / максимален брой точки. Слаб 2 под 3,00; Среден 3: 3,00–3,49; Добър 4: 3,50–4,49; Много добър 5: 4,50–5,49; Отличен 6: от 5,50.';
  app().innerHTML = `<div class="card"><p>${esc(C.SCHOOL || '')}</p><h1>Спецификация на тест: ${esc(T.title)}</h1>
    <p>Предмет: ${esc(T.subject)} · Класове: ${T.classes.map(esc).join(', ')} · Дата: ${fmtDate(T.start)} · Продължителност: ${T.duration} мин.</p>
    <table class="grid"><tr><th>№</th><th>Предмет</th><th>Тема</th><th>Трудност</th><th>Вид въпрос</th><th>Брой</th><th>Точки за въпрос</th></tr>${rows}</table>
    <h3>Скала за оценяване</h3><p>${scale}</p>
    <h3>Правила</h3><p>Всеки ученик получава индивидуален вариант, генериран от банка с въпроси${T.settings.shuffleQuestions ? ', с разбъркан ред на въпросите и отговорите' : ''}. Въпросите с параметри имат различни числови стойности за всеки ученик.
    ${T.settings.fullscreen ? 'Тестът се решава на цял екран; излизанията от прозореца се записват.' : ''}</p>
    <div class="actions"><button onclick="history.back()">← Назад</button><span class="spacer"></span><button class="primary" onclick="window.print()">Печат / PDF</button></div></div>`;
}

/* ---------- Резултати ---------- */

async function viewResults(id) {
  app().innerHTML = '<div class="center muted">Зареждане…</div>';
  const r = await api('t.results', { id });
  const t = r.test;
  const rows = r.attempts.slice().sort((a, b) => (a.class + a.name).localeCompare(b.class + b.name, 'bg'));
  const st = s => ({ started: '<span class="tag warn">решава</span>', review: '<span class="tag warn">чака проверка</span>', graded: '<span class="tag ok">оценен</span>' }[s] || s);
  const graded = rows.filter(x => x.status === 'graded');
  const avg = graded.length ? graded.reduce((s, x) => s + 2 + 4 * x.score / x.max, 0) / graded.length : 0;
  app().innerHTML = `
    <div class="row" style="align-items:center"><h1 class="grow" style="margin:0">${esc(t.title)}</h1>
      <button class="fit" onclick="location.hash='#/t/${t.id}/edit'">Настройки</button></div>
    <p class="muted">${esc(t.subject)} · ${t.classes.map(esc).join(', ')} · ${fmtDate(t.start)} – ${fmtDate(t.end)}</p>
    <div class="card row" style="align-items:center">
      <div><label>Предадени</label><b>${rows.filter(x => x.status !== 'started').length}</b> / ${rows.length + r.missing.length}</div>
      <div><label>Чакат проверка</label><b>${rows.filter(x => x.status === 'review').length}</b></div>
      <div><label>Среден успех (оценени)</label><b>${graded.length ? avg.toFixed(2) : '–'}</b></div>
      <div class="grow"><label>Публикуване за учениците</label>
        <button class="${t.settings.released ? '' : 'primary'}" id="rel">${t.settings.released ? 'Скрий оценките' : 'Публикувай оценките'}</button>
        <span class="small muted">${t.settings.released ? 'Учениците виждат оценките' + (t.settings.review ? ' и разбора' : '') + '.' : 'Учениците още не виждат нищо.'}</span></div>
    </div>
    <div class="actions"><button onclick="location.hash='#/tests'">← Тестове</button><span class="spacer"></span>
      <button id="csv">Сваляне за Excel</button><button id="printall">Печат на всички работи</button><button id="refresh">Обнови</button></div>
    <table class="grid" style="margin-top:10px"><tr><th>Ученик</th><th>Клас</th><th>Предаден</th><th>Точки</th><th>Оценка</th><th>Излизания</th><th>Състояние</th></tr>
      ${rows.map(a => `<tr class="click" data-a="${a.id}"><td>${esc(a.name)}<div class="small muted">${esc(a.email)}</div></td><td>${esc(a.class)}</td>
        <td>${fmtDate(a.submitted)}</td><td>${a.score === '' ? '–' : a.score} / ${a.max || '–'}</td><td><b>${esc(a.grade || '')}</b></td>
        <td>${a.leaves ? `<span class="tag ${a.leaves > 3 ? 'bad' : 'warn'}">${a.leaves}</span>` : '0'}</td><td>${st(a.status)}</td></tr>`).join('')}
      ${r.missing.map(m => `<tr><td>${esc(m.name)}<div class="small muted">${esc(m.email)}</div></td><td>${esc(m.class)}</td><td colspan="5"><span class="tag bad">не е започнал</span></td></tr>`).join('')}
    </table>`;
  $$('[data-a]').forEach(tr => tr.onclick = () => location.hash = '#/a/' + tr.dataset.a);
  $('#refresh').onclick = () => viewResults(id);
  $('#rel').onclick = e => busy(e.target, async () => {
    const pending = rows.filter(x => x.status === 'review').length;
    if (!t.settings.released && pending && !await ask(`${pending} работи още чакат проверка. Учениците им ще виждат „Чака проверка“. Да публикувам ли?`, 'Публикувай')) return;
    await api('t.release', { id, released: !t.settings.released }); viewResults(id);
  });
  $('#csv').onclick = () => {
    const lines = [['Ученик', 'Имейл', 'Клас', 'Започнат', 'Предаден', 'Точки', 'Максимум', 'Оценка', 'Излизания', 'Състояние']]
      .concat(rows.map(a => [a.name, a.email, a.class, fmtDate(a.started), fmtDate(a.submitted), a.score, a.max, a.grade, a.leaves, a.status]))
      .concat(r.missing.map(m => [m.name, m.email, m.class, '', '', '', '', '', '', 'не е започнал']));
    download(`${t.title}.csv`, '﻿' + lines.map(l => l.map(c => `"${String(c === undefined ? '' : c).replace(/"/g, '""')}"`).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  };
  $('#printall').onclick = e => busy(e.target, async () => {
    const all = [];
    for (const a of rows.filter(x => x.status !== 'started')) all.push(await api('t.attempt', { id: a.id }));
    const parts = [];
    for (const full of all) { renderReview(full, true); parts.push(app().innerHTML); }
    app().innerHTML = parts.map(p => `<div style="page-break-after:always">${p}</div>`).join('');
    await hydrateImages(app());
    setTimeout(() => window.print(), 400);
  });
}

async function viewAttempt(id) {
  app().innerHTML = '<div class="center muted">Зареждане…</div>';
  const a = await api('t.attempt', { id });
  renderReview(a, true);
  // Ръчно оценяване и проверка на код
  a.items.forEach(x => {
    const card = $(`.card.q[data-item="${x.q.key_id}"]`);
    if (!card) return;
    const isCode = x.q.type === 'code_js' || x.q.type === 'code_web';
    const auto = x.auto && !x.auto.pending ? x.auto.points : '';
    const div = document.createElement('div');
    div.className = 'no-print';
    div.innerHTML = `<div class="actions" style="border-top:1px dashed var(--line);padding-top:10px">
      ${isCode ? `<button data-check>Изпълни проверките</button>` : ''}
      <span class="small muted">${auto !== '' ? 'Автоматично: ' + auto + ' т.' : ''}</span><span class="spacer"></span>
      <label style="margin:0">Точки (0–${x.q.points}):</label><input type="number" min="0" max="${x.q.points}" step="0.25" style="width:90px" value="${x.manual !== undefined && x.manual !== null ? x.manual : ''}" placeholder="${auto}">
      <button class="primary" data-save>Запази</button></div><div data-out></div>
      ${x.q.type === 'code_web' ? '<iframe class="preview hidden" data-frame></iframe>' : ''}`;
    card.appendChild(div);
    const out = $('[data-out]', div);
    if (isCode) $('[data-check]', div).onclick = async () => {
      const code = x.answer === undefined ? (x.q.starter || '') : x.answer;
      let res;
      if (x.q.type === 'code_js') res = await runJsTests(code, x.key.tests);
      else { const fr = $('[data-frame]', div); fr.classList.remove('hidden'); res = await runWebChecks(code, x.key.checks, fr); }
      const pass = res.filter(r => r.pass).length;
      const sug = Math.round(pass / res.length * x.q.points * 4) / 4;
      out.innerHTML = `<ul class="check-list small">${res.map(r => `<li class="${r.pass ? 'pass' : 'fail'}">${r.pass ? '✔' : '✘'} ${esc(r.label || r.expr)} ${r.expected !== undefined ? '→ очаквано <code>' + esc(r.expected) + '</code>' : ''} · получено <code>${esc(r.got)}</code></li>`).join('')}</ul>
        <p class="small">Издържани ${pass} от ${res.length}. Предложение: <b>${sug}</b> т.</p>`;
      const inp = $('input', div); if (inp.value === '') inp.value = sug;
    };
    $('[data-save]', div).onclick = e => busy(e.target, async () => {
      const v = $('input', div).value;
      const r = await api('t.grade', { id, manual: { [x.q.key_id]: v === '' ? '' : Number(v) } });
      toast(`Записано. Общо: ${r.score} / ${r.max} · ${r.grade}`);
      $('.grade-big').textContent = r.grade;
      $('#pts').textContent = `${r.score} / ${r.max}`;
      const tag = $('.tag', card); if (tag) { const p = v === '' ? null : Number(v); tag.textContent = p === null ? 'чака проверка' : `${p} / ${x.q.points} т.`; tag.className = 'fit tag ' + (p === null ? 'warn' : p >= x.q.points ? 'ok' : p > 0 ? 'warn' : 'bad'); }
    });
  });
  const bar = $('.card .actions');
  const extra = document.createElement('span');
  extra.innerHTML = `<button id="reopen">Отвори отново (+ минути)</button> <button class="danger" id="rm">Анулирай опита</button>`;
  bar.insertBefore(extra, bar.querySelector('.spacer'));
  $('#reopen').onclick = async () => {
    const box = modal(`<h3>Отваряне на теста отново за ${esc(a.name)}</h3><p>Ученикът ще може да продължи със същия вариант и отговори.</p>
      <label>Минути</label><input type="number" id="ro-min" value="10" min="1">
      <div class="actions"><span class="spacer"></span><button onclick="closeModal()">Отказ</button><button class="primary" id="ro-go">Отвори</button></div>`);
    $('#ro-go', box).onclick = async () => { await api('t.reopen', { id, minutes: Number($('#ro-min').value) }); closeModal(); toast('Отворен отново.'); viewAttempt(id); };
  };
  $('#rm').onclick = async () => {
    if (!await ask(`Да анулирам ли опита на <b>${esc(a.name)}</b>? Работата и оценката се изтриват окончателно и ученикът може да започне отначало с нов вариант. Препоръчително е първо да я разпечатате.`, 'Анулирай')) return;
    await api('t.removeAttempt', { id }); history.back();
  };
}

/* ---------- Ученици и учители ---------- */

async function viewStudents() {
  app().innerHTML = '<div class="center muted">Зареждане…</div>';
  const users = (await api('users.list')).filter(u => u.role === 'student');
  const byClass = {};
  users.forEach(u => String(u.classes || 'без клас').split(',').map(s => s.trim()).forEach(c => (byClass[c] = byClass[c] || []).push(u)));
  app().innerHTML = `
    <div class="row" style="align-items:center"><h1 class="grow" style="margin:0">Ученици <span class="muted small">(${users.length})</span></h1>
      <button class="fit" id="cr">Внос от Classroom</button><button class="fit primary" id="add">+ Добави</button></div>
    ${Object.keys(byClass).sort().map(c => `<div class="card"><h3 style="margin-top:0">${esc(c)} <span class="muted small">(${byClass[c].length})</span></h3>
      <table class="grid small">${byClass[c].sort((a, b) => a.name.localeCompare(b.name, 'bg')).map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td>
      <td>${String(u.active) === 'false' ? '<span class="tag bad">спрян</span>' : ''}</td></tr>`).join('')}</table></div>`).join('') || '<div class="card muted">Още няма ученици.</div>'}`;
  $('#add').onclick = () => {
    const box = modal(`<h3>Добавяне на ученици</h3><p class="small muted">По един на ред: <code>имейл; име; клас</code><br>напр. <code>ivan.petrov@${esc(C.DOMAIN)}; Иван Петров; 11Б</code></p>
      <textarea id="st-lines" class="code" style="min-height:200px"></textarea>
      <div class="actions"><span class="spacer"></span><button onclick="closeModal()">Отказ</button><button class="primary" id="st-go">Добави</button></div>`);
    $('#st-go', box).onclick = e => busy(e.target, async () => {
      const list = $('#st-lines').value.split('\n').map(l => l.split(/[;\t]/).map(s => s.trim())).filter(p => p[0]).map(p => ({ email: p[0], name: p[1] || p[0], classes: p[2] || '', role: 'student' }));
      const r = await api('users.save', { users: list });
      closeModal(); toast(`Записани: ${r.saved}`); viewStudents();
    });
  };
  $('#cr').onclick = e => busy(e.target, async () => {
    const courses = await api('users.importClassroom', {});
    const box = modal(`<h3>Внос от Google Classroom</h3><label>Курс</label><select id="cr-c">${courses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
      <label style="margin-top:10px">Клас (както ще се показва в системата, напр. 11Б)</label><input id="cr-n">
      <div class="actions"><span class="spacer"></span><button onclick="closeModal()">Отказ</button><button class="primary" id="cr-go">Внеси</button></div>`);
    $('#cr-go', box).onclick = e2 => busy(e2.target, async () => {
      if (!$('#cr-n').value.trim()) throw new Error('Попълнете клас.');
      const r = await api('users.importClassroom', { courseId: $('#cr-c').value, className: $('#cr-n').value.trim() });
      closeModal(); toast(`Внесени: ${r.saved}`); viewStudents();
    });
  });
}

async function viewTeachers() {
  const users = (await api('users.list')).filter(u => u.role !== 'student');
  app().innerHTML = `<h1>Учители</h1>
    <div class="card"><table class="grid">${users.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${u.role === 'admin' ? 'администратор' : 'учител'}</td>
      <td>${u.role !== 'admin' ? `<button class="link" data-t="${esc(u.email)}" data-on="${String(u.active) !== 'false'}">${String(u.active) !== 'false' ? 'Спри достъпа' : 'Пусни достъпа'}</button>` : ''}</td></tr>`).join('')}</table></div>
    <div class="card"><h3 style="margin-top:0">Добавяне на учител</h3><div class="row">
      <div><label>Имейл</label><input id="tc-e" placeholder="@${esc(C.DOMAIN)}"></div><div><label>Име</label><input id="tc-n"></div>
      <div class="fit"><button class="primary" id="tc-go">Добави</button></div></div></div>`;
  $('#tc-go').onclick = e => busy(e.target, async () => {
    await api('users.save', { users: [{ email: $('#tc-e').value, name: $('#tc-n').value, role: 'teacher' }] }); viewTeachers();
  });
  $$('[data-t]').forEach(b => b.onclick = async () => {
    const u = users.find(x => x.email === b.dataset.t);
    await api('users.save', { users: [{ email: u.email, name: u.name, role: u.role, active: b.dataset.on !== 'true' }] }); viewTeachers();
  });
}

/* ---------- Начало ---------- */

if ('serviceWorker' in navigator && !window.MOCK) navigator.serviceWorker.register('sw.js').catch(() => {});

(function boot() {
  if (window.MOCK) { showLogin(); return; }
  const tok = sessionStorage.getItem('tok');
  if (tok) { try { setToken(tok); } catch (e) { S.token = null; } }
  if (S.token && Date.now() / 1000 < S.exp - 60) { initGis(); start(); }
  else { showLogin(); initGis(() => start()); }
})();
