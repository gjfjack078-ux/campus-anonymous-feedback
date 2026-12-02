// 校园匿名交流与意见反馈平台 · 全站交互增强（原生 JS，零依赖）
// 功能：toast 提示 / data-confirm 站内确认框（事件委托，支持动态注入的表单）/
//       字数统计 / 提交防重复 + 旋转小圈 / 相对时间 / 入场动画 / 回到顶部 /
//       发帖选区面板 / 最近搜索 / 点赞收藏局部刷新 / 图片选择预览 /
//       Ctrl+Enter 发送 / 信件两栏对话区 / 投票选项与进度条 / 举报模态框
(function () {
  'use strict';

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Toast ---------- */
  var toastWrap = null;
  function ensureToastWrap() {
    if (!toastWrap) {
      toastWrap = document.createElement('div');
      toastWrap.className = 'toast-wrap';
      document.body.appendChild(toastWrap);
    }
    return toastWrap;
  }
  function showToast(text) {
    var el = document.createElement('div');
    el.className = 'toast toast-success';
    el.textContent = text;
    ensureToastWrap().appendChild(el);
    setTimeout(function () {
      el.classList.add('is-leaving');
      setTimeout(function () { el.remove(); }, 450);
    }, 2600);
  }
  // 服务端渲染的成功提示条 → 悬浮 toast，并把原提示条移除
  document.querySelectorAll('.alert-success').forEach(function (el) {
    showToast(el.textContent.trim());
    el.remove();
  });

  /* ---------- 自定义确认框（替代原生 confirm，事件委托版） ---------- */
  var pendingForm = null;
  function openModal(message, btnText) {
    var backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    var modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML =
      '<h3>确认操作</h3><p></p>' +
      '<div class="modal-actions">' +
      '<button type="button" class="btn-ghost" data-act="cancel">取消</button>' +
      '<button type="button" class="btn-danger" data-act="ok"></button>' +
      '</div>';
    modal.querySelector('p').textContent = message;
    modal.querySelector('[data-act="ok"]').textContent = btnText || '确认';
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    function close() { backdrop.remove(); pendingForm = null; }
    modal.querySelector('[data-act="cancel"]').addEventListener('click', close);
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) close(); });
    modal.querySelector('[data-act="ok"]').addEventListener('click', function () {
      var form = pendingForm;
      close();
      if (form) {
        form.dataset.confirmSkip = '1';
        form.requestSubmit ? form.requestSubmit() : form.submit();
      }
    });
  }

  /* ---------- 提交统一处理：确认框拦截 + 防重复 + 旋转小圈 ---------- */
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!(form instanceof HTMLFormElement)) return;

    // 已在确认后放行 / 已由 ajax 接管
    if (form.dataset.confirmSkip === '1') { delete form.dataset.confirmSkip; return; }

    // data-confirm：先弹站内确认框
    if (form.hasAttribute('data-confirm')) {
      e.preventDefault();
      pendingForm = form;
      openModal(form.getAttribute('data-confirm'), form.getAttribute('data-confirm-btn'));
      return;
    }

    // 防重复提交：按钮禁用 + 旋转小圈（CSS .is-loading）
    var btn = form.querySelector('button[type="submit"], .btn-primary');
    if (btn && !btn.disabled) btn.classList.add('is-loading'), btn.disabled = true;
  }, false);

  /* ---------- 文本域字数统计（支持动态注入内容重新初始化） ---------- */
  function bindCounter(ta) {
    if (ta.__counterBound) return;
    ta.__counterBound = true;
    var max = parseInt(ta.getAttribute('data-max'), 10);
    if (!max) return;
    var counter = document.createElement('div');
    counter.className = 'char-counter';
    ta.insertAdjacentElement('afterend', counter);
    function update() {
      var len = ta.value.length;
      counter.textContent = len + ' / ' + max;
      counter.classList.toggle('is-near', len >= max * 0.85 && len < max);
      counter.classList.toggle('is-max', len >= max);
    }
    ta.addEventListener('input', update);
    update();
  }
  document.querySelectorAll('textarea[data-max]').forEach(bindCounter);
  // 动态注入的内容（信件对话区等）调用此入口重新绑定
  window.__reinit = function (root) {
    (root || document).querySelectorAll('textarea[data-max]').forEach(bindCounter);
  };

  /* ---------- 相对时间（data-time，30 秒刷新一次） ---------- */
  function relTime(iso) {
    var t = new Date(String(iso).replace(' ', 'T'));
    if (isNaN(t)) return iso;
    var diff = Date.now() - t.getTime();
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 3600 * 1000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 86400 * 1000) return Math.floor(diff / 3600000) + ' 小时前';
    if (diff < 7 * 86400 * 1000) return Math.floor(diff / 86400000) + ' 天前';
    var p = function (n) { return String(n).padStart(2, '0'); };
    return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate());
  }
  function refreshTimes() {
    document.querySelectorAll('time[data-time], .pi-time[data-time]').forEach(function (el) {
      el.textContent = relTime(el.getAttribute('data-time'));
    });
  }
  refreshTimes();
  setInterval(refreshTimes, 30000);

  /* ---------- 统一入场动画：页头 0ms，内容依次 80ms ---------- */
  if (!reduced) {
    document.querySelectorAll('.reveal').forEach(function (el, i) {
      el.style.animationDelay = (i * 80) + 'ms';
    });
  }

  /* ---------- 顶部用户菜单 / 卡片菜单：点击外部自动收起 ---------- */
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.user-menu[open], details.menu-pop[open]').forEach(function (d) {
      if (!d.contains(e.target)) d.removeAttribute('open');
    });
  });

  /* ---------- 首页：发帖按钮弹出选区面板 ---------- */
  var composeBtn = document.getElementById('composeBtn');
  var zonePop = document.getElementById('zonePop');
  if (composeBtn && zonePop) {
    composeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var willOpen = zonePop.hidden;
      zonePop.hidden = !willOpen;
      composeBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    document.addEventListener('click', function (e) {
      if (!zonePop.hidden && !e.target.closest('#composeBtn') && !e.target.closest('#zonePop')) {
        zonePop.hidden = true;
        composeBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ---------- 搜索页：最近搜索（localStorage 最近 5 个词） ---------- */
  var rsBox = document.getElementById('recentSearch');
  var rsList = document.getElementById('rsList');
  var RS_KEY = 'campusRecentSearches';
  function rsGet() {
    try { return JSON.parse(localStorage.getItem(RS_KEY)) || []; } catch (e) { return []; }
  }
  function rsRender() {
    if (!rsBox || !rsList) return;
    var words = rsGet();
    rsBox.hidden = words.length === 0;
    rsList.innerHTML = '';
    words.forEach(function (w) {
      var a = document.createElement('a');
      a.className = 'chip';
      a.href = '/student/search?q=' + encodeURIComponent(w);
      a.textContent = w;
      rsList.appendChild(a);
    });
  }
  var qInput = document.querySelector('.search-inline input[name="q"]');
  var qCur = qInput ? qInput.value.trim() : '';
  if (qCur) {
    var words = rsGet().filter(function (w) { return w !== qCur; });
    words.unshift(qCur);
    try { localStorage.setItem(RS_KEY, JSON.stringify(words.slice(0, 5))); } catch (e) {}
  }
  rsRender();
  var rsClear = document.getElementById('rsClear');
  if (rsClear) {
    rsClear.addEventListener('click', function () {
      try { localStorage.removeItem(RS_KEY); } catch (e) {}
      rsRender();
    });
  }

  /* ---------- 帖子详情：点赞 / 收藏局部刷新（不刷新页面） ---------- */
  function bindToggleBtn(btn, kind) {
    if (!btn || btn.__bound) return;
    btn.__bound = true;
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-' + kind);
      if (!id) return;
      btn.disabled = true;
      fetch('/api/student/posts/' + id + '/' + kind, { method: 'POST' })
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then(function (d) {
          if (!d || !d.ok) throw new Error('bad');
          var num = btn.querySelector('.num');
          if (num) num.textContent = d.count;
          btn.classList.toggle('active', d.active);
          btn.setAttribute('aria-pressed', d.active ? 'true' : 'false');
          var svg = btn.querySelector('.act-ic svg');
          if (svg) svg.classList.toggle('is-fill', d.active);
          // 图标 300ms 缩放弹动
          var ic = btn.querySelector('.act-ic');
          if (ic && !reduced) {
            ic.classList.remove('pop');
            void ic.offsetWidth;
            ic.classList.add('pop');
          }
        })
        .catch(function () { showToast('操作失败，请重试'); })
        .then(function () { btn.disabled = false; });
    });
  }
  document.querySelectorAll('[data-like]').forEach(function (b) { bindToggleBtn(b, 'like'); });
  document.querySelectorAll('[data-favorite]').forEach(function (b) { bindToggleBtn(b, 'favorite'); });

  /* ---------- 举报模态框 ---------- */
  var reportModal = document.getElementById('reportModal');
  var reportForm = document.getElementById('reportForm');
  if (reportModal && reportForm) {
    document.addEventListener('click', function (e) {
      var trg = e.target.closest('[data-report]');
      if (!trg) return;
      e.preventDefault();
      reportForm.setAttribute('action', trg.getAttribute('data-report'));
      reportModal.hidden = false;
      var first = reportForm.querySelector('input[type="radio"]');
      if (first) first.focus();
    });
    reportModal.addEventListener('click', function (e) {
      if (e.target === reportModal || e.target.closest('[data-close-modal]')) reportModal.hidden = true;
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !reportModal.hidden) reportModal.hidden = true;
    });
  }

  /* ---------- 图片：客户端压缩 + 尺寸提示 + 缩略图预览 + 删除 ---------- */
  // 对较大图片（JPEG/PNG）在浏览器内压缩到最长边 1600px、JPEG 质量 0.82，减少上传体积。
  function compressImage(file) {
    return new Promise(function (resolve) {
      if (file.size <= 1.5 * 1024 * 1024) return resolve(file);
      if (file.type !== 'image/jpeg' && file.type !== 'image/png') return resolve(file);
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var MAX = 1600;
        var w = img.naturalWidth, h = img.naturalHeight;
        if (w <= MAX && h <= MAX) return resolve(file);
        var scale = Math.min(1, MAX / Math.max(w, h));
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(function (blob) {
          if (!blob || blob.size >= file.size) return resolve(file); // 压缩无收益则保留原图
          resolve(new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }));
        }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }

  function renderPreview(input) {
    var wrap = input.__previewWrap;
    var files = Array.prototype.slice.call(input.files || []);
    wrap.hidden = files.length === 0;
    wrap.innerHTML = '';
    files.forEach(function (f, i) {
      var url = URL.createObjectURL(f);
      var cell = document.createElement('div');
      cell.className = 'preview-cell';
      var img = document.createElement('img');
      img.src = url;
      img.alt = '第 ' + (i + 1) + ' 张预览';
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'preview-del';
      del.setAttribute('aria-label', '删除这张图片');
      del.innerHTML = '<svg class="icn" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
      del.addEventListener('click', function () {
        var dt = new DataTransfer();
        Array.prototype.slice.call(input.files || []).forEach(function (keep, j) {
          if (j !== i) dt.items.add(keep);
        });
        input.files = dt.files;
        renderPreview(input);
      });
      cell.appendChild(img);
      cell.appendChild(del);
      wrap.appendChild(cell);
    });
  }

  document.querySelectorAll('input[type="file"][accept*="image"]').forEach(function (input) {
    var wrap = document.createElement('div');
    wrap.className = 'preview-grid';
    wrap.hidden = true;
    input.insertAdjacentElement('afterend', wrap);
    input.__previewWrap = wrap;
    // 尺寸提示
    var hint = document.createElement('div');
    hint.className = 'hint-upload';
    hint.textContent = '单张最大 5MB，最多 9 张；较大图片会自动压缩后再上传。';
    wrap.insertAdjacentElement('afterend', hint);
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files || []);
      Promise.all(files.map(compressImage)).then(function (out) {
        var dt = new DataTransfer();
        out.forEach(function (f) { dt.items.add(f); });
        input.files = dt.files;
        renderPreview(input);
      });
    });
  });

  /* ---------- Ctrl + Enter 快速发送 ---------- */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      var ta = e.target;
      if (ta instanceof HTMLTextAreaElement && ta.hasAttribute('data-ctrl-enter')) {
        e.preventDefault();
        var form = ta.closest('form');
        if (form) form.requestSubmit ? form.requestSubmit() : form.submit();
      }
    }
  });

  /* ---------- 信件两栏：桌面端点击左栏条目在右栏直接展示对话 ---------- */
  var pane = document.getElementById('letterPane');
  var isDesk = window.matchMedia('(min-width: 768px)');
  if (pane && isDesk.matches) {
    document.querySelectorAll('.letter-item').forEach(function (item) {
      item.addEventListener('click', function (e) {
        e.preventDefault();
        pane.classList.add('is-loading');
        fetch(item.getAttribute('href'))
          .then(function (r) { return r.text(); })
          .then(function (html) {
            var doc = new DOMParser().parseFromString(html, 'text/html');
            var detail = doc.getElementById('letterDetail');
            pane.innerHTML = '';
            if (detail) pane.appendChild(detail);
            window.__reinit(pane);
            var scroll = pane.querySelector('.msg-scroll');
            if (scroll) scroll.scrollTop = scroll.scrollHeight;
            // 历史地址同步，刷新后仍停留该信件
            try { history.replaceState(null, '', item.getAttribute('href')); } catch (err) {}
          })
          .catch(function () { window.location = item.getAttribute('href'); })
          .then(function () { pane.classList.remove('is-loading'); });
      });
    });
  }

  /* ---------- 信件回复：ajax 提交，发送后新消息淡入并滚到底部 ---------- */
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!(form instanceof HTMLFormElement) || !form.hasAttribute('data-ajax-form')) return;
    if (form.dataset.ajaxSkip === '1') { delete form.dataset.ajaxSkip; return; }
    e.preventDefault();
    // 用 FormData 直接提交，自动携带图片文件（multipart）
    fetch(form.getAttribute('action'), {
      method: 'POST',
      body: new FormData(form)
    })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var detail = doc.getElementById('letterDetail');
        if (!detail) throw new Error('no detail');
        var host = document.getElementById('letterPane');
        if (host && host.contains(form)) {
          host.innerHTML = '';
          host.appendChild(detail);
        } else {
          // 独立详情页：整块替换
          var current = document.getElementById('letterDetail');
          if (current) current.replaceWith(detail);
        }
        window.__reinit(document);
        var scroll = document.querySelector('.msg-scroll');
        if (scroll) scroll.scrollTop = scroll.scrollHeight;
        var msgs = document.querySelectorAll('.msg-row');
        var last = msgs[msgs.length - 1];
        if (last && !reduced) last.classList.add('msg-in');
      })
      .catch(function () {
        form.dataset.ajaxSkip = '1';
        form.requestSubmit ? form.requestSubmit() : form.submit();
      });
  }, false);

  /* ---------- 独立信件详情页：进入自动滚到对话底部 ---------- */
  var initScroll = document.querySelector('.msg-scroll');
  if (initScroll && initScroll.querySelector('.msg-row')) {
    initScroll.scrollTop = initScroll.scrollHeight;
  }

  /* ---------- 投票：选项卡片选中态 + 结果进度条 600ms 动画 ---------- */
  document.addEventListener('change', function (e) {
    if (e.target.type === 'radio' && e.target.closest('.choice-card')) {
      var card = e.target.closest('.choice-card');
      card.closest('.choice-grid').querySelectorAll('.choice-card').forEach(function (c) {
        c.classList.toggle('on', c.contains(e.target));
      });
    }
  });
  // 初始选中态（服务端重渲染时）
  document.querySelectorAll('.choice-card input:checked').forEach(function (r) {
    r.closest('.choice-card').classList.add('on');
  });
  // 结果条从 0 动画到目标宽度（600ms，reduced 下直接到位）
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      document.querySelectorAll('.vr-fill[data-w]').forEach(function (el) {
        el.style.width = el.getAttribute('data-w') + '%';
      });
    });
  });

  /* ---------- 投票倒计时：精确到 分/秒，每秒刷新 ---------- */
  function tickCountdown(el) {
    var end = new Date(String(el.getAttribute('data-end')).replace(' ', 'T'));
    var ms = end.getTime() - Date.now();
    if (ms <= 0) { el.textContent = '已结束'; return; }
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60); s -= m * 60;
    el.textContent = d + ' 天 ' + h + ' 时 ' + m + ' 分 ' + s + ' 秒';
  }
  document.querySelectorAll('.cd[data-end]').forEach(function (el) {
    tickCountdown(el);
    setInterval(function () { tickCountdown(el); }, 1000);
  });

  /* ---------- 「加载更多」：fetch 下一页帖子卡片并追加 ---------- */
  function bindLoadMore(btn) {
    if (!btn || btn.__bound) return;
    btn.__bound = true;
    btn.addEventListener('click', function () {
      var page = parseInt(btn.getAttribute('data-page'), 10) || 1;
      var url = new URL(window.location.href);
      url.searchParams.set('page', page + 1);
      url.searchParams.set('partial', '1');
      btn.classList.add('is-loading');
      btn.disabled = true;
      fetch(url.toString())
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then(function (d) {
          var wrap = btn.parentNode;
          var list = document.querySelector('.post-list');
          if (list && d.html) {
            list.insertAdjacentHTML('beforeend', d.html);
            refreshTimes();
          }
          if (d.hasMore) {
            btn.setAttribute('data-page', page + 1);
          } else {
            wrap.remove();
          }
        })
        .catch(function () { showToast('加载失败，请重试'); })
        .then(function () { btn.classList.remove('is-loading'); btn.disabled = false; });
    });
  }
  document.querySelectorAll('.load-more').forEach(bindLoadMore);

  /* ---------- 回到顶部浮动按钮（滚动超过一屏才出现） ---------- */
  var topBtn = document.createElement('button');
  topBtn.type = 'button';
  topBtn.className = 'back-top';
  topBtn.setAttribute('aria-label', '回到顶部');
  topBtn.innerHTML = '<svg class="icn" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>';
  document.body.appendChild(topBtn);
  topBtn.hidden = true;
  function syncTopBtn() { topBtn.hidden = window.scrollY < window.innerHeight; }
  window.addEventListener('scroll', syncTopBtn, { passive: true });
  syncTopBtn();
  topBtn.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  });
})();
