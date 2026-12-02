'use strict';

/**
 * SANTROPICA — сайт доната + SQLite.
 * Запуск: node server.js   (Node 22+, без npm-зависимостей)
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = path.join(DATA, 'santropica.db');

fs.mkdirSync(DATA, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    subtitle TEXT,
    category TEXT NOT NULL DEFAULT 'misc',
    price INTEGER NOT NULL,
    old_price INTEGER,
    badge TEXT,
    note TEXT,
    sort INTEGER NOT NULL DEFAULT 100,
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT UNIQUE NOT NULL,
    nick TEXT NOT NULL,
    product_slug TEXT NOT NULL,
    product_title TEXT NOT NULL,
    amount INTEGER NOT NULL,
    discount INTEGER NOT NULL DEFAULT 0,
    promo TEXT,
    status TEXT NOT NULL DEFAULT 'new',
    contact TEXT,
    note TEXT,
    created_at TEXT NOT NULL,
    paid_at TEXT,
    delivered_at TEXT
  );

  CREATE TABLE IF NOT EXISTS promo_codes (
    code TEXT PRIMARY KEY,
    discount INTEGER NOT NULL,
    uses_left INTEGER NOT NULL DEFAULT -1,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    login TEXT UNIQUE NOT NULL,
    pass_hash TEXT NOT NULL,
    salt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    admin_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin TEXT,
    action TEXT NOT NULL,
    meta TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

/* ------------------------------- seed ------------------------------- */

const nowIso = () => new Date().toISOString();

function seedProducts() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
  if (count > 0) return;
  const items = [
    ['life', 'Жизнь', 'Ещё одна попытка. Выдаётся сразу после подтверждения оплаты.',
      'lives', 50, null, null, 'Максимум жизней на сервере — 3.', 10],
    ['territory', 'Донат-территория на спавне', 'Свой участок рядом со спавном: табличка с ником и защита границ.',
      'spawn', 75, null, 'у спавна', 'Размер и место согласуются с создателем.', 20],
    ['unban', 'Разбан', 'Снятие блокировки аккаунта. Действует бессрочно.',
      'access', 500, null, null, 'Не действует на баны за читы и скам.', 30],
    ['unmute', 'Размут', 'Снятие мута. Снова можно писать в чат.',
      'access', 150, null, null, 'Мут за повторные нарушения может быть выдан снова.', 40],
    ['crown', 'Золотая корона', 'Значок «Поддержавший проект» рядом с ником: чат, TAB, над головой.',
      'crown', 350, null, 'по сумме', 'Корона выдаётся автоматически при сумме поддержки от 350 ₽ — покупать отдельно не обязательно.', 50]
  ];
  const ins = db.prepare(`INSERT INTO products
    (slug,title,subtitle,category,price,old_price,badge,note,sort)
    VALUES (?,?,?,?,?,?,?,?,?)`);
  for (const it of items) ins.run(...it);
}

function seedSettings() {
  const defaults = {
    server_ip: '185.9.145.109:30117',
    payment_details: 'После оформления заказа с вами свяжется создатель: реквизиты и подтверждение — в личном сообщении.',
    contact_url: '',
    export_key: crypto.randomBytes(16).toString('hex')
  };
  const get = db.prepare('SELECT value FROM settings WHERE key=?');
  const put = db.prepare('INSERT INTO settings(key,value) VALUES(?,?)');
  for (const [k, v] of Object.entries(defaults)) {
    if (!get.get(k)) put.run(k, v);
  }
}

function seedAdmin() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM admins').get().c;
  if (count > 0) return;
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  db.prepare('INSERT INTO admins(login,pass_hash,salt) VALUES(?,?,?)')
    .run('admin', hash, salt);
  fs.writeFileSync(path.join(DATA, 'admin-password.txt'),
    `login: admin\npassword: ${password}\nСмените пароль после первого входа.\n`, 'utf8');
  console.log('\n  Админка: /admin.html');
  console.log('  Логин: admin');
  console.log('  Пароль: ' + password);
  console.log('  (сохранён в data/admin-password.txt)\n');
}

seedProducts();
seedSettings();
seedAdmin();

const getSetting = (k, d = '') => {
  const row = db.prepare('SELECT value FROM settings WHERE key=?').get(k);
  return row ? row.value : d;
};
const setSetting = (k, v) =>
  db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v));

