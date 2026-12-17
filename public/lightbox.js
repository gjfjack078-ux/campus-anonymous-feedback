// 图片灯箱：黑 80% 遮罩 + 居中大图 + 左右箭头 + 计数 + Esc/点遮罩关闭
// 打开时从缩略图位置放大到中央（200ms 缩放淡入），左右切换带方向轻滑，关闭缩回原位。
// 图片标记：img[data-lightbox]；事件委托 + 每次实时查询，动态追加的图片也能点开。
// 尊重 prefers-reduced-motion（无动画，直接切换）。
(function () {
  'use strict';

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function getImgs() {
    return Array.prototype.slice.call(document.querySelectorAll('img[data-lightbox]')).filter(function (img) { return img.getClientRects().length > 0; });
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
  var closeButton = box.querySelector('.lb-close');
  var prevButton = box.querySelector('.lb-prev');
  var nextButton = box.querySelector('.lb-next');
  var idx = 0;
  var lastActive = null;
  var lastRect = null; // 打开时的缩略图位置（用于放大进入 / 缩小退出）
  var closing = false;
  var touchGesture = null;

  // 缩略图 → 中央的位移与初始缩放
  function rectFrom(el) {
    var r = el.getBoundingClientRect();
    return {
      dx: r.left + r.width / 2 - window.innerWidth / 2,
      dy: r.top + r.height / 2 - window.innerHeight / 2,
      s: Math.max(0.1, Math.min(0.85, r.width / Math.max(1, Math.min(window.innerWidth * 0.55, 640))))
    };
  }

  // 先摆到 from 状态（无过渡），下一帧回到原位（有过渡）→ 产生缩放/滑动动画
  function animateFrom(transform, opacity) {
    if (reduced) return;
    imgEl.classList.add('no-trans');
    imgEl.style.transform = transform;
    imgEl.style.opacity = opacity;
    void imgEl.offsetWidth; // 强制回流
    imgEl.classList.remove('no-trans');
    imgEl.style.transform = '';
    imgEl.style.opacity = '';
  }

  function show(i, dir) {
    resetSwipe();
    var imgs = getImgs();
    if (!imgs.length) return;
    idx = (i + imgs.length) % imgs.length;
    imgEl.src = imgs[idx].getAttribute('src');
    imgEl.alt = imgs[idx].alt;
    prevButton.hidden = nextButton.hidden = imgs.length < 2;
    countEl.textContent = (idx + 1) + ' / ' + imgs.length;
    if (dir) animateFrom('translateX(' + (dir > 0 ? 36 : -36) + 'px) scale(.97)', '0');
  }

  function open(img) {
    var imgs = getImgs();
    var i = imgs.indexOf(img);
    lastActive = img;
    lastRect = rectFrom(img);
    box.hidden = false;
    document.body.classList.add('lb-lock');
    show(i < 0 ? 0 : i);
    animateFrom('translate(' + lastRect.dx + 'px,' + lastRect.dy + 'px) scale(' + lastRect.s + ')', '.4');
    closeButton.focus();
  }

  function finishClose() {
    box.hidden = true;
    document.body.classList.remove('lb-lock');
    imgEl.src = '';
    imgEl.style.transform = '';
    imgEl.style.opacity = '';
    if (lastActive) lastActive.focus();
  }

  function close() {
    resetSwipe();
    if (closing || box.hidden) return;
    if (!reduced && lastRect) {
      closing = true;
      imgEl.style.transform = 'translate(' + lastRect.dx + 'px,' + lastRect.dy + 'px) scale(' + lastRect.s + ')';
      imgEl.style.opacity = '0';
      setTimeout(function () { closing = false; finishClose(); }, 200);
    } else {
      finishClose();
    }
  }

  // 事件委托：点击任意 img[data-lightbox] 都打开
  document.addEventListener('click', function (e) {
    var img = e.target.closest ? e.target.closest('img[data-lightbox]') : null;
    if (img) { e.preventDefault(); open(img); }
  });

  closeButton.addEventListener('click', close);
  prevButton.addEventListener('click', function () { show(idx - 1, -1); });
  nextButton.addEventListener('click', function () { show(idx + 1, 1); });
  box.addEventListener('click', function (e) { if (e.target === box) close(); });

  document.addEventListener('keydown', function (e) {
    if (box.hidden) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('img[data-lightbox]')) {
        e.preventDefault();
        open(e.target);
      }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'ArrowLeft' && !prevButton.hidden) show(idx - 1, -1);
    if (e.key === 'ArrowRight' && !nextButton.hidden) show(idx + 1, 1);
    var lastButton = nextButton.hidden ? closeButton : nextButton;
    if (e.key === 'Tab' && (document.activeElement === (e.shiftKey ? closeButton : lastButton) || !box.contains(document.activeElement))) {
      e.preventDefault();
      (e.shiftKey ? lastButton : closeButton).focus();
    }
  });
  // 学生手机端横向拖动切图，纵向和双指操作交给浏览器。
  function resetSwipe() {
    if (!touchGesture) return;
    touchGesture = null;
    imgEl.classList.remove('no-trans');
    if (!closing) { imgEl.style.transform = ''; imgEl.style.opacity = ''; }
  }
  imgEl.addEventListener('pointerdown', function (event) {
    if (event.pointerType !== 'touch' || !event.isPrimary || closing ||
        !document.body.classList.contains('student-scope') || !matchMedia('(max-width:767px)').matches) return;
    touchGesture = { id:event.pointerId, x:event.clientX, y:event.clientY, dx:0, horizontal:false };
    imgEl.setPointerCapture(event.pointerId);
  });
  imgEl.addEventListener('pointermove', function (event) {
    if (!touchGesture || touchGesture.id !== event.pointerId) return;
    var dx=event.clientX-touchGesture.x, dy=event.clientY-touchGesture.y;
    touchGesture.dx=dx;
    if (Math.abs(dx)>12 && Math.abs(dx)>Math.abs(dy)*1.2) touchGesture.horizontal=true;
    if (!touchGesture.horizontal || matchMedia('(prefers-reduced-motion:reduce)').matches ||
        document.body.classList.contains('phone-lite')) return;
    imgEl.classList.add('no-trans');
    imgEl.style.transform='translateX('+Math.max(-110,Math.min(110,dx*.65))+'px) scale(.985)';
  });
  imgEl.addEventListener('pointerup', function (event) {
    if (!touchGesture || touchGesture.id !== event.pointerId) return;
    var dx=touchGesture.dx, move=touchGesture.horizontal && Math.abs(dx)>60 && getImgs().length>1;
    resetSwipe();
    if (move) show(idx+(dx<0?1:-1),dx<0?1:-1);
  });
  imgEl.addEventListener('pointercancel',resetSwipe);
})();
