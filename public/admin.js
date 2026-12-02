'use strict';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const money = n => new Intl.NumberFormat('ru-RU').format(n) + ' ₽';
const fmtDate = iso => iso
  ? new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  : '—';

const STATUS_LABEL = {
  new: 'Новый',
  claimed: 'Ждёт',
  delivered: 'Выдан',
  cancelled: 'Отменён'
};

let filter = { status: '', q: '' };
let productsCache = [];

/* ------------------------------- helpers ------------------------------ */

function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('is-on');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('is-on'), 2200);
}

async function api(path, opts = {}) {
  const r = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts
  });
  if (r.status === 401 && !path.includes('/login')) {
    showLogin();
    throw new Error('unauthorized');
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Ошибка запроса');
  return data;
}

/* ------------------------------- auth --------------------------------- */

function showLogin() {
  $('#adminScreen').hidden = true;
  $('#loginScreen').hidden = false;
}

function showAdmin(login) {
  $('#loginScreen').hidden = true;
  $('#adminScreen').hidden = false;
  $('#adminName').textContent = login;
  loadAll();
}

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  $('#loginError').textContent = '';
  try {
    const data = await api('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ login: fd.get('login'), password: fd.get('password') })
    });
    showAdmin(data.login);
  } catch (err) {
    $('#loginError').textContent = err.message;
  }
});

$('#logoutBtn').addEventListener('click', async () => {
  try { await api('/api/admin/logout', { method: 'POST' }); } catch {}
  showLogin();
});

(async function init() {
  try {
    const me = await api('/api/admin/me');
    showAdmin(me.login);
  } catch {
    showLogin();
  }
})();

/* ------------------------------- tabs --------------------------------- */

$('#railNav').addEventListener('click', e => {
  const btn = e.target.closest('button[data-tab]');
  if (!btn) return;
  $$('#railNav button').forEach(b => b.classList.toggle('is-active', b === btn));
  $$('.tab').forEach(t => { t.hidden = t.dataset.tab !== btn.dataset.tab; });
  if (btn.dataset.tab === 'products') loadProducts();
  if (btn.dataset.tab === 'promo') loadPromo();
  if (btn.dataset.tab === 'settings') loadSettings();
  if (btn.dataset.tab === 'audit') loadAudit();
});

/* ------------------------------- orders ------------------------------- */

async function loadStats() {
  const s = await api('/api/admin/stats');
  $('#stRevenue').textContent = money(s.revenue || 0);
  $('#stWeek').textContent = 'за неделю ' + money(s.week || 0);
  $('#stFresh').textContent = s.fresh || 0;
  $('#stClaimed').textContent = s.claimed || 0;
  $('#stDelivered').textContent = s.delivered || 0;
  $('#stToday').textContent = money(s.today.s || 0);
  const badge = $('#badgeNew');
  badge.textContent = s.fresh || 0;
  badge.dataset.zero = (s.fresh || 0) === 0 ? '1' : '0';
}

async function loadOrders() {
  const params = new URLSearchParams();
  if (filter.status) params.set('status', filter.status);
  if (filter.q) params.set('q', filter.q);
  const data = await api('/api/admin/orders?' + params);
  const tbody = $('#ordersTable tbody');
  tbody.textContent = '';
  $('#ordersEmpty').hidden = data.orders.length > 0;

  for (const o of data.orders) {
    const tr = document.createElement('tr');

    const id = document.createElement('td');
    id.className = 'mono';
    id.textContent = o.public_id;
    tr.append(id);

    const date = document.createElement('td');
    date.className = 'muted';
    date.textContent = fmtDate(o.created_at);
    tr.append(date);

    const nick = document.createElement('td');
    nick.textContent = o.nick;
    if (o.contact) {
      const c = document.createElement('div');
      c.className = 'muted';
      c.textContent = o.contact;
      nick.append(c);
    }
    tr.append(nick);

    const prod = document.createElement('td');
    prod.textContent = o.product_title;
    tr.append(prod);

    const sum = document.createElement('td');
    sum.className = 'num';
    sum.textContent = money(o.amount);
    if (o.discount) {
      const d = document.createElement('div');
      d.className = 'muted';
      d.textContent = '−' + o.discount + '%' + (o.promo ? ' · ' + o.promo : '');
      sum.append(d);
    }
    tr.append(sum);

    const st = document.createElement('td');
    const chip = document.createElement('span');
    chip.className = 'status status--' + o.status;
    chip.textContent = STATUS_LABEL[o.status] || o.status;
    st.append(chip);
    tr.append(st);

    const act = document.createElement('td');
    const wrap = document.createElement('div');
    wrap.className = 'row-actions';

    if (o.status === 'new') {
      wrap.append(action('Ждёт', 'ok', () => setStatus(o.id, 'claimed')));
      wrap.append(action('Отменить', 'no', () => setStatus(o.id, 'cancelled')));
    } else if (o.status === 'claimed') {
      wrap.append(action('Выдать', 'ok', () => setStatus(o.id, 'delivered')));
      wrap.append(action('Отменить', 'no', () => setStatus(o.id, 'cancelled')));
    } else if (o.status === 'delivered') {
      wrap.append(action('Вернуть', '', () => setStatus(o.id, 'claimed')));
    } else {
      wrap.append(action('Восстановить', '', () => setStatus(o.id, 'new')));
    }
    act.append(wrap);
    tr.append(act);

    tbody.append(tr);
  }
}

