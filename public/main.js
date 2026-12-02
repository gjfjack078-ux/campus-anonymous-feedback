// 校园匿名交流与意见反馈平台 · 交互增强（原生 JS，零依赖）
// 功能：成功提示转 toast 自动消失 / data-confirm 自定义确认框 /
//       文本域字数统计 / 提交后防重复点击
(function () {
  'use strict';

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

  /* ---------- 自定义确认框（替代原生 confirm） ---------- */
  // 用法：<form method="POST" data-confirm="提示文案" data-confirm-btn="按钮文字">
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
        form.removeAttribute('data-confirm-handled');
        form.dataset.confirmSkip = '1';
        form.requestSubmit ? form.requestSubmit() : form.submit();
      }
    });
  }
  document.querySelectorAll('form[data-confirm]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (form.dataset.confirmSkip === '1') {
        delete form.dataset.confirmSkip;
        return; // 已在确认后放行
      }
      e.preventDefault();
      pendingForm = form;
      openModal(form.getAttribute('data-confirm'), form.getAttribute('data-confirm-btn'));
    });
  });

  /* ---------- 文本域字数统计 ---------- */
  // 用法：<textarea data-max="800">，自动在下方插入计数条
  document.querySelectorAll('textarea[data-max]').forEach(function (ta) {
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
  });

  /* ---------- 提交后防重复点击 ---------- */
  document.querySelectorAll('form').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (e.defaultPrevented) return; // 被确认框拦下的提交，不动按钮
      var btn = form.querySelector('button[type="submit"], .btn-primary');
      if (btn && !btn.disabled) {
        btn.disabled = true;
        btn.textContent = '提交中…';
        // 若校验失败页面未跳转（服务端重渲染），刷新后按钮自然恢复
      }
    });
  });
})();
