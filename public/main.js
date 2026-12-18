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
      // 作为单一 live region，异步结果（成功/失败提示）会被读屏播报，且不会频繁打断
      toastWrap.setAttribute('role', 'status');
      toastWrap.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastWrap);
    }
    return toastWrap;
  }
  function showToast(text, icon) {
    var el = document.createElement('div');
    el.className = 'toast toast-success';
    if (icon) {
      el.classList.add('toast-sent');
      el.appendChild(icon);
    }
    el.appendChild(document.createTextNode(text));
    ensureToastWrap().appendChild(el);
    setTimeout(function () {
      el.classList.add('is-leaving');
      setTimeout(function () { el.remove(); }, 450);
    }, 2500);
  }
  // 服务端渲染的成功提示条 → 悬浮 toast，并把原提示条移除
  document.querySelectorAll('.alert-success').forEach(function (el) {
    showToast(el.textContent.trim(), el.hasAttribute('data-toast-send') ? el.querySelector('svg') : null);
    el.remove();
  });

  /* ---------- 自定义确认框（替代原生 confirm，事件委托版） ---------- */
  function activateModal(dialog, opener, firstFocus, close) {
    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
      if (e.key !== 'Tab') return;
      var elements = Array.from(dialog.querySelectorAll('button, input, a[href]')).filter(function (el) {
        if (el.disabled || !el.getClientRects().length) return false;
        if (el.type !== 'radio') return true;
        var group = Array.from(el.form.elements).filter(function (input) { return input.name === el.name; });
        return el === (group.find(function (input) { return input.checked; }) || group[0]);
      });
      var first = elements[0];
      var last = elements[elements.length - 1];
      var target = e.shiftKey ? last : first;
      if (!target) return;
      if (!dialog.contains(document.activeElement) || document.activeElement === (e.shiftKey ? first : last)) {
        e.preventDefault();
        target.focus();
      }
    }
    document.body.classList.add('modal-lock');
    document.addEventListener('keydown', onKey);
    firstFocus.focus();
    return function () {
      document.body.classList.remove('modal-lock');
      document.removeEventListener('keydown', onKey);
      if (opener) opener.focus();
    };
  }

  var pendingForm = null;
  function openModal(message, btnText) {
    var backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    var modal = document.createElement('div');
    modal.className = 'modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'confirmTitle');
    modal.setAttribute('aria-describedby', 'confirmMessage');
    modal.innerHTML =
      '<h3 id="confirmTitle">确认操作</h3><p id="confirmMessage"></p>' +
      '<div class="modal-actions">' +
      '<button type="button" class="btn-ghost" data-act="cancel">取消</button>' +
      '<button type="button" class="btn-danger" data-act="ok"></button>' +
      '</div>';
    modal.querySelector('p').textContent = message;
    modal.querySelector('[data-act="ok"]').textContent = btnText || '确认';
    var lastActive = document.activeElement;
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    function close() {
      backdrop.remove();
      pendingForm = null;
      restoreFocus();
    }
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
    var restoreFocus = activateModal(modal, lastActive, modal.querySelector('[data-act="cancel"]'), close);
  }

  /* ---------- 提交统一处理：确认框拦截 + 防重复 + 旋转小圈 ---------- */
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!(form instanceof HTMLFormElement)) return;

    // 已在确认后放行 / 已由 ajax 接管
    if (form.hasAttribute('data-ajax-form') || form.classList.contains('auth-form')) return;
    if (!uploadReady(form)) {
      e.preventDefault();
      return;
    }
    var confirmed = form.dataset.confirmSkip === '1';
    delete form.dataset.confirmSkip;

    // data-confirm：先弹站内确认框
    var confirmField = form.getAttribute('data-confirm-if');
    var requiresConfirmation = form.hasAttribute('data-confirm') &&
      (!confirmField || form.elements.namedItem(confirmField).checked);
    if (!confirmed && requiresConfirmation) {
      e.preventDefault();
      pendingForm = form;
      openModal(form.getAttribute('data-confirm'), form.getAttribute('data-confirm-btn'));
      return;
    }

    // 防重复提交：按钮禁用 + 旋转小圈（CSS .is-loading）
    if (form.method !== 'post') return;
    var btn = e.submitter || form.querySelector('button[type="submit"]');
    if (form.dataset.inlineAction) {
      e.preventDefault();
      if (!form.hasAttribute('aria-busy')) submitInline(form, btn);
      return;
    }
    if (btn && !btn.disabled) setSubmitting(btn, true);
  }, false);

  async function submitInline(form, button) {
    var action = form.dataset.inlineAction;
    form.parentElement.querySelector('[data-inline-error]')?.remove();
    var previousComments = new Set(Array.from(document.querySelectorAll('[data-comment-id]'), function (el) { return el.dataset.commentId; }));
    var data = new FormData(form);
    var picker = form.querySelector('[data-preview]');
    var submittedFiles = picker && picker.files;
    var commentError = action === 'comment' ? form.parentElement.querySelector('[data-form-error]') : null;
    form.setAttribute('aria-busy', 'true');
    setSubmitting(button, true);
    try {
      var response = await fetch(form.action, {
        method: 'POST',
        body: form.enctype === 'multipart/form-data' ? data : new URLSearchParams(data)
      });
      var page = new DOMParser().parseFromString(await response.text(), 'text/html');
      var error = page.querySelector('[data-form-error]');
      if (error && action === 'comment') {
        var notice = document.importNode(error, true);
        if (commentError) commentError.replaceWith(notice);
        else form.before(notice);
        notice.focus();
        return;
      }
      if (error) throw new Error(error.textContent.trim());
      var path = new URL(response.url).pathname;
      if (path === '/login') throw new Error('请先重新登录。');
      var expected = action === 'report' ? /^\/student\/posts\/\d+$/.test(path) : path === location.pathname;
      if (!response.ok || !response.redirected || !expected) throw new Error('操作结果未能确认，请刷新后查看。');

      if (action === 'report') {
        reportModal.querySelector('[data-close-modal]').click();
        showToast('举报已提交');
      } else if (action === 'read') {
        form.parentElement.querySelector('.muted').textContent = '全部消息已读';
        document.querySelectorAll('.notification-meta .chip-on').forEach(function (chip) { chip.remove(); });
        form.remove();
        showToast('全部消息已读');
      } else {
        var regions = action === 'vote' ? ['#voteState'] : ['#comments', '#helpState'];
        regions.forEach(function (selector) {
          var target = document.querySelector(selector);
          if (!target) return;
          var fresh = page.querySelector(selector);
          if (!fresh) throw new Error('页面内容已变化，请刷新后查看。');
          target.replaceChildren(...fresh.childNodes);
        });
        refreshTimes();
        if (action === 'comment' || action === 'comments') refreshPostStates();
        if (action === 'comment') {
          if (commentError) commentError.remove();
          var content = form.elements.namedItem('content');
          if (content.value === data.get('content')) {
            content.value = '';
            content.dispatchEvent(new Event('input'));
          }
          var input = form.querySelector('[data-preview]');
          if (input && input.files === submittedFiles) {
            input.value = '';
            renderPreview(input);
            input.__uploadStatus.textContent = '';
          }
        }
        if (action === 'comment') {
          var added = Array.from(document.querySelectorAll('#comments [data-comment-id]')).find(function (el) {
            return !previousComments.has(el.dataset.commentId) && el.querySelector('.comment-body p')?.textContent.trim() === String(data.get('content') || '').trim();
          });
          document.dispatchEvent(new CustomEvent('echo:comment-sent',{detail:{element:added,form:form}}));
        }
        showToast(action === 'comment' ? '评论已发表' : action === 'vote' ? '投票状态已更新' : '帖子已更新');
      }
    } catch (error) {
      if (document.body.classList.contains('student-scope') && matchMedia('(max-width:767px)').matches) {
        var notice = document.createElement('div');
        notice.className = 'alert alert-error phone-inline-error';
        notice.setAttribute('data-inline-error','');
        notice.setAttribute('role','alert');
        notice.tabIndex = -1;
        notice.textContent = error.name === 'TypeError' || /fetch|network|load failed/i.test(error.message || '')
          ? '网络连接失败，内容已保留。请确认网络后重试。'
          : error.message || '操作未完成，内容已保留，请重试。';
        form.before(notice);
        notice.focus({preventScroll:true});
        notice.scrollIntoView({block:'nearest',behavior:'instant'});
      } else window.alert(error.message || '网络连接失败，请稍后再试。');
    } finally {
      form.removeAttribute('aria-busy');
      setSubmitting(button, false);
    }
  }

  function setSubmitting(button, submitting) {
    button.classList.toggle('is-loading', submitting);
    button.disabled = submitting;
    if (submitting) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
  }

  window.addEventListener('pageshow', function (event) {
    if (!event.persisted) return;
    document.querySelectorAll('button.is-loading[aria-busy]').forEach(function (button) {
      setSubmitting(button, false);
    });
  });

  var formError = document.querySelector('[data-form-error]');
  if (formError) formError.focus();

  // 返回按钮优先恢复用户真实进入当前页前的页面（包括筛选、搜索和滚动位置），
  // 只有直接打开、跨站进入或历史不可用时，才使用模板提供的父级兜底地址。
  document.querySelectorAll('[data-back-fallback]').forEach(function (backLink) {
    if (!document.referrer) return;
    var referrer;
    try { referrer = new URL(document.referrer); } catch (error) { return; }
    if (referrer.origin !== location.origin || history.length < 2) return;
    var navigation = performance.getEntriesByType('navigation')[0];
    if (navigation && navigation.redirectCount) return;

    var postSource = backLink.dataset.postBack;
    if (postSource) {
      var source;
      try { source = new URL(postSource, location.origin); } catch (error) { return; }
      // 「加载更多」的链接可独立打开相应页，当前标签则优先恢复完整列表。
      if (!referrer.searchParams.has('page')) source.searchParams.delete('page');
      if (referrer.pathname + referrer.search !== source.pathname + source.search) return;
    }

    backLink.addEventListener('click', function (event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.back();
    });
  });

  // 点击单条未读通知时，后台标记该条已读（不阻塞跳转，keepalive 保证请求发出）
  document.querySelectorAll('[data-notify-kind]').forEach(function (link) {
    link.addEventListener('click', function () {
      var body = new URLSearchParams({ kind: link.dataset.notifyKind, event_id: link.dataset.notifyId });
      fetch('/student/notifications/read-one', { method: 'POST', body: body, keepalive: true }).catch(function () {});
    });
  });

  document.querySelectorAll('[data-identity-status]').forEach(function (notice) {
    var toggle = notice.closest('.switch-row').querySelector('input[type="checkbox"]');
    function syncIdentity() {
      var isPost = !!notice.closest('#composeForm');
      notice.textContent = isPost ? (toggle.checked ? '同学们会看到你的网名。' : '当前为实名发布，会显示真实姓名。') : (toggle.checked ? '匿名：收件人看到你的网名。' : '实名：收件人看到你的真实姓名。');
    }
    toggle.addEventListener('change', syncIdentity);
    syncIdentity();
  });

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
    root = root || document;
    root.querySelectorAll('textarea[data-max]').forEach(bindCounter);
    bindImageInputs(root);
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
    function setComposeOpen(open) {
      zonePop.hidden = !open;
      composeBtn.setAttribute('aria-expanded', String(open));
    }
    composeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setComposeOpen(zonePop.hidden);
    });
    document.addEventListener('click', function (e) {
      if (!zonePop.hidden && !e.target.closest('#composeBtn') && !e.target.closest('#zonePop')) {
        setComposeOpen(false);
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !zonePop.hidden) {
        setComposeOpen(false);
        composeBtn.focus();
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

  // 历史返回可能恢复旧页面快照。以数据库状态更新图标，保持滚动和已加载内容。
  function refreshPostStates() {
    var buttons = Array.from(document.querySelectorAll('button[data-like],button[data-favorite]'));
    var snapshots = buttons.map(function (button) {
      return { button: button, revision: button.__toggleRevision || 0 };
    });
    var ids = Array.from(new Set(buttons.map(function (button) {
      return button.getAttribute('data-like') || button.getAttribute('data-favorite');
    })));
    if (!ids.length) return;
    // 分批覆盖已加载的长列表。
    for (var offset = 0; offset < ids.length; offset += 100) {
      fetch('/api/student/post-states?ids=' + encodeURIComponent(ids.slice(offset,offset+100).join(',')), { cache: 'no-store' })
        .then(function (response) { if (!response.ok) throw new Error('state unavailable'); return response.json(); })
        .then(function (data) {
          if (!data.ok || !Array.isArray(data.posts)) return;
          var states = new Map(data.posts.map(function (post) { return [String(post.id),post]; }));
          document.querySelectorAll('[data-comment-count]').forEach(function (counter) {
            var post = states.get(counter.dataset.commentCount);
            if (post) counter.textContent = post.comments;
          });
          snapshots.forEach(function (snapshot) {
            var button = snapshot.button;
            if (!button.isConnected || button.disabled || (button.__toggleRevision || 0) !== snapshot.revision) return;
            var like = button.hasAttribute('data-like');
            var state = states.get(button.getAttribute(like ? 'data-like' : 'data-favorite'));
            if (!state) return;
            var active = !!state[like ? 'liked' : 'favorited'];
            button.classList.toggle('active',active);
            button.setAttribute('aria-pressed',String(active));
            var icon = button.querySelector('.act-ic svg'), count = button.querySelector('.num');
            if (icon) icon.classList.toggle('is-fill',active);
            if (count) count.textContent = state[like ? 'likes' : 'favorites'];
          });
        }).catch(function () { /* 网络恢复前保留现有显示，不误判为取消。 */ });
    }
  }
  window.addEventListener('pageshow', function (event) {
    var navigation = performance.getEntriesByType('navigation')[0];
    if (event.persisted || navigation?.type === 'back_forward') refreshPostStates();
  });
  document.addEventListener('echo:channel', refreshPostStates);

  /* ---------- 帖子详情：点赞 / 收藏局部刷新（不刷新页面） ---------- */
  function bindToggleBtn(btn, kind) {
    if (!btn || btn.__bound) return;
    btn.__bound = true;
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-' + kind);
      if (!id) return;
      btn.__toggleRevision = (btn.__toggleRevision || 0) + 1;
      btn.setAttribute('aria-busy','true');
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
          // 图标动效：点赞=心跳 + 迸出光点，收藏=旋转一圈 + 黄色闪光
          var ic = btn.querySelector('.act-ic');
          document.dispatchEvent(new CustomEvent('echo:toggle',{detail:{button:btn,kind:kind,active:d.active}}));
          if (ic && !reduced && !document.body.classList.contains('phone-ready')) {
            ic.classList.remove('pop', 'hb', 'spin-pop');
            void ic.offsetWidth;
            if (kind === 'like') { ic.classList.add('hb'); spawnSparks(ic); }
            else { ic.classList.add('spin-pop'); }
          }
        })
        .catch(function () { showToast('操作失败，请重试'); })
        .then(function () { btn.disabled = false; btn.removeAttribute('aria-busy'); });
    });
  }
  document.querySelectorAll('[data-like]').forEach(function (b) { bindToggleBtn(b, 'like'); });
  document.querySelectorAll('[data-favorite]').forEach(function (b) { bindToggleBtn(b, 'favorite'); });
  function bindToggles() {
    document.querySelectorAll('[data-like]').forEach(function (b) { bindToggleBtn(b, 'like'); });
    document.querySelectorAll('[data-favorite]').forEach(function (b) { bindToggleBtn(b, 'favorite'); });
  }

  /* ---------- 帖子详情：表情回应切换（局部刷新计数与选中态） ---------- */
  document.querySelectorAll('.reaction-row').forEach(function (row) {
    row.addEventListener('click', function (e) {
      var btn = e.target.closest('.react-btn');
      if (!btn || row.__busy) return;
      var emoji = btn.getAttribute('data-react');
      if (!emoji) return;
      row.__busy = true;
      fetch('/api/student/posts/' + row.getAttribute('data-reactions') + '/react/' + encodeURIComponent(emoji), { method: 'POST' })
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then(function (d) {
          if (!d || !d.ok) throw new Error('bad');
          row.querySelectorAll('.react-btn').forEach(function (b) {
            var em = b.getAttribute('data-react');
            var c = (d.counts && d.counts[em]) || 0;
            var cnt = b.querySelector('.rc-count');
            if (cnt) cnt.textContent = c > 0 ? c : '';
            var on = (d.mine || []).indexOf(em) > -1;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          // 被点的表情做个小弹跳
          var ic = btn.querySelector('.rc-emoji');
          if (ic && !reduced) {
            ic.classList.remove('bump');
            void ic.offsetWidth;
            ic.classList.add('bump');
          }
        })
        .catch(function () { showToast('操作失败，请重试'); })
        .then(function () { row.__busy = false; });
    });
  });

  /* ---------- 举报模态框 ---------- */
  var reportModal = document.getElementById('reportModal');
  var reportForm = document.getElementById('reportForm');
  if (reportModal && reportForm) {
    var reportDialog = reportModal.querySelector('[role="dialog"]');
    var restoreReportFocus;
    function closeReport() {
      reportModal.hidden = true;
      restoreReportFocus();
    }
    document.addEventListener('click', function (e) {
      var trg = e.target.closest('[data-report]');
      if (!trg) return;
      e.preventDefault();
      var menu = trg.closest('details');
      if (menu) menu.open = false;
      reportForm.reset();
      reportForm.setAttribute('action', trg.getAttribute('data-report'));
      reportModal.hidden = false;
      restoreReportFocus = activateModal(reportDialog, menu ? menu.querySelector('summary') : trg,
        reportForm.querySelector('input[type="radio"]'), closeReport);
    });
    reportModal.addEventListener('click', function (e) {
      if (e.target === reportModal || e.target.closest('[data-close-modal]')) closeReport();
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
    (input.__previewUrls || []).forEach(function (url) { URL.revokeObjectURL(url); });
    input.__previewUrls = [];
    wrap.innerHTML = '';
    files.forEach(function (f, i) {
      var url = URL.createObjectURL(f);
      input.__previewUrls.push(url);
      var cell = document.createElement('div');
      cell.className = 'preview-cell';
      var img = document.createElement('img');
      img.src = url;
      if (input.id === 'postImages') {
        img.tabIndex = 0;
        img.setAttribute('data-lightbox', '');
        img.setAttribute('aria-haspopup', 'dialog');
      }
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
        input.__uploadStatus.textContent = uploadMessage(input);
      });
      cell.appendChild(img);
      cell.appendChild(del);
      wrap.appendChild(cell);
    });
  }

  function uploadMessage(input) {
    var files = Array.from(input.files || []);
    if (input.__uploadPending) return '正在准备图片，请稍后提交。';
    if (files.length > 9) return '最多上传 9 张图片，请重新选择。';
    if (files.some(function (file) { return !/^image\/(png|jpe?g|gif|webp)$/i.test(file.type); })) {
      return '仅支持 PNG、JPG、GIF 和 WebP 图片，请重新选择。';
    }
    if (files.some(function (file) { return file.size > 5 * 1024 * 1024; })) {
      return '单张图片不能超过 5 MB，请重新选择或压缩后上传。';
    }
    return '';
  }

  function uploadReady(form) {
    var input = form.querySelector('input[type="file"][data-preview]');
    if (!input) return true;
    var message = uploadMessage(input);
    if (!message) return true;
    input.__uploadStatus.textContent = message;
    input.focus();
    return false;
  }

  function bindImageInputs(root) {
    root.querySelectorAll('input[type="file"][data-preview]').forEach(function (input) {
      if (input.__previewWrap) return;
      var wrap = document.createElement('div');
      wrap.className = 'preview-grid';
      wrap.hidden = true;
      input.insertAdjacentElement('afterend', wrap);
      input.__previewWrap = wrap;

      var hint = document.createElement('div');
      hint.className = 'hint-upload';
      hint.textContent = '支持 PNG、JPG、GIF 和 WebP，最多 9 张，单张最大 5 MB。';
      wrap.insertAdjacentElement('afterend', hint);
      var status = document.createElement('p');
      status.className = 'upload-status';
      status.setAttribute('role', 'status');
      hint.insertAdjacentElement('afterend', status);
      input.__uploadStatus = status;

      input.addEventListener('change', function () {
        var files = Array.from(input.files || []);
        var selection = (input.__uploadSelection || 0) + 1;
        input.__uploadSelection = selection;
        input.__uploadPending = false;
        if (files.length > 9 || files.some(function (file) { return !/^image\/(png|jpe?g|gif|webp)$/i.test(file.type); })) {
          renderPreview(input);
          status.textContent = uploadMessage(input);
          return;
        }

        input.__uploadPending = true;
        status.textContent = files.length ? '正在准备图片…' : '';
        Promise.all(files.map(compressImage)).then(function (out) {
          if (selection !== input.__uploadSelection) return;
          var dt = new DataTransfer();
          out.forEach(function (file) { dt.items.add(file); });
          input.files = dt.files;
        }).catch(function () {
          // 保留浏览器原始选择，仍可上传符合限制的图片。
        }).finally(function () {
          if (selection !== input.__uploadSelection) return;
          input.__uploadPending = false;
          renderPreview(input);
          status.textContent = uploadMessage(input);
        });
      });
    });
  }

  bindImageInputs(document);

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

  function scrollLetter(root) {
    var scroll = root.querySelector('.msg-scroll');
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }

  /* ---------- 信件双栏：加载失败时保留当前对话 ---------- */
  var pane = document.getElementById('letterPane');
  var letterStatus = document.getElementById('letterPaneStatus');
  var letterRequest;
  if (pane) {
    const desktopMail = window.matchMedia('(min-width: 768px)');
    const items = Array.from(document.querySelectorAll('.letter-item'));
    const filters = document.querySelector('.mail-tabs');
    function filterLetters() {
      const value = filters.querySelector('input:checked').value;
      let count = 0;
      for (const item of items) {
        item.hidden = desktopMail.matches && !(value === 'all' || item.dataset.state === value ||
          (value === 'unread' && item.classList.contains('has-unread')));
        if (!item.hidden) count++;
      }
      const empty = document.querySelector('.mail-no-match');
      if (empty) empty.hidden = !!count;
    }
    filters.addEventListener('change', filterLetters);
    items.forEach(function (item) {
      item.addEventListener('click', async function (event) {
        if (!window.matchMedia('(min-width: 768px)').matches ||
            event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (pane.querySelector('button[aria-busy="true"]')) {
          letterStatus.textContent = '回复正在发送，请稍候。';
          return;
        }
        if (letterRequest) letterRequest.abort();
        var request = new AbortController();
        letterRequest = request;
        pane.setAttribute('aria-busy', 'true');
        letterStatus.textContent = '正在打开信件…';

        try {
          var response = await fetch(item.href, { signal: request.signal });
          if (!response.ok) throw new Error('无法打开信件');
          var doc = new DOMParser().parseFromString(await response.text(), 'text/html');
          var detail = doc.getElementById('letterDetail');
          if (!detail) throw new Error('缺少对话内容');
          if (letterRequest !== request) return;

          pane.replaceChildren(detail);
          window.__reinit(pane);
          pane.scrollTop = 0;
          scrollLetter(pane);
          var current = document.querySelector('.letter-item[aria-current]');
          if (current) current.removeAttribute('aria-current');
          for (const selector of ['.ig-nav .ig-badge', '.bottom-nav .mobile-dot']) {
            const [nav, indicator] = selector.split(' ');
            const query = nav + ' a[href="/student/letters"] ' + indicator;
            const badge = document.querySelector(query);
            const fresh = doc.querySelector(query);
            if (badge && fresh) badge.replaceWith(fresh);
            else if (badge) badge.remove();
          }
          item.setAttribute('aria-current', 'true');
          item.classList.remove('has-unread');
          var dot = item.querySelector('.unread-dot');
          if (dot) dot.remove();
          filterLetters();
          history.replaceState(history.state, '', location.pathname + '#letter-' + item.dataset.letter);
          letterStatus.textContent = '';
          if (event.isTrusted && event.detail === 0) {
            var conversationHeader = pane.querySelector('.lt-head');
            if (conversationHeader) conversationHeader.focus({ preventScroll: true });
          }
        } catch (error) {
          if (letterRequest === request) letterStatus.textContent = '暂时无法打开信件，请再点一次重试。';
        } finally {
          if (letterRequest === request) {
            pane.removeAttribute('aria-busy');
            letterRequest = null;
          }
        }
      });
    });
    function openInitialLetter() {
      filterLetters();
      if (!desktopMail.matches || pane.querySelector('#letterDetail') || letterRequest) return;
      const initial = items.find(item => '#letter-' + item.dataset.letter === location.hash) || items[0];
      if (initial) initial.click();
    }
    desktopMail.addEventListener('change', openInitialLetter);
    openInitialLetter();
  }

  /* ---------- 信件回复：保留失败输入，由用户决定是否重试 ---------- */
  document.addEventListener('submit', async function (event) {
    var form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.hasAttribute('data-ajax-form')) return;
    event.preventDefault();
    var button = form.querySelector('button[type="submit"]');
    if (button.disabled || !uploadReady(form)) return;
    var status = form.querySelector('[data-reply-status]');
    status.textContent = '正在发送回复…';
    setSubmitting(button, true);
    try {
      var response = await fetch(form.action, { method: 'POST', body: new FormData(form) });
      if (!response.redirected) {
        var body = await response.text();
        var error = new DOMParser().parseFromString(body, 'text/html').querySelector('#letterDetail .alert-error');
        status.textContent = error ? error.textContent :
          (response.headers.get('content-type')?.includes('text/plain') ? body :
            '回复结果暂时无法确认，请先查看对话记录。');
        return;
      }
      if (!response.ok) throw new Error('无法确认发送结果');
      var doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      var detail = doc.getElementById('letterDetail');
      if (!detail) throw new Error('缺少对话内容');
      var target = form.closest('#letterDetail');
      target.replaceWith(detail);
      window.__reinit(detail);
      detail.querySelector('[data-reply-status]').textContent = '回复已发送。';
      scrollLetter(detail);
      detail.querySelector('textarea').focus({ preventScroll: true });
    } catch (error) {
      status.textContent = '回复结果暂时无法确认，请先查看对话记录再重试。';
    } finally {
      setSubmitting(button, false);
    }
  });

  scrollLetter(document);

  /* ---------- 投票结果进度条 ---------- */
  // 结果条从 0 动画到目标宽度（600ms，reduced 下直接到位）
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      document.querySelectorAll('.vr-fill[data-w]').forEach(function (el) {
        el.style.width = el.getAttribute('data-w') + '%';
      });
    });
  });

  /* ---------- 投票倒计时：精确到 分/秒，每秒刷新；小时变化时数字翻动 ---------- */
  function tickCountdown(el) {
    var end = new Date(String(el.getAttribute('data-end')).replace(' ', 'T'));
    var ms = end.getTime() - Date.now();
    if (ms <= 0) { el.textContent = '已结束'; return; }
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60); s -= m * 60;
    if (document.body.classList.contains('student-scope') && matchMedia('(max-width:767px)').matches) {
      var text = d > 0 ? d + ' 天 ' + h + ' 小时' : h > 0 ? h + ' 小时 ' + m + ' 分钟' : m > 0 ? m + ' 分钟' : '不到 1 分钟';
      if (el.textContent !== text) el.textContent = text;
      return;
    }
    var flip = (el.__lastH !== undefined && el.__lastH !== h && !reduced) ? ' cd-flip' : '';
    el.__lastH = h;
    el.innerHTML = d + ' 天 <span class="cd-h' + flip + '">' + h + '</span> 时 ' + m + ' 分 ' + s + ' 秒';
  }
  document.querySelectorAll('.cd[data-end]').forEach(function (el) {
    tickCountdown(el);
    el.closest('.countdown').hidden = false;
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
          if (!btn.isConnected) return;
          var wrap = btn.parentNode;
          var list = document.querySelector('.post-list, .ig-feed');
          if (list && d.html) {
            list.insertAdjacentHTML('beforeend', d.html);
            refreshTimes();
            bindToggles(); // 新追加的 IG 卡片补绑点赞/收藏（内部有 __bound 去重）
            initScrollReveal(); // 新追加的卡片同样滚动渐显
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
  document.addEventListener('echo:channel', function () {
    refreshTimes();
    bindToggles();
    document.querySelectorAll('.load-more').forEach(bindLoadMore);
  });

  /* ---------- IG 右栏卡片折叠：点标题展开/收起，localStorage 记忆 ---------- */
  (function () {
    var KEY = 'ig-fold';
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { saved = {}; }
    document.querySelectorAll('.ig-fold[data-fold]').forEach(function (card) {
      var key = card.getAttribute('data-fold');
      var btn = card.querySelector('.ig-fold-btn');
      if (!btn || btn.__bound) return;
      var body = document.getElementById(btn.getAttribute('aria-controls'));
      btn.__bound = true;
      function apply(folded, persist) {
        card.classList.toggle('is-folded', folded);
        btn.setAttribute('aria-expanded', folded ? 'false' : 'true');
        if (body) body.inert = folded;
        if (persist) {
          saved[key] = folded ? 1 : 0;
          try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* 隐私模式等场景忽略 */ }
        }
      }
      if (saved[key] === 1) apply(true, false); // 恢复上次的折叠状态
      btn.addEventListener('click', function () { apply(!card.classList.contains('is-folded'), true); });
    });
  })();

  /* ---------- IG 用户卡菜单：点击卡片外任意处自动收起，ESC 也可关闭 ---------- */
  document.addEventListener('click', function (e) {
    document.querySelectorAll('.ig-user-pop[open]').forEach(function (d) {
      if (!d.contains(e.target)) d.removeAttribute('open');
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('.ig-user-pop[open]').forEach(function (d) { d.removeAttribute('open'); });
  });

  /* ---------- 回到顶部浮动按钮（滚动超过一屏才出现） ---------- */
  var topBtn = document.createElement('button');
  topBtn.type = 'button';
  topBtn.className = 'back-top';
  topBtn.setAttribute('aria-label', '回到顶部');
  topBtn.innerHTML = '<svg class="icn" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>';
  document.body.appendChild(topBtn);
  topBtn.hidden = true;
  function syncTopBtn() {
    var show = window.scrollY >= window.innerHeight;
    if (show && topBtn.hidden) {
      topBtn.hidden = false;
      if (!reduced) { // 弹性弹入
        topBtn.classList.remove('is-pop');
        void topBtn.offsetWidth;
        topBtn.classList.add('is-pop');
      }
    } else if (!show) {
      topBtn.hidden = true;
    }
  }
  window.addEventListener('scroll', syncTopBtn, { passive: true });
  syncTopBtn();
  topBtn.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  });

  /* ============================================================
     ===== 动效增强 v6 =====
     ============================================================ */

  /* ---------- 4. 滚动渐显：列表卡片进入视口才淡入上浮（同批 40ms 错落） ---------- */
  var SR_SEL = '.latest-item';
  var srIO = ('IntersectionObserver' in window && !reduced)
    ? new IntersectionObserver(function (entries) {
        entries.forEach(function (en, i) {
          if (!en.isIntersecting) return;
          srIO.unobserve(en.target);
          var el = en.target;
          el.style.transitionDelay = (i * 40) + 'ms';
          el.classList.add('sr-in');
          el.addEventListener('transitionend', function h(e) {
            if (e.target !== el || e.propertyName !== 'opacity') return;
            el.classList.remove('sr', 'sr-in');
            el.style.transitionDelay = '';
            el.removeEventListener('transitionend', h);
          });
        });
      }, { rootMargin: '0px 0px -30px 0px', threshold: 0.05 })
    : null;
  function initScrollReveal(root) {
    (root || document).querySelectorAll(SR_SEL).forEach(function (el) {
      if (el.__srSeen) return;
      el.__srSeen = true;
      if (srIO) { el.classList.add('sr'); srIO.observe(el); }
    });
  }
  initScrollReveal();

  /* ---------- 2. 卡片悬停光斑：跟随鼠标位置的白色柔光 ---------- */
  var SPOT_SEL = '.post-item, .entry-card, .vote-card, .letter-item, .mc-item, .latest-item';
  document.addEventListener('mousemove', function (e) {
    var card = e.target.closest ? e.target.closest(SPOT_SEL) : null;
    document.querySelectorAll('.spot-on').forEach(function (el) {
      if (el !== card) el.classList.remove('spot-on');
    });
    if (!card || reduced) return;
    var r = card.getBoundingClientRect();
    card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    card.classList.add('spot-on');
  }, { passive: true });

  /* ---------- 3. 按钮点击涟漪：从点击位置扩散 0.4s ---------- */
  document.addEventListener('click', function (e) {
    if (reduced) return;
    var b = e.target.closest('button, .btn, .bn-compose');
    if (!b || b.disabled) return;
    var r = b.getBoundingClientRect();
    var d = Math.max(r.width, r.height) * 2.2;
    var s = document.createElement('span');
    s.className = 'ripple-ink';
    s.style.width = s.style.height = d + 'px';
    s.style.left = (e.clientX - r.left - d / 2) + 'px';
    s.style.top = (e.clientY - r.top - d / 2) + 'px';
    b.appendChild(s);
    s.addEventListener('animationend', function () { s.remove(); });
  });

  /* ---------- 17. 点赞光点迸散（从图标位置向外飘散淡出） ---------- */
  function spawnSparks(ic) {
    if (reduced) return;
    var r = ic.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (var i = 0; i < 5; i++) {
      var s = document.createElement('span');
      s.className = 'spark';
      var ang = (Math.PI * 2 * i) / 5 + Math.random() * 0.6;
      var dist = 16 + Math.random() * 16;
      s.style.setProperty('--dx', Math.round(Math.cos(ang) * dist) + 'px');
      s.style.setProperty('--dy', Math.round(Math.sin(ang) * dist) + 'px');
      s.style.left = cx + 'px';
      s.style.top = cy + 'px';
      document.body.appendChild(s);
      s.addEventListener('animationend', function () { this.remove(); });
    }
  }

  /* ---------- 13. chip 筛选：选中底色滑动到新 chip ---------- */
  (function () {
    var row = document.querySelector('.chip-row');
    if (!row || reduced) return;
    var chips = row.querySelectorAll('.chip');
    var active = row.querySelector('.chip-on');
    if (!chips.length || !active) return;
    row.classList.add('has-slider');
    var slider = document.createElement('span');
    slider.className = 'chip-slider';
    row.appendChild(slider);
    function move(el) {
      slider.style.width = el.offsetWidth + 'px';
      slider.style.height = el.offsetHeight + 'px';
      slider.style.transform = 'translate(' + el.offsetLeft + 'px,' + el.offsetTop + 'px)';
    }
    move(active);
    window.addEventListener('resize', function () {
      var a = row.querySelector('.chip-on');
      if (a) move(a);
    });
    chips.forEach(function (c) {
      c.addEventListener('click', function (e) {
        e.preventDefault();
        var old = row.querySelector('.chip-on');
        if (old) old.classList.remove('chip-on');
        c.classList.add('chip-on');
        move(c);
        setTimeout(function () { window.location.href = c.href; }, 300);
      });
    });
  })();

  /* ---------- 13b. 搜索筛选面板：本地选择条件，点「确认」才跳转刷新 ---------- */
  (function () {
    var panel = document.querySelector('.search-filter-panel');
    if (!panel) return;
    var q = panel.getAttribute('data-q') || '';
    var zone = panel.getAttribute('data-zone') || '';
    var sort = panel.getAttribute('data-sort') || '';

    // 点选项：只在本地切换选中态（单选行互斥；带 data-toggle 的行是开关键）
    panel.querySelectorAll('.chip-row[data-key]').forEach(function (row) {
      row.addEventListener('click', function (e) {
        var btn = e.target.closest('button.chip');
        if (!btn || !row.contains(btn)) return;
        e.preventDefault();
        if (row.getAttribute('data-toggle')) {
          var on = btn.classList.toggle('chip-on');
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          return;
        }
        row.querySelectorAll('.chip').forEach(function (c) {
          var isTarget = c === btn;
          c.classList.toggle('chip-on', isTarget);
          c.setAttribute('aria-pressed', isTarget ? 'true' : 'false');
        });
        // 类型切到非「求助」时，隐藏并复位「只看已解决」
        if (row.getAttribute('data-key') === 'type') {
          var solvedRow = panel.querySelector('.help-only-row');
          if (solvedRow) {
            var show = btn.getAttribute('data-value') === 'help';
            solvedRow.hidden = !show;
            if (!show) {
              solvedRow.querySelectorAll('.chip').forEach(function (c) {
                c.classList.remove('chip-on');
                c.setAttribute('aria-pressed', 'false');
              });
            }
          }
        }
      });
    });

    // 清除：立即跳转到不带筛选条件的地址（保留关键词 / 区域 / 排序）
    var resetBtn = panel.querySelector('.filter-reset');
    if (resetBtn) resetBtn.addEventListener('click', function () {
      var params = [];
      if (q) params.push(['q', q]);
      if (zone) params.push(['zone', zone]);
      if (sort && sort !== 'new') params.push(['sort', sort]);
      var qs = params.map(function (kv) { return kv[0] + '=' + encodeURIComponent(kv[1]); }).join('&');
      window.location.href = '/student/search' + (qs ? '?' + qs : '');
    });

    // 确认：收集各行的选中值，拼接当前关键词 / 区域 / 排序，一次性跳转
    var applyBtn = panel.querySelector('.filter-apply');
    if (applyBtn) applyBtn.addEventListener('click', function () {
      var params = [];
      if (q) params.push(['q', q]);
      if (zone) params.push(['zone', zone]);
      if (sort && sort !== 'new') params.push(['sort', sort]);
      panel.querySelectorAll('.chip-row[data-key]').forEach(function (row) {
        if (row.hidden) return;
        var on = row.querySelector('.chip-on');
        var v = on ? (on.getAttribute('data-value') || '') : '';
        if (v) params.push([row.getAttribute('data-key'), v]);
      });
      var qs = params.map(function (kv) { return kv[0] + '=' + encodeURIComponent(kv[1]); }).join('&');
      window.location.href = '/student/search' + (qs ? '?' + qs : '');
    });
  })();

  /* ---------- 13c. 交流区 / 首页搜索框：聚焦即跳转搜索页，关键词统一在搜索页输入 ---------- */
  // 选择器限定：.echo-zone 内的搜索框（交流区页）与首页 .ig-search；搜索页自身的输入框不会触发跳转。
  (function () {
    var boxes = document.querySelectorAll('.echo-zone .search-inline input[name="q"], .ig-search input[name="q"]');
    boxes.forEach(function (box) {
      box.addEventListener('focus', function () {
        window.location.href = '/student/search';
      });
    });
  })();

  /* ---------- 7. 首页问候语逐字浮现 ---------- */
  (function () {
    var t = document.querySelector('.hero-title');
    if (!t || reduced || t.__chDone) return;
    t.__chDone = true;
    var text = t.textContent;
    t.textContent = '';
    Array.prototype.forEach.call(text, function (ch, i) {
      var s = document.createElement('span');
      s.className = 'ht-ch';
      s.style.animationDelay = (i * 50) + 'ms';
      s.textContent = ch;
      t.appendChild(s);
    });
  })();

  /* ---------- 21. ⋯ 菜单：再点一次关闭时整体淡出 ---------- */
  document.addEventListener('click', function (e) {
    var sum = e.target.closest ? e.target.closest('.menu-pop > summary') : null;
    if (!sum) return;
    var pop = sum.parentElement;
    if (!pop.hasAttribute('open')) return;
    e.preventDefault();
    var list = pop.querySelector('.menu-list');
    if (list && !reduced) {
      list.classList.add('is-closing');
      setTimeout(function () {
        list.classList.remove('is-closing');
        pop.removeAttribute('open');
      }, 150);
    } else {
      pop.removeAttribute('open');
    }
  });

  /* ---------- 33. 下拉刷新感（列表页顶部下拉出现旋转小圈，纯视觉） ---------- */
  (function () {
    var pullEl = null, startY = null;
    document.addEventListener('touchstart', function (e) {
      if (window.scrollY > 0) { startY = null; return; }
      startY = e.touches[0].clientY;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (startY === null) return;
      var dy = e.touches[0].clientY - startY;
      if (dy > 12 && window.scrollY <= 0) {
        if (!pullEl) {
          pullEl = document.createElement('div');
          pullEl.className = 'pull-hint';
          pullEl.innerHTML = '<span class="ph-spin"></span>';
          document.body.appendChild(pullEl);
        }
        pullEl.style.opacity = Math.min(1, dy / 80);
        pullEl.style.transform = 'translate(-50%,' + Math.min(26, dy / 3) + 'px)';
      }
    }, { passive: true });
    document.addEventListener('touchend', function () {
      startY = null;
      if (pullEl) {
        var pe = pullEl;
        pullEl = null;
        setTimeout(function () {
          pe.style.opacity = '0';
          setTimeout(function () { pe.remove(); }, 250);
        }, 400);
      }
    });
  })();

  /* ---------- 29. 投票结果：百分比数字从 0 滚动到目标值（与进度条同步 600ms） ---------- */
  (function () {
    var pcts = document.querySelectorAll('.vr-pct');
    if (!pcts.length || reduced) return;
    pcts.forEach(function (el) {
      var target = parseInt(el.textContent, 10) || 0;
      var t0 = null, DUR = 600;
      el.textContent = '0%';
      function step(ts) {
        if (t0 === null) t0 = ts;
        var k = Math.min(1, (ts - t0) / DUR);
        k = 1 - Math.pow(1 - k, 3); // easeOutCubic，与进度条缓动一致
        el.textContent = Math.round(target * k) + '%';
        if (k < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  })();

  /* ---------- 深色模式切换（顶栏用户菜单按钮） ---------- */
  function syncThemeLabels() {
    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    var targetName = isDark ? '赤日澄空' : '深色星空';
    document.querySelectorAll('[data-theme-label]').forEach(function (el) {
      el.textContent = targetName;
    });
    document.querySelectorAll('[data-theme-toggle]').forEach(function (el) {
      el.setAttribute('aria-label', '切换到' + targetName);
    });
  }
  syncThemeLabels();
  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('#themeToggle, [data-theme-toggle]') : null;
    if (!btn) return;
    var root = document.documentElement;
    var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (err) {}
    syncThemeLabels();
  });

  var adminGroups = document.querySelectorAll('.admin-navigation');
  document.addEventListener('click', function (event) {
    adminGroups.forEach(function (group) {
      if (!group.contains(event.target)) group.open = false;
    });
  });
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    var group = event.target.closest('.admin-navigation[open]');
    if (group) {
      group.open = false;
      group.querySelector('summary').focus();
    }
  });

  /* ---------- 交流筛选：桌面展开面板，手机使用模态对话框 ---------- */
  (function () {
    var disclosure = document.querySelector('.zone-filters');
    if (!disclosure) return;

    var trigger = disclosure.querySelector('summary');
    var panel = disclosure.querySelector('.zone-filter-options');
    var helpOnly = panel.querySelector('.help-only-filter input');
    if (helpOnly) {
      panel.querySelector('select[name="type"]').addEventListener('change', function (event) {
        if (event.target.value !== 'help') helpOnly.checked = false;
      });
    }
    var closeButton = panel.querySelector('.filter-close');
    // 当前筛选面板是 chip 链接版（无 .filter-close / select 表单控件），
    // 直接使用原生 details 展开/收起即可；否则 closeButton 为 null 会在下方绑定事件时报错。
    if (!closeButton) return;
    var mobile = window.matchMedia('(max-width: 639px)');
    var dialog = document.createElement('dialog');
    if (typeof dialog.showModal !== 'function') return;

    disclosure.classList.add('zone-filters-enhanced');
    dialog.className = 'filter-dialog';
    dialog.setAttribute('aria-labelledby', 'zoneFilterHeading');
    document.body.appendChild(dialog);

    function syncViewport() {
      if (dialog.open) dialog.close();
      if (mobile.matches) {
        disclosure.open = false;
        trigger.setAttribute('aria-haspopup', 'dialog');
      } else {
        trigger.removeAttribute('aria-haspopup');
      }
    }

    function closeAndRestoreFocus() {
      if (dialog.open) {
        dialog.close();
      } else {
        disclosure.open = false;
        trigger.focus();
      }
    }

    trigger.addEventListener('click', function (event) {
      if (!mobile.matches) return;
      event.preventDefault();
      dialog.appendChild(panel);
      dialog.showModal();
      document.body.classList.add('modal-lock');
      closeButton.focus();
    });

    closeButton.addEventListener('click', closeAndRestoreFocus);
    dialog.addEventListener('close', function () {
      disclosure.appendChild(panel);
      document.body.classList.remove('modal-lock');
      trigger.focus();
    });

    var pointerOnBackdrop = false;
    dialog.addEventListener('pointerdown', function (event) {
      pointerOnBackdrop = event.target === dialog;
    });
    dialog.addEventListener('click', function (event) {
      if (pointerOnBackdrop && event.target === dialog) dialog.close();
      pointerOnBackdrop = false;
    });

    dialog.addEventListener('keydown', function (event) {
      if (event.key !== 'Tab') return;
      var controls = dialog.querySelectorAll('button, select, input[type="checkbox"], a[href]');
      var first = controls[0];
      var last = controls[controls.length - 1];
      if (document.activeElement !== (event.shiftKey ? first : last)) return;
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    });

    disclosure.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || !disclosure.open) return;
      event.preventDefault();
      closeAndRestoreFocus();
    });

    function closeDisclosureOutside(event) {
      if (disclosure.open && !disclosure.contains(event.target)) {
        disclosure.open = false;
      }
    }
    document.addEventListener('click', closeDisclosureOutside);
    document.addEventListener('focusin', function (event) {
      // Clicking a label can briefly focus its ancestor before activating its control.
      if (!event.target.contains(disclosure)) closeDisclosureOutside(event);
    });
    mobile.addEventListener('change', syncViewport);
    syncViewport();
  })();

  /* ---------- 34. 发帖页：预设话题点选（写入/移出输入框，跟随分区切换，最多 5 个） ---------- */
  (function () {
    var tagsInput = document.querySelector('input[name="tags"]');
    var chipWrap = document.getElementById('zoneTopics');
    if (!tagsInput || !chipWrap) return;
    var parsed = function () {
      return tagsInput.value.split(/\s+/).map(function (s) { return s.replace(/^#+/, ''); }).filter(Boolean);
    };
    function syncChips() {
      var checked = document.querySelector('input[name="zone"]:checked');
      var z = checked ? checked.value : 'study';
      var cur = parsed();
      chipWrap.querySelectorAll('.topic-chip').forEach(function (c) {
        c.hidden = c.getAttribute('data-zone') !== z;
        c.classList.toggle('on', cur.indexOf(c.getAttribute('data-tag')) > -1);
        c.setAttribute('aria-pressed', cur.indexOf(c.getAttribute('data-tag')) > -1 ? 'true' : 'false');
      });
    }
    chipWrap.addEventListener('click', function (e) {
      var chip = e.target.closest('.topic-chip');
      if (!chip) return;
      e.preventDefault();
      var name = chip.getAttribute('data-tag');
      var cur = parsed();
      var i = cur.indexOf(name);
      if (i > -1) {
        cur.splice(i, 1);
      } else {
        if (cur.length >= 5) { showToast('最多添加 5 个话题'); return; }
        cur.push(name);
      }
      tagsInput.value = cur.map(function (n) { return '#' + n; }).join(' ');
      syncChips();
    });
    tagsInput.addEventListener('input', syncChips);
    document.querySelectorAll('input[name="zone"]').forEach(function (r) {
      r.addEventListener('change', syncChips);
    });
    syncChips();
  })();

  /* ---------- 35. 发帖页：类型选项随分区联动 + 选「求助」时显示「已解决」开关 ---------- */
  (function () {
    var row = document.getElementById('helpStatusRow');
    if (!row) return;
    function currentZone() {
      var z = document.querySelector('input[name="zone"]:checked');
      return z ? z.value : 'study';
    }
    function sync() {
      var z = currentZone();
      var checked = null;
      // 类型选项按分区显隐：学习区不显示「失物招领 / 二手」
      document.querySelectorAll('input[name="post_type"]').forEach(function (r) {
        var label = r.closest('label');
        var zones = label ? (label.getAttribute('data-zones') || '') : '';
        var show = !zones || zones.split(',').indexOf(z) > -1;
        if (label) label.hidden = !show;
        if (show && r.checked) checked = r;
      });
      // 当前选中的类型在本区不可用时回落到「讨论」
      if (!checked) {
        var d = document.querySelector('input[name="post_type"][value="discussion"]');
        if (d) { d.checked = true; checked = d; }
      }
      row.hidden = !(checked && checked.value === 'help');
    }
    document.querySelectorAll('input[name="post_type"]').forEach(function (r) {
      r.addEventListener('change', sync);
    });
    document.querySelectorAll('input[name="zone"]').forEach(function (r) {
      r.addEventListener('change', sync);
    });
    sync();
  })();

  /* ---------- 36. 浏览历史：帖子详情页记录到 localStorage（最近 20 条，仅本机） ---------- */
  (function () {
    if (!/^\/student\/posts\/\d+$/.test(window.location.pathname)) return;
    var titleEl = document.querySelector('.pd-title');
    if (!titleEl) return;
    var id = window.location.pathname.split('/').pop();
    try {
      var list = JSON.parse(localStorage.getItem('student-viewed') || '[]');
      list = list.filter(function (x) { return x && x.id !== id; });
      list.unshift({ id: id, title: titleEl.textContent.trim() || '无标题', t: Date.now() });
      localStorage.setItem('student-viewed', JSON.stringify(list.slice(0, 20)));
    } catch (e) { /* 存储不可用时静默跳过 */ }
  })();

  /* ---------- 37. 我的页：渲染浏览历史 + 清空（textContent 赋值，天然防 XSS） ---------- */
  (function () {
    var wrap = document.getElementById('viewedList');
    if (!wrap) return;
    var list = [];
    try { list = JSON.parse(localStorage.getItem('student-viewed') || '[]'); } catch (e) { list = []; }
    var emptyEl = document.getElementById('viewedEmpty');
    if (!list.length) return;
    if (emptyEl) emptyEl.hidden = true;
    wrap.innerHTML = '';
    list.forEach(function (x) {
      var a = document.createElement('a');
      a.className = 'mc-item';
      a.href = '/student/posts/' + encodeURIComponent(String(x.id));
      var t = document.createElement('span');
      t.textContent = x.title || '无标题';
      a.appendChild(t);
      wrap.appendChild(a);
    });
    var clearBtn = document.getElementById('viewedClear');
    if (!clearBtn) return;
    clearBtn.hidden = false;
    clearBtn.addEventListener('click', function () {
      try { localStorage.removeItem('student-viewed'); } catch (e) { /* 忽略 */ }
      wrap.innerHTML = '<p class="muted">浏览记录已清空。</p>';
      clearBtn.hidden = true;
    });
  })();

  /* ---------- 38. 发帖：正文过短行内提示（不拦截）+ 按类型切换正文模板占位 ---------- */
  (function () {
    var form = document.querySelector('form[action="/student/posts"]');
    if (!form) return;
    var content = form.querySelector('textarea[name="content"]');
    var hint = document.getElementById('contentHint');
    // 正文 1-9 个字时给行内提示（打字实时出现，补足后消失），不阻止提交
    var syncLen = function () {
      if (!content || !hint) return;
      var len = content.value.trim().length;
      hint.hidden = !(len > 0 && len < 10);
    };
    if (content) content.addEventListener('input', syncLen);
    syncLen();
    var ta = content;
    var templates = {
      help: '描述你遇到的问题：做了什么、结果如何、希望得到什么帮助…',
      share: '分享你的经验或发现：做了什么、有什么收获、推荐给谁…',
      lost: '物品名称、丢失或捡到的时间地点、可用于辨认的特征；请勿公开个人联系方式…',
      secondhand: '物品名称、成色、价格、交易方式…'
    };
    var syncTpl = function () {
      var checked = document.querySelector('input[name="post_type"]:checked');
      if (ta) ta.placeholder = (checked && templates[checked.value]) || '想说什么？不超过 800 字';
    };
    document.querySelectorAll('input[name="post_type"]').forEach(function (r) {
      r.addEventListener('change', syncTpl);
    });
    form.querySelectorAll('input[name="zone"]').forEach(function (r) { r.addEventListener('change', syncTpl); });
    syncTpl();
  })();

  /* ---------- 39. 我的页：区块折叠（状态记忆在本机；顶部统计卡锚点自动展开目标区块） ---------- */
  (function () {
    var sections = document.querySelectorAll('.me-section .me-sec-head');
    if (!sections.length) return;
    var KEY = 'student-me-folded';
    var readFolded = function () {
      try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
    };
    var apply = function (sec, folded) {
      var head = sec.querySelector('.me-sec-head');
      sec.classList.toggle('folded', folded);
      if (head) head.setAttribute('aria-expanded', folded ? 'false' : 'true');
    };
    var folded = readFolded();
    // 初始化：恢复上次的折叠状态；若 URL 带 #锚点，强制展开对应区块
    var hash = decodeURIComponent(window.location.hash || '').slice(1);
    sections.forEach(function (head) {
      var sec = head.closest('.me-section');
      var id = sec.id;
      apply(sec, hash ? id !== hash : !!folded[id]);
      head.addEventListener('click', function () {
        var nowFolded = !sec.classList.contains('folded');
        apply(sec, nowFolded);
        folded = readFolded();
        if (nowFolded) folded[id] = 1; else delete folded[id];
        try { localStorage.setItem(KEY, JSON.stringify(folded)); } catch (e) { /* 存储不可用时仅本次生效 */ }
      });
    });
    // 顶部统计卡点击锚点时，先展开目标区块再平滑滚动
    document.querySelectorAll('.ms-item[href^="#"]').forEach(function (a) {
      a.addEventListener('click', function () {
        var target = document.getElementById((a.getAttribute('href') || '').slice(1));
        if (target && target.classList.contains('folded')) {
          apply(target, false);
          folded = readFolded();
          delete folded[target.id];
          try { localStorage.setItem(KEY, JSON.stringify(folded)); } catch (e) { /* 忽略 */ }
        }
      });
    });
  })();
})();