function action(label, cls, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  if (cls) b.className = cls;
  b.addEventListener('click', fn);
  return b;
}

async function setStatus(id, status) {
  try {
    await api('/api/admin/orders/' + id + '/status', {
      method: 'POST',
      body: JSON.stringify({ status })
    });
    toast('Статус обновлён: ' + (STATUS_LABEL[status] || status));
    await Promise.all([loadOrders(), loadStats()]);
  } catch (err) {
    toast(err.message);
  }
}

$('#statusFilter').addEventListener('click', e => {
  const btn = e.target.closest('button[data-status]');
  if (!btn) return;
  $$('#statusFilter button').forEach(b => b.classList.toggle('is-active', b === btn));
  filter.status = btn.dataset.status;
  loadOrders().catch(err => toast(err.message));
});

let searchTimer;
$('#orderSearch').addEventListener('input', e => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    filter.q = e.target.value.trim();
    loadOrders().catch(err => toast(err.message));
  }, 250);
});

$('#reloadOrders').addEventListener('click', () => loadAll());

/* ------------------------------- products ----------------------------- */

async function loadProducts() {
  const data = await api('/api/admin/products');
  productsCache = data.products;
  const list = $('#productList');
  list.textContent = '';

  for (const p of productsCache) {
    const row = document.createElement('div');
    row.className = 'prow' + (p.active ? '' : ' is-off');

    const code = document.createElement('div');
    code.className = 'prow__code';
    code.textContent = p.category;
    row.append(code);

    const info = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'prow__title';
    title.textContent = p.title;
    info.append(title);
    if (p.subtitle) {
      const sub = document.createElement('div');
      sub.className = 'prow__sub';
      sub.textContent = p.subtitle;
      info.append(sub);
    }
    row.append(info);

    const slug = document.createElement('div');
    slug.className = 'muted';
    slug.textContent = p.slug;
    row.append(slug);

    const price = document.createElement('div');
    price.className = 'prow__price';
    price.textContent = money(p.price);
    row.append(price);

    const active = document.createElement('div');
    active.className = 'muted';
    active.textContent = p.active ? 'на витрине' : 'скрыт';
    row.append(active);

    const acts = document.createElement('div');
    acts.className = 'prow__actions';
    acts.append(action('Изменить', '', () => openProduct(p)));
    acts.append(action(p.active ? 'Скрыть' : 'Показать', '', async () => {
      try {
        await api('/api/admin/products/' + p.id + '/toggle', { method: 'POST' });
        await loadProducts();
        toast('Готово');
      } catch (err) { toast(err.message); }
    }));
    row.append(acts);

    list.append(row);
  }
}

function openProduct(p) {
  const form = $('#productForm');
  form.reset();
  const f = form.elements;
  f.slug.value = p ? p.slug : '';
  f.title.value = p ? p.title : '';
  f.subtitle.value = p ? p.subtitle || '' : '';
  f.category.value = p ? p.category : 'misc';
  f.price.value = p ? p.price : '';
  f.old_price.value = p ? p.old_price || '' : '';
  f.badge.value = p ? p.badge || '' : '';
  f.note.value = p ? p.note || '' : '';
  f.sort.value = p ? p.sort : 100;
  f.original_slug.value = p ? p.slug : '';
  f.slug.readOnly = !!p;
  $('#productModal').hidden = false;
}

$('#addProduct').addEventListener('click', () => openProduct(null));

