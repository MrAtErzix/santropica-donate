'use strict';

const $ = s => document.querySelector(s);
const money = n => new Intl.NumberFormat('ru-RU').format(n) + ' ₽';
const fmtDate = iso => iso
  ? new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })
  : '—';

const STATUS = {
  new: { label: 'Ожидает оплаты', cls: 'stamp--wait',
    hint: 'Переведи сумму создателю по реквизитам ниже. Когда оплатишь — нажми «Я оплатил», и заявка попадёт в очередь.' },
  claimed: { label: 'Ждёт подтверждения', cls: 'stamp--wait',
    hint: 'Оплата отмечена. Создатель проверит перевод и выдаст предмет в игре. Статус обновится здесь.' },
  delivered: { label: 'Выдан', cls: 'stamp--ok',
    hint: 'Заказ закрыт: предмет выдан. Спасибо за поддержку сервера.' },
  cancelled: { label: 'Отменён', cls: 'stamp--bad',
    hint: 'Заказ отменён. Если это ошибка — свяжись с создателем и назови номер заказа.' }
};

const params = new URLSearchParams(location.search);
let orderId = (params.get('id') || '').toUpperCase();
let timer = null;
const STATIC = window.STATIC_MODE === true;

function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('is-on');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('is-on'), 2200);
}

async function loadConfig() {
  if (STATIC && window.STATIC_CONFIG) {
    $('#payDetails').textContent = window.STATIC_CONFIG.paymentDetails || '';
    const footerIp = document.getElementById('footerIp');
    if (footerIp) footerIp.textContent = window.STATIC_CONFIG.serverIp;
    const footerIpBottom = document.getElementById('footerIpBottom');
    if (footerIpBottom) footerIpBottom.textContent = window.STATIC_CONFIG.serverIp;
    return;
  }
  try {
    const r = await fetch('/api/config');
    const c = await r.json();
    $('#payDetails').textContent = c.paymentDetails || '';
    const footerIp = document.getElementById('footerIp');
    if (footerIp && c.serverIp) footerIp.textContent = c.serverIp;
    const footerIpBottom = document.getElementById('footerIpBottom');
    if (footerIpBottom && c.serverIp) footerIpBottom.textContent = c.serverIp;
  } catch { /* без реквизитов */ }
}

function showError(text) {
  const el = $('#orderError');
  el.textContent = text;
  el.hidden = false;
  $('#ticket').hidden = true;
  $('#searchBlock').hidden = false;
}

async function loadOrder() {
  if (!orderId) {
    $('#searchBlock').hidden = false;
    $('#ticket').hidden = true;
    return;
  }
  if (STATIC) {
    try {
      const raw = localStorage.getItem('santropica:order:' + orderId);
      if (!raw) return showError('В демо-версии заказ хранится только в том браузере, где его создали. Создай новый заказ на главной.');
      render(JSON.parse(raw));
    } catch {
      showError('Не удалось прочитать демо-заказ.');
    }
    return;
  }
  try {
    const r = await fetch('/api/orders/' + encodeURIComponent(orderId));
    const data = await r.json();
    if (!r.ok) return showError(data.error || 'Заказ не найден.');
    render(data);
  } catch {
    showError('Сервер недоступен. Проверь соединение.');
  }
}

function render(o) {
  $('#searchBlock').hidden = true;
  $('#orderError').hidden = true;
  $('#ticket').hidden = false;

  $('#orderId').textContent = o.publicId;
  $('#orderProduct').textContent = o.product;
  $('#orderNick').textContent = o.nick;
  $('#orderAmount').textContent = money(o.amount);
  $('#orderDiscount').textContent = o.discount ? o.discount + '%' + (o.promo ? ' · ' + o.promo : '') : '—';
  $('#orderCreated').textContent = fmtDate(o.createdAt);
  $('#orderPaid').textContent = fmtDate(o.paidAt);

  const st = STATUS[o.status] || STATUS.new;
  const stamp = $('#statusStamp');
  stamp.textContent = st.label;
  stamp.className = 'stamp ' + st.cls;
  $('#orderHint').textContent = st.hint;

  $('#claimBtn').hidden = o.status !== 'new';
  if (o.status === 'delivered') {
    $('#refreshBtn').textContent = 'Заказ закрыт';
    $('#refreshBtn').disabled = true;
  }
}

$('#claimBtn').addEventListener('click', async () => {
  const btn = $('#claimBtn');
  btn.disabled = true;
  btn.textContent = 'Отмечаем…';
  try {
    if (STATIC) {
      const raw = localStorage.getItem('santropica:order:' + orderId);
      if (!raw) { toast('Демо-заказ не найден'); return; }
      const order = JSON.parse(raw);
      if (order.status === 'new') {
        order.status = 'claimed';
        order.paidAt = new Date().toISOString();
        localStorage.setItem('santropica:order:' + orderId, JSON.stringify(order));
      }
      render(order);
      toast('Демо: отмечено. На реальном сервере заявка уйдёт создателю.');
      return;
    }
    const r = await fetch('/api/orders/' + encodeURIComponent(orderId) + '/claim', { method: 'POST' });
    const data = await r.json();
    if (!r.ok) { toast(data.error || 'Не получилось'); return; }
    render(data);
    toast('Отмечено. Ждём подтверждения создателя.');
  } catch {
    toast('Сервер недоступен');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Я оплатил';
  }
});

$('#refreshBtn').addEventListener('click', () => {
  loadOrder();
  toast('Статус обновлён');
});

$('#searchForm').addEventListener('submit', e => {
  e.preventDefault();
  const value = new FormData(e.target).get('id').toString().trim().toUpperCase();
  if (!value) return;
  orderId = value;
  history.replaceState(null, '', 'order.html?id=' + encodeURIComponent(orderId));
  loadOrder();
});

loadConfig();
loadOrder();
timer = setInterval(loadOrder, 12000);
window.addEventListener('beforeunload', () => clearInterval(timer));
