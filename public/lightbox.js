// 图片灯箱：黑 80% 遮罩 + 居中大图 + 左右箭头 + 计数 + Esc/点遮罩关闭
// 图片标记：img[data-lightbox]；打开与切换带 200ms 淡入缩放。
// 使用事件委托 + 每次实时查询，动态追加的图片（信件 ajax、加载更多）也能点开。
// 尊重 prefers-reduced-motion（无动画，直接切换）。
(function () {
  'use strict';

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function getImgs() {
    return Array.prototype.slice.call(document.querySelectorAll('img[data-lightbox]'));
  }

  var box = document.createElement('div');
  box.className = 'lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', '图片浏览');
  box.hidden = true;
  box.innerHTML =
    '<button type="button" class="lb-btn lb-close" aria-label="关闭">' +
    '<svg class="icn" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>' +
    '<img class="lb-img" alt="">' +
    '<button type="button" class="lb-btn lb-prev" aria-label="上一张">' +
    '<svg class="icn" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg></button>' +
    '<button type="button" class="lb-btn lb-next" aria-label="下一张">' +
    '<svg class="icn" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg></button>' +
    '<span class="lb-count"></span>';
  document.body.appendChild(box);

  var imgEl = box.querySelector('.lb-img');
  var countEl = box.querySelector('.lb-count');
  var idx = 0;
  var lastActive = null;

  function show(i) {
    var imgs = getImgs();
    if (!imgs.length) return;
    idx = (i + imgs.length) % imgs.length;
    imgEl.classList.remove('is-in');
    imgEl.src = imgs[idx].getAttribute('src');
    countEl.textContent = (idx + 1) + ' / ' + imgs.length;
    void imgEl.offsetWidth;
    if (!reduced) imgEl.classList.add('is-in');
  }

  function open(img) {
    var imgs = getImgs();
    var i = imgs.indexOf(img);
    lastActive = document.activeElement;
    show(i < 0 ? 0 : i);
    box.hidden = false;
    document.body.classList.add('lb-lock');
    box.querySelector('.lb-close').focus();
  }

  function close() {
    box.hidden = true;
    document.body.classList.remove('lb-lock');
    imgEl.src = '';
    if (lastActive && lastActive.focus) lastActive.focus();
  }

  // 事件委托：点击任意 img[data-lightbox] 都打开
  document.addEventListener('click', function (e) {
    var img = e.target.closest ? e.target.closest('img[data-lightbox]') : null;
    if (img) { e.preventDefault(); open(img); }
  });

  box.querySelector('.lb-close').addEventListener('click', close);
  box.querySelector('.lb-prev').addEventListener('click', function () { show(idx - 1); });
  box.querySelector('.lb-next').addEventListener('click', function () { show(idx + 1); });
  box.addEventListener('click', function (e) { if (e.target === box) close(); });

  document.addEventListener('keydown', function (e) {
    if (box.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'ArrowLeft') show(idx - 1);
    if (e.key === 'ArrowRight') show(idx + 1);
  });
})();
