'use strict';

const state = { products: new Map(), current: null, config: {} };
const STATIC = window.STATIC_MODE === true;

const $ = (sel, root = document) => root.querySelector(sel);
const money = n => new Intl.NumberFormat('ru-RU').format(n) + ' ₽';

function toast(text) {
  let el = $('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add('is-on');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('is-on'), 2200);
}

function applyConfig(config) {
  state.config = config || {};
  if (state.config.serverIp) {
    $('#ipValue').textContent = state.config.serverIp;
    $('#ipChip').dataset.copy = state.config.serverIp;
    const footerIp = $('#footerIp');
    if (footerIp) footerIp.textContent = state.config.serverIp;
    const footerIpBottom = $('#footerIpBottom');
    if (footerIpBottom) footerIpBottom.textContent = state.config.serverIp;
  }
}

async function loadConfig() {
  if (STATIC && window.STATIC_CONFIG) {
    applyConfig(window.STATIC_CONFIG);
    return;
  }
  try {
    const r = await fetch('/api/config');
    applyConfig(await r.json());
  } catch { /* офлайн — оставляем значения из разметки */ }
}

async function loadProducts() {
  if (STATIC) {
    for (const p of window.STATIC_PRODUCTS || []) state.products.set(p.slug, p);
    return;
  }
  try {
    const r = await fetch('/api/products');
    const data = await r.json();
    for (const p of data.products || []) state.products.set(p.slug, p);
  } catch {
    for (const p of window.STATIC_PRODUCTS || []) state.products.set(p.slug, p);
  }
}

async function loadStats() {
  if (STATIC) {
    $('#statRevenue').textContent = '0';
    $('#statOrders').textContent = '0';
    $('#statDelivered').textContent = '0';
    const note = document.querySelector('.ledger__note');
    if (note) note.textContent = 'Демо-версия на GitHub Pages: заказы хранятся только в этом браузере.';
    return;
  }
  try {
    const r = await fetch('/api/stats');
    const s = await r.json();
    $('#statRevenue').textContent = new Intl.NumberFormat('ru-RU').format(s.revenue || 0);
    $('#statOrders').textContent = s.orders || 0;
    $('#statDelivered').textContent = s.delivered || 0;
  } catch { /* тихо */ }
}

/* ------------------------------- drawer ------------------------------- */

const drawer = $('#drawer');
const form = $('#orderForm');
const formError = $('#formError');

function openDrawer(slug) {
  const p = state.products.get(slug);
  state.current = p || { slug, title: 'Заказ', price: 0, subtitle: '' };
  $('#drawerTitle').textContent = state.current.title;
  $('#drawerSub').textContent = state.current.subtitle || '';
  $('#drawerTotal').textContent = money(state.current.price || 0);
  formError.textContent = '';
  form.reset();
  drawer.hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => form.elements.nick.focus(), 60);
}

function closeDrawer() {
  drawer.hidden = true;
  document.body.style.overflow = '';
}

document.addEventListener('click', e => {
  const buy = e.target.closest('[data-buy]');
  if (buy) { openDrawer(buy.dataset.buy); return; }
  if (e.target.closest('[data-close]')) closeDrawer();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !drawer.hidden) closeDrawer();
});

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (!state.current) return;
  formError.textContent = '';
  const btn = $('#drawerSubmit');
  btn.disabled = true;
  btn.textContent = 'Создаём…';
  try {
    const fd = new FormData(form);
    const payload = {
      nick: fd.get('nick'),
      contact: fd.get('contact'),
      promo: fd.get('promo'),
      product: state.current.slug
    };

    if (STATIC) {
      const nick = String(payload.nick || '').trim();
      if (!/^[A-Za-z0-9_]{3,16}$/.test(nick)) {
        formError.textContent = 'Ник: 3–16 символов, латиница, цифры и «_».';
        return;
      }
      const promo = String(payload.promo || '').trim().toUpperCase();
      let discount = 0;
      if (promo) {
        if (promo === 'SANTROPICA') discount = 10;
        else { formError.textContent = 'В демо-версии работает только промокод SANTROPICA.'; return; }
      }
      const amount = Math.max(1, Math.round((state.current.price || 0) * (100 - discount) / 100));
      const id = 'SAN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
      const order = {
        publicId: id,
        nick,
        product: state.current.title,
        amount,
        discount,
        promo: discount ? promo : null,
        status: 'new',
        createdAt: new Date().toISOString(),
        paidAt: null,
        deliveredAt: null
      };
      try { localStorage.setItem('santropica:order:' + id, JSON.stringify(order)); } catch {}
      location.href = 'order.html?id=' + encodeURIComponent(id);
      return;
    }

    const r = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await r.json();
    if (!r.ok) {
      formError.textContent = data.error || 'Не получилось создать заказ.';
      return;
    }
    location.href = 'order.html?id=' + encodeURIComponent(data.publicId);
  } catch {
    formError.textContent = 'Сервер недоступен. Попробуй ещё раз.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Создать заказ';
  }
});

/* ------------------------------- IP copy ------------------------------ */

$('#ipChip').addEventListener('click', async () => {
  const value = $('#ipChip').dataset.copy || $('#ipValue').textContent;
  try {
    await navigator.clipboard.writeText(value);
    toast('IP скопирован: ' + value);
  } catch {
    toast(value);
  }
});

loadConfig();
loadProducts();
loadStats();
