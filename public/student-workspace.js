(function () {
  'use strict';
  function node(tag, cls, text) { var e = document.createElement(tag); e.className = cls || ''; if (text) e.textContent = text; return e; }
  async function json(url, options) {
    var response = await fetch(url, options);
    if (!(response.headers.get('content-type') || '').includes('application/json')) throw new Error('登录状态已失效，请保留内容后重新登录。');
    var data = await response.json();
    if (!response.ok) throw new Error(data.error || '保存失败，请重试。');
    return data;
  }
  function bindDraft(form) {
    var status = form.querySelector('[data-draft-status]');
    var save = form.querySelector('[data-save-draft]');
    var file = form.querySelector('[name="images"]');
    var id = form.elements.draft_id, version = form.elements.draft_version, images = form.elements.draft_images;
    var dirty = false, busy = false, publishing = false, timer, revision = 0;
    var draftKey = node('input'); draftKey.type = 'hidden'; draftKey.name = 'draft_key'; draftKey.value = crypto.randomUUID(); form.appendChild(draftKey);
    function pictureList() {
      var list = form.querySelector('[data-saved-draft-images]');
      if (!list) return;
      list.replaceChildren();
      JSON.parse(images.value || '[]').forEach(function (path) {
        var cell = node('div', 'preview-cell');
        var img = node('img'); img.src = path; img.alt = '草稿图片';
        var remove = node('button', 'preview-del', '×'); remove.type = 'button'; remove.setAttribute('aria-label', '从草稿移除这张图片');
        remove.onclick = function () { if (busy) return; images.value = JSON.stringify(JSON.parse(images.value).filter(function (p) { return p !== path; })); pictureList(); changed(); };
        cell.append(img, remove); list.appendChild(cell);
      });
    }
    function changed() {
      if (publishing) return;
      revision++; dirty = true; clearTimeout(timer);
      status.textContent = '有未保存的修改…';
      timer = setTimeout(function () { persist(false); }, 1800);
    }
    async function persist(manual) {
      clearTimeout(timer);
      if (busy || publishing) return;
      if (file && file.__uploadPending) { status.textContent = '图片正在准备，稍后自动保存。'; timer = setTimeout(function () { persist(false); }, 1500); return; }
      if (!form.elements.title.value.trim() && !form.elements.content.value.trim() && !(file && file.files.length) && !JSON.parse(images.value).length) { status.textContent = '先写一点内容或添加图片吧。'; dirty = false; return; }
      if (!dirty && id.value) { if (manual) status.textContent = '草稿已保存。'; return; }
      var snapshot = new FormData(form), mark = revision;
      busy = true; save.disabled = true; if (file) file.disabled = true;
      status.textContent = '正在保存草稿…';
      var controller = new AbortController(), timeout = setTimeout(function () { controller.abort(); }, 20000);
      try {
        var data = await json('/student/drafts', { method: 'POST', body: snapshot, signal: controller.signal });
        id.value = data.id; version.value = data.version; images.value = JSON.stringify(data.images);
        if (file) { file.value = ''; file.disabled = false; file.dispatchEvent(new Event('change', { bubbles: true })); }
        pictureList();
        dirty = revision !== mark;
        status.textContent = '已保存 · ' + data.updated_at + (dirty ? '，正在等待保存新修改' : '');
        window.dispatchEvent(new Event('drafts-updated'));
        if (dirty) timer = setTimeout(function () { persist(false); }, 1800);
      } catch (error) { status.textContent = error.name === 'AbortError' ? '保存超时，内容仍在此处，请点击保存草稿重试。' : error.message; }
      finally { clearTimeout(timeout); busy = false; save.disabled = false; if (file) file.disabled = false; }
    }
    form.addEventListener('input', changed);
    form.addEventListener('change', function (event) { if (!(busy && event.target === file)) changed(); });
    save.onclick = function () { persist(true); };
    form.addEventListener('submit', function (event) {
      if (form.id !== 'composeForm') { event.preventDefault(); event.stopImmediatePropagation(); persist(true); return; }
      if (busy) { event.preventDefault(); event.stopImmediatePropagation(); status.textContent = '草稿正在保存，请保存完成后再发布。'; return; }
      clearTimeout(timer); publishing = true;
      setTimeout(function () { if (event.defaultPrevented) { publishing = false; if (dirty) timer = setTimeout(function () { persist(false); }, 1800); } }, 0);
    }, true);
    window.addEventListener('beforeunload', function (event) { if ((dirty || busy) && !publishing) { event.preventDefault(); event.returnValue = ''; } });
    pictureList();
    return { changed: changed, save: persist, pending: function () { return dirty || busy; }, reset: function () { if (dirty || busy) return; form.reset(); id.value = ''; version.value = ''; images.value = '[]'; draftKey.value = crypto.randomUUID(); pictureList(); status.textContent = '写下内容后会自动保存。'; } };
  }
  var composer = document.getElementById('composeForm');
  if (composer) bindDraft(composer);
  var rail = document.querySelector('.ig-main > .ig-right');
  if (!rail) return;
  var drafts = node('section', 'ig-side-card draft-panel');
  drafts.dataset.widget = 'drafts';
  drafts.appendChild(node('h2', '', '随手记与草稿箱'));
  var quick = node('button', 'btn btn-primary', '＋ 记一下'); quick.type = 'button';
  var draftList = node('div', 'draft-list');
  var draftCount = node('span', 'widget-count');
  var all = node('button', 'btn btn-ghost btn-sm', '查看全部草稿'); all.type = 'button';
  drafts.append(quick, draftList, all); rail.prepend(drafts);
  var dialog = node('dialog', 'workspace-dialog'); dialog.setAttribute('aria-label', '随手记');
  dialog.innerHTML = '<h2>先记下来，晚点再分享</h2><p>草稿仅自己可见，可换设备继续编辑。</p><form><input type="hidden" name="draft_id"><input type="hidden" name="draft_version"><input type="hidden" name="draft_images" value="[]"><input type="hidden" name="zone" value="life"><input type="hidden" name="post_type" value="discussion"><input type="hidden" name="is_anonymous" value="1"><label>标题（可选）<input name="title" maxlength="40"></label><label>记下刚刚看到的事<textarea name="content" maxlength="800" rows="6"></textarea></label><label>添加照片<input type="file" name="images" accept="image/png,image/jpeg,image/gif,image/webp" multiple></label><div data-saved-draft-images></div><p role="status" data-draft-status>写下内容后会自动保存。</p><button type="button" class="btn btn-primary" data-save-draft>保存草稿</button></form><div class="workspace-dialog-footer"><button type="button" class="btn btn-ghost" data-close>完成</button><a class="btn btn-ghost" data-continue hidden>继续编辑帖子</a></div>';
  document.body.appendChild(dialog);
  var quickForm = dialog.querySelector('form'), quickBinding = bindDraft(quickForm);
  quickForm.addEventListener('submit', function (event) { event.preventDefault(); quickBinding.save(true); });
  quick.onclick = function () { if (quickForm.elements.draft_id.value && !quickBinding.pending()) quickBinding.reset(); dialog.querySelector('[data-continue]').hidden = !quickForm.elements.draft_id.value; dialog.showModal(); };
  dialog.querySelector('[data-close]').onclick = function () { if (quickBinding.pending()) { quickBinding.save(true); quickForm.querySelector('[data-draft-status]').textContent = '请等待保存完成，再点击完成。'; } else dialog.close(); };
  dialog.addEventListener('cancel', function (event) { if (quickBinding.pending()) { event.preventDefault(); quickBinding.save(true); } });
  var gallery = node('dialog', 'workspace-dialog'); gallery.setAttribute('aria-label', '草稿箱');
  var galleryList = node('div', 'draft-list'); var done = node('button', 'btn btn-primary', '完成'); done.type = 'button'; done.onclick = function () { gallery.close(); };
  gallery.append(node('h2', '', '我的草稿'), galleryList, done); document.body.appendChild(gallery); all.onclick = function () { gallery.showModal(); refreshDrafts(); };
  async function refreshDrafts() {
    try {
      var data = await json('/student/drafts', { cache: 'no-store' });
      draftCount.textContent = data.drafts.length + ' 份';
      [draftList, galleryList].forEach(function (list, index) {
        list.replaceChildren();
        (index ? data.drafts : data.drafts.slice(0, 4)).forEach(function (draft) {
          var a = node('a', 'draft-link'); a.href = '/student/posts/new?draft=' + draft.id;
          a.append(node('b', '', draft.title || draft.content.slice(0, 24) || '图片草稿'), node('small', '', draft.updated_at)); list.appendChild(a);
        });
        if (!data.drafts.length) list.appendChild(node('p', 'field-hint', '还没有草稿。看到想记录的事，先记一下吧。'));
      });
      var go = dialog.querySelector('[data-continue]'); go.hidden = !quickForm.elements.draft_id.value; go.href = '/student/posts/new?draft=' + quickForm.elements.draft_id.value;
    } catch (error) { draftList.textContent = '草稿暂时无法加载，点击查看全部草稿重试。'; }
  }
  window.addEventListener('drafts-updated', refreshDrafts);
  refreshDrafts();

  var settings = { order: [], collapsed: {} }, controls = [];
  var status = node('p', 'sidebar-settings-status'); status.setAttribute('role', 'status'); rail.before(status);
  // 状态提示放入右栏，避免成为主网格的额外内容。
  rail.prepend(status);
  var widgets = Array.from(rail.children).filter(function (e) { return e !== status; });
  var seen = {};
  widgets.forEach(function (card) {
    var key = card.dataset.widget || (card.id === 'my-followed-topics' ? 'following' : card.classList.contains('student-related') ? 'links' : card.classList.contains('zone-guide') ? 'guide' : card.querySelector('.home-announcements') ? 'announcements' : card.dataset.fold === 'recommend' ? 'recommend' : card.querySelector('#echo-topics-title') ? 'topics' : 'zone-topics');
    if (seen[key]) return; seen[key] = true; card.dataset.widget = key;
    card.classList.remove('is-folded');
    var title = card.querySelector('h2, .ig-fold-title');
    var bar = node('div', 'widget-toolbar');
    var collapse = node('button', 'widget-toggle', (title ? title.textContent.trim() : '公告')); collapse.type = 'button';
    var body = node('div', 'widget-body'); body.id = 'widget-' + key;
    Array.from(card.childNodes).forEach(function (child) { body.appendChild(child); });
    var oldHead = body.querySelector('.ig-side-head, .echo-section-head'); if (oldHead) oldHead.hidden = true; else if (title) title.hidden = true;
    var badge = key === 'drafts' ? draftCount : body.querySelector('[data-followed-total]');
    if (badge) collapse.appendChild(badge);
    var grip = node('button', 'widget-move', '⠿'); grip.type = 'button'; grip.draggable = true; grip.setAttribute('aria-label', '拖动排序 ' + collapse.textContent);
    var up = node('button', 'widget-move', '↑'), down = node('button', 'widget-move', '↓'); up.type = down.type = 'button'; up.setAttribute('aria-label', '上移卡片'); down.setAttribute('aria-label', '下移卡片');
    function apply() { var closed = !!settings.collapsed[key]; body.hidden = closed; collapse.setAttribute('aria-expanded', String(!closed)); }
    collapse.setAttribute('aria-controls', body.id); collapse.onclick = function () { settings.collapsed[key] = !settings.collapsed[key]; apply(); persistSettings(); };
    up.onclick = function () { var before = card.previousElementSibling; if (before && before.dataset.widget) { rail.insertBefore(card, before); persistSettings(); } };
    down.onclick = function () { var next = card.nextElementSibling; if (next && next.dataset.widget) { rail.insertBefore(next, card); persistSettings(); } };
    grip.ondragstart = function (event) { event.dataTransfer.setData('text/plain', key); event.dataTransfer.effectAllowed = 'move'; };
    card.ondragover = function (event) { event.preventDefault(); };
    card.ondrop = function (event) { event.preventDefault(); var other = widgets.find(function (e) { return e.dataset.widget === event.dataTransfer.getData('text/plain'); }); if (other && other !== card) { rail.insertBefore(other, card); persistSettings(); } };
    bar.append(collapse, grip, up, down); card.append(bar, body); controls.push(apply); apply();
  });
  var saving = false, queued = false;
  async function persistSettings() {
    queued = true;
    if (saving) return;
    saving = true;
    while (queued) {
      queued = false;
      var present = Array.from(rail.querySelectorAll(':scope > [data-widget]')).map(function (e) { return e.dataset.widget; });
      settings.order = present.concat(settings.order.filter(function (k) { return !present.includes(k); }));
      status.textContent = '正在保存侧栏设置…';
      try { await json('/student/sidebar-settings', { method: 'POST', body: new URLSearchParams({ settings: JSON.stringify(settings) }) }); status.textContent = '侧栏设置已保存'; }
      catch (error) { status.textContent = '侧栏设置保存失败。'; var retry = node('button', 'btn btn-ghost btn-sm', '重试'); retry.type = 'button'; retry.onclick = persistSettings; status.appendChild(retry); }
    }
    saving = false;
  }
  // 加载账号设置前禁止修改，防止慢响应覆盖刚完成的调整。
  widgets.forEach(function (c) { c.querySelectorAll('.widget-toolbar button').forEach(function (b) { b.disabled = true; }); });
  json('/student/sidebar-settings').then(function (data) {
    settings = data;
    settings.order.forEach(function (key) { var card = widgets.find(function (c) { return c.dataset.widget === key; }); if (card) rail.appendChild(card); });
    controls.forEach(function (apply) { apply(); });
  }).catch(function () { status.textContent = '暂未读取到侧栏设置，可调整后重新保存。'; }).finally(function () {
    widgets.forEach(function (c) { c.querySelectorAll('.widget-toolbar button').forEach(function (b) { b.disabled = false; }); });
  });
})();
