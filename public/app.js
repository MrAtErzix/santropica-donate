'use strict';

const state = { products: new Map(), current: null, config: {} };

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

async function loadConfig() {
  try {
    const r = await fetch('/api/config');
    state.config = await r.json();
    if (state.config.serverIp) {
      $('#ipValue').textContent = state.config.serverIp;
      $('#ipChip').dataset.copy = state.config.serverIp;
      const footerIp = $('#footerIp');
      if (footerIp) footerIp.textContent = state.config.serverIp;
      const footerIpBottom = $('#footerIpBottom');
      if (footerIpBottom) footerIpBottom.textContent = state.config.serverIp;
    }
  } catch { /* офлайн — оставляем значения из разметки */ }
}

async function loadProducts() {
  try {
    const r = await fetch('/api/products');
    const data = await r.json();
    for (const p of data.products || []) state.products.set(p.slug, p);
  } catch { /* кнопки всё равно откроют форму с базовой ценой */ }
}

async function loadStats() {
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
    const r = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nick: fd.get('nick'),
        contact: fd.get('contact'),
        promo: fd.get('promo'),
        product: state.current.slug
      })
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
