'use strict';

/**
 * Демо-режим для GitHub Pages.
 * Подключается ПЕРЕД app.js / order.js в собранной папке docs/.
 * Заказы хранятся в localStorage браузера, сервер и SQLite не используются.
 */

window.STATIC_MODE = true;

window.STATIC_CONFIG = {
  serverIp: '185.9.145.109:30117',
  paymentDetails:
    'Это демонстрационная версия сайта на GitHub Pages: реальная оплата здесь не проходит, ' +
    'заказ сохраняется только в этом браузере. На рабочем сайте после оформления заказа ' +
    'с вами связывается создатель и присылает реквизиты.',
  contactUrl: ''
};

window.STATIC_PRODUCTS = [
  {
    slug: 'life',
    title: 'Жизнь',
    subtitle: 'Ещё одна попытка. Выдаётся сразу после подтверждения оплаты.',
    category: 'lives',
    price: 50,
    oldPrice: null,
    badge: null,
    note: 'Максимум жизней на сервере — 3.',
    sort: 10
  },
  {
    slug: 'territory',
    title: 'Донат-территория на спавне',
    subtitle: 'Свой участок рядом со спавном: табличка с ником и защита границ.',
    category: 'spawn',
    price: 75,
    oldPrice: null,
    badge: 'у спавна',
    note: 'Размер и место согласуются с создателем.',
    sort: 20
  },
  {
    slug: 'unban',
    title: 'Разбан',
    subtitle: 'Снятие блокировки аккаунта. Действует бессрочно.',
    category: 'access',
    price: 500,
    oldPrice: null,
    badge: null,
    note: 'Не действует на баны за читы и скам.',
    sort: 30
  },
  {
    slug: 'unmute',
    title: 'Размут',
    subtitle: 'Снятие мута. Снова можно писать в чат.',
    category: 'access',
    price: 150,
    oldPrice: null,
    badge: null,
    note: 'Мут за повторные нарушения может быть выдан снова.',
    sort: 40
  },
  {
    slug: 'crown',
    title: 'Золотая корона',
    subtitle: 'Значок «Поддержавший проект» рядом с ником: чат, TAB, над головой.',
    category: 'crown',
    price: 350,
    oldPrice: null,
    badge: 'по сумме',
    note: 'Корона выдаётся автоматически при сумме поддержки от 350 ₽ — покупать отдельно не обязательно.',
    sort: 50
  }
];

/* Плашка «демо» + свои стили, чтобы не трогать основной styles.css */
(function () {
  var css =
    '.demo-banner{' +
    'position:relative;z-index:2;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline;' +
    'padding:10px var(--pad);border-bottom:1px solid var(--line);' +
    'background:#221e15;color:#9c927e;font-size:11px;letter-spacing:.02em;line-height:1.5}' +
    '.demo-banner b{color:#d9a13a;font-weight:600;letter-spacing:.14em;text-transform:uppercase;font-size:9px}' +
    '.demo-banner span{max-width:70ch}' +
    '@media(max-width:560px){.demo-banner{padding:9px 16px}}';

  function mount() {
    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);

    if (document.querySelector('.demo-banner')) return;

    var bar = document.createElement('div');
    bar.className = 'demo-banner';
    bar.innerHTML =
      '<b>Демо · GitHub Pages</b>' +
      '<span>Заказы сохраняются только в этом браузере. Рабочая версия с базой данных — ' +
      'на локальном сервере сайта.</span>';

    var body = document.body;
    body.insertBefore(bar, body.firstChild);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
