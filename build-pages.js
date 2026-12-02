'use strict';

/**
 * Сборка статической демо-версии для GitHub Pages в папку docs/.
 * Запуск: node build-pages.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const OUT = path.join(ROOT, 'docs');

const COPY = [
  'index.html',
  'order.html',
  'styles.css',
  'order.css',
  'app.js',
  'order.js',
  'static.js'
];

function read(name) {
  return fs.readFileSync(path.join(PUBLIC, name), 'utf8');
}

function write(name, content) {
  fs.writeFileSync(path.join(OUT, name), content, 'utf8');
}

function injectStatic(html, mainScript) {
  if (html.includes('src="static.js"')) return html;
  const tag = `<script src="static.js"></script>\n<script src="${mainScript}"></script>`;
  const original = `<script src="${mainScript}"></script>`;
  if (!html.includes(original)) {
    throw new Error(`Не найден ${original} — проверь разметку`);
  }
  return html.replace(original, tag);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

for (const name of COPY) {
  const src = path.join(PUBLIC, name);
  if (!fs.existsSync(src)) throw new Error(`Нет файла: ${src}`);
}

write('index.html', injectStatic(read('index.html'), 'app.js'));
write('order.html', injectStatic(read('order.html'), 'order.js'));

for (const name of ['styles.css', 'order.css', 'app.js', 'order.js', 'static.js']) {
  write(name, read(name));
}

// GitHub Pages: отключаем Jekyll, чтобы файлы отдавались как есть.
write('.nojekyll', '');

console.log('Готово: docs/');
for (const name of fs.readdirSync(OUT)) {
  const size = fs.statSync(path.join(OUT, name)).size;
  console.log(`  ${name} — ${size} Б`);
}