$('#productForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target.elements;
  const body = {
    slug: f.slug.value.trim(),
    title: f.title.value.trim(),
    subtitle: f.subtitle.value.trim(),
    category: f.category.value.trim(),
    price: Number(f.price.value),
    old_price: f.old_price.value ? Number(f.old_price.value) : null,
    badge: f.badge.value.trim() || null,
    note: f.note.value.trim() || null,
    sort: Number(f.sort.value) || 100,
    active: true
  };
  try {
    await api('/api/admin/products', { method: 'POST', body: JSON.stringify(body) });
    $('#productModal').hidden = true;
    await loadProducts();
    toast('Товар сохранён');
  } catch (err) {
    toast(err.message);
  }
});

$('#productModal').addEventListener('click', e => {
  if (e.target.closest('[data-modal-close]')) $('#productModal').hidden = true;
});

/* ------------------------------- promo -------------------------------- */

async function loadPromo() {
  const data = await api('/api/admin/promo');
  const tbody = $('#promoTable tbody');
  tbody.textContent = '';
  for (const p of data.promos) {
    const tr = document.createElement('tr');

    const code = document.createElement('td');
    code.className = 'mono';
    code.textContent = p.code;
    tr.append(code);

    const disc = document.createElement('td');
    disc.className = 'num';
    disc.textContent = p.discount + '%';
    tr.append(disc);

    const left = document.createElement('td');
    left.textContent = p.uses_left < 0 ? 'без лимита' : p.uses_left;
    tr.append(left);

    const st = document.createElement('td');
    const chip = document.createElement('span');
    chip.className = 'status ' + (p.active ? 'status--delivered' : 'status--cancelled');
    chip.textContent = p.active ? 'Активен' : 'Выключен';
    st.append(chip);
    tr.append(st);

    const acts = document.createElement('td');
    const wrap = document.createElement('div');
    wrap.className = 'row-actions';
    wrap.append(action(p.active ? 'Выключить' : 'Включить', '', async () => {
      try {
        await api('/api/admin/promo/' + p.code + '/toggle', { method: 'POST' });
        await loadPromo();
      } catch (err) { toast(err.message); }
    }));
    acts.append(wrap);
    tr.append(acts);

    tbody.append(tr);
  }
}

$('#promoForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target.elements;
  try {
    await api('/api/admin/promo', {
      method: 'POST',
      body: JSON.stringify({
        code: f.code.value,
        discount: Number(f.discount.value),
        uses_left: f.uses_left.value === '' ? -1 : Number(f.uses_left.value)
      })
    });
    e.target.reset();
    await loadPromo();
    toast('Промокод сохранён');
  } catch (err) {
    toast(err.message);
  }
});

/* ------------------------------- settings ----------------------------- */

async function loadSettings() {
  const s = await api('/api/admin/settings');
  const f = $('#settingsForm').elements;
  f.server_ip.value = s.server_ip || '';
  f.payment_details.value = s.payment_details || '';
  f.contact_url.value = s.contact_url || '';
  $('#exportKey').textContent = s.export_key || '—';
  $('#exportKey').dataset.key = s.export_key || '';
}

$('#settingsForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target.elements;
  try {
    await api('/api/admin/settings', {
      method: 'POST',
      body: JSON.stringify({
        server_ip: f.server_ip.value,
        payment_details: f.payment_details.value,
        contact_url: f.contact_url.value
      })
    });
    toast('Настройки сохранены');
  } catch (err) {
    toast(err.message);
  }
});

$('#copyExport').addEventListener('click', async () => {
  const key = $('#exportKey').dataset.key;
  if (!key) return;
  try {
    await navigator.clipboard.writeText(key);
    toast('Ключ скопирован');
  } catch {
    toast(key);
  }
});

/* ------------------------------- audit -------------------------------- */

async function loadAudit() {
  const data = await api('/api/admin/audit');
  const tbody = $('#auditTable tbody');
  tbody.textContent = '';
  for (const a of data.entries) {
    const tr = document.createElement('tr');

    const t = document.createElement('td');
    t.className = 'muted';
    t.textContent = fmtDate(a.created_at);
    tr.append(t);

    const who = document.createElement('td');
    who.textContent = a.admin;
    tr.append(who);

    const act = document.createElement('td');
    act.textContent = a.action;
    tr.append(act);

    const meta = document.createElement('td');
    meta.className = 'muted';
    meta.textContent = a.meta || '—';
    tr.append(meta);

    tbody.append(tr);
  }
}

/* ------------------------------- load all ----------------------------- */

async function loadAll() {
  try {
    await Promise.all([loadStats(), loadOrders()]);
  } catch (err) {
    if (err.message !== 'unauthorized') toast(err.message);
  }
}