/* ------------------------------ helpers ----------------------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2'
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Cache-Control': 'no-store',
    ...headers
  });
  res.end(body);
}
function json(res, status, data, headers = {}) {
  send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', ...headers });
}
function bad(res, msg, status = 400) { json(res, status, { error: msg }); }

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > 128 * 1024) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function audit(admin, action, meta) {
  db.prepare('INSERT INTO audit(admin,action,meta,created_at) VALUES(?,?,?,?)')
    .run(admin || 'system', action, meta ? JSON.stringify(meta) : null, nowIso());
}

const NICK_RE = /^[A-Za-z0-9_]{3,16}$/;

function orderPublicId() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += alphabet[crypto.randomInt(alphabet.length)];
  return 'SAN-' + s;
}

function publicOrder(row) {
  if (!row) return null;
  return {
    publicId: row.public_id,
    nick: row.nick,
    product: row.product_title,
    amount: row.amount,
    discount: row.discount,
    promo: row.promo,
    status: row.status,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    deliveredAt: row.delivered_at
  };
}

/* ------------------------------- auth ------------------------------- */

const loginAttempts = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || now > rec.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return false;
  }
  rec.count++;
  return rec.count > 8;
}

function createSession(adminId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + 12 * 3600 * 1000;
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions(token,admin_id,expires_at) VALUES(?,?,?)').run(token, adminId, expires);
  return { token, expires };
}

function currentAdmin(req) {
  const token = parseCookies(req).sid;
  if (!token) return null;
  const row = db.prepare(`SELECT a.id, a.login, s.expires_at FROM sessions s
    JOIN admins a ON a.id = s.admin_id WHERE s.token=?`).get(token);
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token=?').run(token);
    return null;
  }
  return { id: row.id, login: row.login };
}

function requireAdmin(req, res) {
  const admin = currentAdmin(req);
  if (!admin) { json(res, 401, { error: 'Требуется вход' }); return null; }
  return admin;
}

/* ------------------------------ routing ----------------------------- */

function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.resolve(PUBLIC, '.' + rel);
  if (!file.startsWith(PUBLIC + path.sep) && file !== PUBLIC) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Не найдено');
    const ext = path.extname(file).toLowerCase();
    send(res, 200, buf, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  });
}

