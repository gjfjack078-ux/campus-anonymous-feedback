(function () {
  'use strict';
  const rail = document.querySelector('.ig-main > .ig-right');
  if (!rail) return;
  const panel = document.querySelector('#notesPanel').content.firstElementChild.cloneNode(true);
  const followed = rail.querySelector('#my-followed-topics');
  if (followed) followed.after(panel);
  else rail.prepend(panel);

  const browser = document.querySelector('#noteBrowser');
  const reader = document.querySelector('#noteReader');
  const photo = document.querySelector('#notePhoto');
  const editor = document.querySelector('#noteEditor');
  const form = editor.querySelector('form');
  const filter = browser.querySelector('[data-filter]');
  const recent = panel.querySelector('[data-recent]');
  let notes = [], selected, editing, saving = false, generation = 0;

  function button(label, action, cls) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = cls || 'btn btn-ghost';
    el.textContent = label;
    el.onclick = action;
    return el;
  }
  function thumbnail(path) {
    const img = document.createElement('img');
    img.src = path;
    img.alt = '随手记照片';
    return img;
  }
  function read(note) {
    selected = note;
    reader.querySelector('h2').textContent = note.title || '随手记';
    reader.querySelector('[data-meta]').textContent = [note.category, note.updated_at].filter(Boolean).join(' · ');
    reader.querySelector('[data-content]').textContent = note.content;
    reader.querySelectorAll('.note-file').forEach(a => a.remove());
    for (const file of note.files || []) {
      const link = document.createElement('a');
      link.className = 'note-file';
      link.textContent = '下载 · ' + file.name;
      link.href = '/post-files/' + file.id;
      reader.querySelector('[data-images]').before(link);
    }
    reader.querySelector('[data-images]').replaceChildren(...note.images.map((path, index) => {
      const view = button('', () => {
        photo.querySelector('img').src = path;
        photo.showModal();
      });
      view.setAttribute('aria-label', '查看第 ' + (index + 1) + ' 张照片');
      view.append(thumbnail(path));
      return view;
    }));
    if (!reader.open) reader.showModal();
  }
  const presets = ['学习', '生活', '灵感', '待办'];
  const tabs = browser.querySelector('.note-tabs');
  const pinStatus = browser.querySelector('.pin-status');
  for (const name of presets) {
    form.querySelector('.note-presets').append(button(name, () => {
      form.elements.category.value = name;
    }, 'note-chip'));
  }
  async function setPin(note, control) {
    control.disabled = true;
    pinStatus.textContent = '';
    try {
      const response = await fetch('/student/notes/' + note.id + '/pin', {
        method: 'POST', body: new URLSearchParams({ pinned: note.pinned ? '0' : '1' })
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      await refresh();
    } catch {
      pinStatus.textContent = '置顶状态保存失败，请重试。';
    } finally { control.disabled = false; }
  }
  function renderList(list, items) {
    list.replaceChildren();
    for (const note of items) {
      const row = button(note.title || note.content.slice(0, 32) || '照片记录', () => read(note), 'draft-link');
      const meta = document.createElement('small');
      meta.textContent = [note.category, note.updated_at].filter(Boolean).join(' · ');
      row.append(meta);
      if (list === recent) { list.append(row); continue; }
      const card = document.createElement('div');
      card.className = 'note-card' + (note.pinned ? ' is-pinned' : '');
      if (note.title && note.content) {
        const excerpt = document.createElement('span');
        excerpt.className = 'note-excerpt';
        excerpt.hidden = true;
        excerpt.textContent = note.content;
        row.insertBefore(excerpt, meta);
      }
      const pin = button('', () => setPin(note, pin), 'note-pin');
      pin.hidden = true;
      pin.append(document.getElementById('notePin').content.cloneNode(true));
      pin.title = note.pinned ? '取消置顶' : '置顶';
      pin.setAttribute('aria-label', pin.title + '：' + (note.title || note.content.slice(0, 16) || '照片记录'));
      pin.setAttribute('aria-pressed', String(Boolean(note.pinned)));
      card.append(row, pin);
      list.append(card);
    }
    if (!items.length) list.textContent = '这里还没有随手记。';
  }
  function filterList() {
    for (const chip of tabs.children) chip.setAttribute('aria-pressed', String(chip.value === filter.value));
    renderList(browser.querySelector('[data-list]'), notes.filter(note => !filter.value || note.category === filter.value));
  }
  function render() {
    const previous = filter.value;
    const categories = [...new Set([...presets, ...notes.map(note => note.category).filter(Boolean)])];
    filter.replaceChildren(new Option('全部分类', ''), ...categories.map(name => new Option(name, name)));
    if (categories.includes(previous)) filter.value = previous;
    tabs.replaceChildren(...['', ...categories].map(name => {
      const chip = button(name || '全部', () => {
        filter.value = name;
        filterList();
      }, 'note-chip');
      chip.value = name;
      return chip;
    }));
    form.querySelector('datalist').replaceChildren(...categories.map(name => new Option(name, name)));
    renderList(recent, notes.slice(0, 4));
    filterList();
  }
  async function refresh() {
    const seq = ++generation;
    try {
      const response = await fetch('/student/notes', { cache: 'no-store' });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (seq !== generation) return;
      notes = data.notes;
      render();
      if (reader.open) {
        const updated = notes.find(note => note.id === selected.id);
        if (updated) read(updated);
      }
    } catch {
      if (seq === generation) recent.textContent = browser.querySelector('[data-list]').textContent = '随手记加载失败，请重新打开重试。';
    }
  }
  function edit(note) {
    editing = note;
    form.reset();
    form.elements.images.dispatchEvent(new Event('change'));
    editor.querySelector('h2').textContent = note ? '编辑随手记' : '记一笔';
    for (const key of ['title', 'content', 'category']) form.elements[key].value = note ? note[key] : '';
    const existing = form.querySelector('[data-existing]');
    existing.replaceChildren();
    for (const path of note ? note.images : []) {
      const item = button('', () => item.remove());
      item.dataset.path = path;
      item.append(thumbnail(path), '移除');
      existing.append(item);
    }
    form.querySelector('[role=status]').textContent = '';
    editor.showModal();
  }
  for (const dialog of [reader, photo, editor, browser]) {
    dialog.querySelector('[data-close]').onclick = () => { if (dialog !== editor || !saving) dialog.close(); };
  }
  editor.oncancel = event => { if (saving) event.preventDefault(); };
  form.onsubmit = async event => {
    event.preventDefault();
    event.stopPropagation();
    if (saving) return;
    const status = form.querySelector('[role=status]');
    if (form.elements.images.__uploadPending) { status.textContent = '正在准备照片，请稍后保存。'; return; }
    const data = new FormData(form);
    data.set('keep', JSON.stringify(Array.from(form.querySelectorAll('[data-path]'), el => el.dataset.path)));
    if (editing) { data.set('id', editing.id); data.set('version', editing.version); }
    saving = true;
    const fields = Array.from(form.elements);
    fields.forEach(el => el.disabled = true);
    status.textContent = '正在保存…';
    try {
      const response = await fetch('/student/notes', { method: 'POST', body: data });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || '保存失败。');
      editor.close();
      await refresh();
    } catch (error) { status.textContent = error.message || '保存失败，请重试。'; }
    finally { saving = false; fields.forEach(el => el.disabled = false); }
  };
  reader.querySelector('[data-edit]').onclick = () => edit(selected);
  panel.querySelector('[data-write]').onclick = () => edit(null);
  browser.querySelector('.sheet-write').onclick = () => edit(null);
  panel.querySelector('[data-browse]').onclick = () => { browser.showModal(); browser.scrollTop = 0; browser.querySelector('[data-list]').scrollTop = 0; refresh(); };
  filter.onchange = filterList;
  window.addEventListener('notes-updated', refresh);
  refresh();
})();