async function handleApi(req, res, url) {
  const p = url.pathname;
  const method = req.method;
  const ip = req.socket.remoteAddress || '';

  /* ---------- public ---------- */

  if (p === '/api/config' && method === 'GET') {
    return json(res, 200, {
      serverIp: getSetting('server_ip'),
      paymentDetails: getSetting('payment_details'),
      contactUrl: getSetting('contact_url')
    });
  }

  if (p === '/api/products' && method === 'GET') {
    const rows = db.prepare(`SELECT slug,title,subtitle,category,price,old_price AS oldPrice,
      badge,note,sort FROM products WHERE active=1 ORDER BY sort, id`).all();
    return json(res, 200, { products: rows });
  }

  if (p === '/api/stats' && method === 'GET') {
    const revenue = db.prepare(`SELECT COALESCE(SUM(amount),0) AS s FROM orders
      WHERE status IN ('claimed','delivered')`).get().s;
    const orders = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE status!='cancelled'`).get().c;
    const delivered = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE status='delivered'`).get().c;
    return json(res, 200, { revenue, orders, delivered });
  }

  if (p === '/api/orders' && method === 'POST') {
    let body;
    try { body = await readBody(req); } catch { return bad(res, 'Некорректный запрос'); }
    const nick = String(body.nick || '').trim();
    const slug = String(body.product || '').trim();
    const contact = String(body.contact || '').trim().slice(0, 64);
    const promoRaw = String(body.promo || '').trim().toUpperCase().slice(0, 32);

    if (!NICK_RE.test(nick)) return bad(res, 'Ник: 3–16 символов, латиница, цифры и «_».');
    const product = db.prepare('SELECT * FROM products WHERE slug=? AND active=1').get(slug);
    if (!product) return bad(res, 'Товар не найден.');

    let discount = 0;
    let promo = null;
    if (promoRaw) {
      const code = db.prepare('SELECT * FROM promo_codes WHERE code=? AND active=1').get(promoRaw);
      if (!code) return bad(res, 'Промокод не найден или уже не действует.');
      if (code.uses_left === 0) return bad(res, 'У промокода закончились использования.');
      discount = Math.max(0, Math.min(90, code.discount));
      promo = code.code;
    }

    const amount = Math.max(1, Math.round(product.price * (100 - discount) / 100));
    let publicId = orderPublicId();
    for (let i = 0; i < 5; i++) {
      if (!db.prepare('SELECT 1 FROM orders WHERE public_id=?').get(publicId)) break;
      publicId = orderPublicId();
    }

    const info = db.prepare(`INSERT INTO orders
      (public_id,nick,product_slug,product_title,amount,discount,promo,status,contact,created_at)
      VALUES (?,?,?,?,?,?,?,'new',?,?)`)
      .run(publicId, nick, product.slug, product.title, amount, discount, promo, contact, nowIso());

    if (promo) {
      db.prepare(`UPDATE promo_codes SET uses_left = CASE WHEN uses_left > 0 THEN uses_left - 1 ELSE uses_left END
        WHERE code=?`).run(promo);
    }

    return json(res, 201, {
      publicId,
      amount,
      discount,
      product: product.title,
      nick,
      status: 'new',
      orderId: Number(info.lastInsertRowid)
    });
  }

  {
    const m = p.match(/^\/api\/orders\/(SAN-[A-Z0-9]+)$/);
    if (m && method === 'GET') {
      const row = db.prepare('SELECT * FROM orders WHERE public_id=?').get(m[1]);
      if (!row) return json(res, 404, { error: 'Заказ не найден.' });
      return json(res, 200, publicOrder(row));
    }
  }

  {
    const m = p.match(/^\/api\/orders\/(SAN-[A-Z0-9]+)\/claim$/);
    if (m && method === 'POST') {
      const row = db.prepare('SELECT * FROM orders WHERE public_id=?').get(m[1]);
      if (!row) return json(res, 404, { error: 'Заказ не найден.' });
      if (row.status === 'cancelled') return bad(res, 'Заказ отменён.');
      if (row.status === 'new') {
        db.prepare(`UPDATE orders SET status='claimed', paid_at=? WHERE id=?`).run(nowIso(), row.id);
      }
      return json(res, 200, publicOrder(db.prepare('SELECT * FROM orders WHERE id=?').get(row.id)));
    }
  }

  /* ---------- admin auth ---------- */

  if (p === '/api/admin/login' && method === 'POST') {
    if (rateLimited(ip)) return bad(res, 'Слишком много попыток. Подождите 10 минут.', 429);
    let body;
    try { body = await readBody(req); } catch { return bad(res, 'Некорректный запрос'); }
    const login = String(body.login || '').trim();
    const password = String(body.password || '');
    const admin = db.prepare('SELECT * FROM admins WHERE login=?').get(login);
    let ok = false;
    if (admin) {
      const hash = crypto.scryptSync(password, admin.salt, 64);
      const stored = Buffer.from(admin.pass_hash, 'hex');
      ok = stored.length === hash.length && crypto.timingSafeEqual(stored, hash);
    }
    if (!ok) return bad(res, 'Неверный логин или пароль.', 401);
    const { token, expires } = createSession(admin.id);
    audit(admin.login, 'login');
    return json(res, 200, { login: admin.login }, {
      'Set-Cookie': `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor((expires - Date.now()) / 1000)}`
    });
  }

  if (p === '/api/admin/logout' && method === 'POST') {
    const token = parseCookies(req).sid;
    if (token) db.prepare('DELETE FROM sessions WHERE token=?').run(token);
    return json(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
  }

  if (p === '/api/admin/me' && method === 'GET') {
    const admin = currentAdmin(req);
    if (!admin) return json(res, 401, { error: 'Требуется вход' });
    return json(res, 200, { login: admin.login });
  }

  /* ---------- admin api ---------- */

  if (p.startsWith('/api/admin/')) {
    const admin = requireAdmin(req, res);
    if (!admin) return;

    if (p === '/api/admin/stats' && method === 'GET') {
      const all = db.prepare(`SELECT
        COALESCE(SUM(CASE WHEN status IN ('claimed','delivered') THEN amount ELSE 0 END),0) AS revenue,
        COUNT(*) AS total,
        SUM(CASE WHEN status='new' THEN 1 ELSE 0 END) AS fresh,
        SUM(CASE WHEN status='claimed' THEN 1 ELSE 0 END) AS claimed,
        SUM(CASE WHEN status='delivered' THEN 1 ELSE 0 END) AS delivered,
        SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) AS cancelled
        FROM orders`).get();
      const today = db.prepare(`SELECT COALESCE(SUM(amount),0) AS s, COUNT(*) AS c FROM orders
        WHERE status IN ('claimed','delivered') AND date(created_at) = date('now')`).get();
      const week = db.prepare(`SELECT COALESCE(SUM(amount),0) AS s FROM orders
        WHERE status IN ('claimed','delivered') AND created_at >= datetime('now','-7 days')`).get();
      const series = db.prepare(`SELECT date(created_at) AS day, COALESCE(SUM(amount),0) AS s
        FROM orders WHERE status IN ('claimed','delivered') AND created_at >= datetime('now','-13 days')
        GROUP BY date(created_at) ORDER BY day`).all();
      const top = db.prepare(`SELECT product_title AS title, COUNT(*) AS c FROM orders
        WHERE status!='cancelled' GROUP BY product_slug ORDER BY c DESC LIMIT 1`).get();
      return json(res, 200, { ...all, today, week: week.s, series, top: top || null });
    }

    if (p === '/api/admin/orders' && method === 'GET') {
      const status = url.searchParams.get('status') || '';
      const q = (url.searchParams.get('q') || '').trim();
      let sql = 'SELECT * FROM orders';
      const where = [];
      const args = [];
      if (['new', 'claimed', 'delivered', 'cancelled'].includes(status)) {
        where.push('status=?'); args.push(status);
      }
      if (q) {
        where.push('(nick LIKE ? OR public_id LIKE ? OR product_title LIKE ?)');
        args.push(`%${q}%`, `%${q}%`, `%${q}%`);
      }
      if (where.length) sql += ' WHERE ' + where.join(' AND ');
      sql += ' ORDER BY id DESC LIMIT 300';
      return json(res, 200, { orders: db.prepare(sql).all(...args) });
    }

    {
      const m = p.match(/^\/api\/admin\/orders\/(\d+)\/status$/);
      if (m && method === 'POST') {
        let body;
        try { body = await readBody(req); } catch { return bad(res, 'Некорректный запрос'); }
        const status = String(body.status || '');
        if (!['new', 'claimed', 'delivered', 'cancelled'].includes(status)) return bad(res, 'Неизвестный статус.');
        const order = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(m[1]));
        if (!order) return json(res, 404, { error: 'Заказ не найден.' });
        const paidAt = status === 'claimed' || status === 'delivered'
          ? (order.paid_at || nowIso()) : null;
        const deliveredAt = status === 'delivered' ? (order.delivered_at || nowIso()) : null;
        db.prepare('UPDATE orders SET status=?, paid_at=?, delivered_at=? WHERE id=?')
          .run(status, paidAt, deliveredAt, order.id);
        audit(admin.login, 'order.status', { id: order.id, publicId: order.public_id, from: order.status, to: status });
        return json(res, 200, { ok: true });
      }
    }

    if (p === '/api/admin/products' && method === 'GET') {
      return json(res, 200, { products: db.prepare('SELECT * FROM products ORDER BY sort, id').all() });
    }

    if (p === '/api/admin/products' && method === 'POST') {
      let b;
      try { b = await readBody(req); } catch { return bad(res, 'Некорректный запрос'); }
      const slug = String(b.slug || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      const title = String(b.title || '').trim().slice(0, 80);
      if (!slug || !title) return bad(res, 'Нужны slug и название.');
      const price = Math.max(1, Math.round(Number(b.price) || 0));
      const data = [
        title,
        String(b.subtitle || '').slice(0, 200),
        String(b.category || 'misc').slice(0, 24),
        price,
        b.old_price ? Math.max(1, Math.round(Number(b.old_price))) : null,
        b.badge ? String(b.badge).slice(0, 24) : null,
        b.note ? String(b.note).slice(0, 300) : null,
        Math.round(Number(b.sort) || 100),
        b.active === false || b.active === 0 ? 0 : 1
      ];
      const existing = db.prepare('SELECT id FROM products WHERE slug=?').get(slug);
      if (existing) {
        db.prepare(`UPDATE products SET title=?,subtitle=?,category=?,price=?,old_price=?,
          badge=?,note=?,sort=?,active=? WHERE slug=?`).run(...data, slug);
      } else {
        db.prepare(`INSERT INTO products
          (title,subtitle,category,price,old_price,badge,note,sort,active,slug)
          VALUES (?,?,?,?,?,?,?,?,?,?)`).run(...data, slug);
      }
      audit(admin.login, 'product.save', { slug });
      return json(res, 200, { ok: true });
    }

    {
      const m = p.match(/^\/api\/admin\/products\/(\d+)\/toggle$/);
      if (m && method === 'POST') {
        db.prepare('UPDATE products SET active = 1 - active WHERE id=?').run(Number(m[1]));
        audit(admin.login, 'product.toggle', { id: Number(m[1]) });
        return json(res, 200, { ok: true });
      }
    }

    if (p === '/api/admin/promo' && method === 'GET') {
      return json(res, 200, { promos: db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC').all() });
    }

    if (p === '/api/admin/promo' && method === 'POST') {
      let b;
      try { b = await readBody(req); } catch { return bad(res, 'Некорректный запрос'); }
      const code = String(b.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
      const discount = Math.round(Number(b.discount) || 0);
      const uses = b.uses_left === undefined || b.uses_left === '' ? -1 : Math.round(Number(b.uses_left));
      if (!code) return bad(res, 'Нужен код.');
      if (discount < 1 || discount > 90) return bad(res, 'Скидка: 1–90%.');
      db.prepare(`INSERT INTO promo_codes(code,discount,uses_left,active,created_at) VALUES(?,?,?,1,?)
        ON CONFLICT(code) DO UPDATE SET discount=excluded.discount, uses_left=excluded.uses_left, active=1`)
        .run(code, discount, uses, nowIso());
      audit(admin.login, 'promo.save', { code, discount, uses });
      return json(res, 200, { ok: true });
    }

    {
      const m = p.match(/^\/api\/admin\/promo\/([A-Z0-9_-]+)\/toggle$/);
      if (m && method === 'POST') {
        db.prepare('UPDATE promo_codes SET active = 1 - active WHERE code=?').run(m[1]);
        audit(admin.login, 'promo.toggle', { code: m[1] });
        return json(res, 200, { ok: true });
      }
    }

    if (p === '/api/admin/settings' && method === 'GET') {
      const rows = db.prepare('SELECT key,value FROM settings').all();
      const out = {};
      for (const r of rows) out[r.key] = r.value;
      return json(res, 200, out);
    }

    if (p === '/api/admin/settings' && method === 'POST') {
      let b;
      try { b = await readBody(req); } catch { return bad(res, 'Некорректный запрос'); }
      const allowed = ['server_ip', 'payment_details', 'contact_url'];
      for (const k of allowed) {
        if (typeof b[k] === 'string') setSetting(k, b[k].slice(0, 1000));
      }
      audit(admin.login, 'settings.save');
      return json(res, 200, { ok: true });
    }

    if (p === '/api/admin/audit' && method === 'GET') {
      return json(res, 200, { entries: db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all() });
    }
  }

  /* ---------- server integration ---------- */

  if (p === '/api/export/claimed' && method === 'GET') {
    if (url.searchParams.get('key') !== getSetting('export_key')) {
      return json(res, 403, { error: 'Неверный ключ.' });
    }
    const rows = db.prepare(`SELECT public_id AS publicId, nick, product_slug AS product, amount, created_at AS createdAt
      FROM orders WHERE status='claimed' ORDER BY id`).all();
    return json(res, 200, { orders: rows });
  }

  if (p === '/api/export/ack' && method === 'POST') {
    if (url.searchParams.get('key') !== getSetting('export_key')) {
      return json(res, 403, { error: 'Неверный ключ.' });
    }
    let b;
    try { b = await readBody(req); } catch { return bad(res, 'Некорректный запрос'); }
    const ids = Array.isArray(b.publicIds) ? b.publicIds.slice(0, 100) : [];
    let n = 0;
    for (const id of ids) {
      const r = db.prepare(`UPDATE orders SET status='delivered', delivered_at=?
        WHERE public_id=? AND status='claimed'`).run(nowIso(), String(id));
      n += Number(r.changes || 0);
    }
    if (n) audit('server', 'order.delivered', { count: n });
    return json(res, 200, { delivered: n });
  }

  return json(res, 404, { error: 'Не найдено' });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url.pathname);
    }
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: 'Внутренняя ошибка' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n  SANTROPICA — донат\n  http://localhost:${PORT}`);
  console.log(`  Админка: http://localhost:${PORT}/admin.html\n`);
});
