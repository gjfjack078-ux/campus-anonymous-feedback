(() => {
  const { posts, topics, zones, types, cards } = preview;
  const key = 'campus-echo-offline-v1';
  const defaults = { likes: [], favorites: [], follows: [], posts: [], comments: {}, letters: [], vote: '' };
  let state = { ...defaults };
  try { state = { ...defaults, ...JSON.parse(localStorage.getItem(key)) }; } catch {}
  const save = () => { try { localStorage.setItem(key, JSON.stringify(state)); } catch {} };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
  const feed = document.querySelector('.ig-feed');
  const intro = document.querySelector('.echo-home-intro');
  const go = route => { location.hash = route; };
  const allPosts = () => [...state.posts, ...posts];
  const postLink = id => `#/student/posts/${id}`;
  const link = (url, label, classes = 'btn btn-sm') => `<a class="${classes}" href="#${url}">${esc(label)}</a>`;
  const button = (label, action, value = '') => `<button class="btn btn-sm" type="button" data-action="${action}" data-value="${esc(value)}">${esc(label)}</button>`;
  const heading = title => `<h2 class="echo-feed-title">${esc(title)}</h2>`;
  const card = p => {
    if (cards[p.id]) return cards[p.id];
    return `<article class="ig-card"><header class="ig-head"><b>${esc(p.display_name)}</b><span class="chip">${esc(zones[p.zone])}</span></header><a class="ig-body" href="${postLink(p.id)}"><h2 class="ig-title">${esc(p.title)}</h2></a><p class="ig-excerpt">${esc(p.content)}</p><div class="ig-actions"><button class="ig-act" aria-label="点赞" data-like="${p.id}">${preview.icons.heart}<span class="num">0</span></button><button class="ig-act" aria-label="收藏" data-favorite="${p.id}">${preview.icons.bookmark}<span class="num">0</span></button></div></article>`;
  };
  const typesSelect = Object.entries(types).map(([key, label]) => `<option value="${key}">${label}</option>`).join('');
  const zonesNav = () => `<div class="offline-controls">${link('/student/zone/study', zones.study)}${link('/student/zone/life', zones.life)}${link('/student/topics', '话题广场')}</div>`;
  const tagLink = name => `/student/tag/${encodeURIComponent(name)}`;
  function list(items, params) {
    const pageSize = 8;
    const pages = Math.max(1, Math.ceil(items.length / pageSize));
    const page = Math.max(1, Math.min(pages, Math.trunc(Number(params.get('page'))) || 1));
    const pageLink = n => {
      const query = new URLSearchParams(params);
      query.set('page', n);
      return route + '?' + query;
    };
    return (items.slice((page - 1) * pageSize, page * pageSize).map(card).join('') || '<p class="ig-card">暂无帖子。</p>') +
      (pages > 1 ? `<nav class="offline-pages" aria-label="帖子分页">${page > 1 ? link(pageLink(page - 1), '上一页') : ''}<span>第 ${page} / ${pages} 页</span>${page < pages ? link(pageLink(page + 1), '下一页') : ''}</nav>` : '');
  }
  function detail(p) {
    return `<article class="ig-card offline-detail"><header class="ig-head"><b>${esc(p.display_name)}</b><span class="chip">${esc(types[p.post_type])}</span></header><h2 class="ig-title">${esc(p.title)}</h2><p class="ig-excerpt">${esc(p.content)}</p><div class="ig-tags">${link(tagLink(p.tags), '#' + p.tags, 'tag-chip')}</div><div class="ig-actions"><button class="ig-act" data-like="${p.id}">${preview.icons.heart} 点赞 <span class="num"></span></button><button class="ig-act" data-favorite="${p.id}">${preview.icons.bookmark} 收藏 <span class="num"></span></button></div></article><section class="ig-card" id="comments"><h2>评论</h2>${(state.comments[p.id] || []).map(comment => `<p><strong>小林</strong> ${esc(comment)}</p>`).join('') || '<p>还没有评论。</p>'}<form class="offline-form" data-form="comment" data-post="${p.id}"><label>发表评论<textarea name="content" required maxlength="300"></textarea></label><button class="btn" type="submit">发表评论</button></form></section>`;
  }
  let route;
  function render(resetScroll = false) {
    const [pathname, query = ''] = (location.hash.slice(1) || '/student').split('#')[0].split('?');
    route = pathname;
    const params = new URLSearchParams(query);
    const home = route === '/student';
    document.body.classList.toggle('offline-inner', !home);
    intro.hidden = !home;
    intro.style.display = home ? '' : 'none';
    document.querySelectorAll('.ig-nav-item').forEach(item => {
      const target = item.getAttribute('href').slice(1);
      const active = target === route || (target.includes('/zone/') && route.includes('/zone/'));
      item.classList.toggle('active', active);
      if (active) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
    });
    const items = allPosts();
    const zone = route.split('/').pop();
    let content;
    if (home) content = heading('最新动态') + list(items.slice(0, 8), params);
    else if (route.startsWith('/student/zone/') && zones[zone]) content = heading(zones[zone]) + zonesNav() + `<div class="offline-controls">${topics.filter(t => t.zone === zone).map(t => link(tagLink(t.name), '#' + t.name, 'tag-chip')).join('')}</div>` + list(items.filter(p => p.zone === zone), params);
    else if (route === '/student/topics') content = heading('话题广场') + Object.entries(zones).map(([key, label]) => `<section class="ig-card"><h2>${label}</h2><div class="echo-topic-list">${topics.filter(t => t.zone === key).map(t => link(tagLink(t.name), `#${t.name} · ${items.filter(p => p.tags === t.name).length} 帖`, 'echo-topic')).join('')}</div></section>`).join('');
    else if (route.startsWith('/student/tag/')) {
      let topic = ''; try { topic = decodeURIComponent(zone); } catch {}
      const matches = items.filter(p => p.tags === topic);
      content = heading('#' + topic) + `<div class="offline-controls">${link('/student/topics', '全部话题')}${button(state.follows.includes(topic) ? '取消关注' : '关注话题', 'follow', topic)}<span>${matches.length} 条帖子</span></div>` + list(matches, params);
    } else if (route === '/student/search') {
      const q = (params.get('q') || '').trim();
      content = heading('搜索') + `<form class="ig-search" data-form="search" role="search"><input name="q" aria-label="搜索关键词" placeholder="搜索标题、正文或话题" value="${esc(q)}" required><button class="btn" type="submit">搜索</button></form>` + (q ? list(items.filter(p => [p.title, p.content, p.tags].some(s => s.toLowerCase().includes(q.toLowerCase()))), params) : '');
    } else if (route === '/student/featured') content = heading('精选专区') + list([...posts].sort((a, b) => b.like_count - a.like_count).slice(0, 16), params);
    else if (route === '/student/favorites') content = heading('我的收藏') + list(items.filter(p => state.favorites.includes(p.id)), params);
    else if (route === '/student/me') content = heading('我的') + `<div class="offline-controls">${link('/student/favorites', '我的收藏')}${link('/student/letters', '私密信件')}${button('重置本机预览', 'reset')}</div>` + heading('我的帖子') + list(state.posts, params);
    else if (route === '/student/posts/new') {
      const selectedZone = params.get('zone') === 'life' ? 'life' : 'study';
      content = heading('发布帖子') + `<section class="ig-card"><form class="offline-form" data-form="post"><label>交流区<select name="zone">${Object.entries(zones).map(([key,label]) => `<option value="${key}"${selectedZone === key ? ' selected' : ''}>${label}</option>`).join('')}</select></label><label>话题<select name="topic" required></select></label><label>类型<select name="type">${typesSelect}</select></label><label>标题<input name="title" required minlength="4" maxlength="40"></label><label>正文<textarea name="content" required maxlength="800"></textarea></label><button class="btn" type="submit">发布</button></form></section>`;
    } else if (route.startsWith('/student/posts/')) {
      const p = items.find(p => p.id === Number(zone));
      content = p ? `${link(tagLink(p.tags), '返回话题')}${detail(p)}` : heading('帖子不存在');
    } else if (route === '/student/letters') content = heading('私密信件') + link('/student/letters/new', '写私密信件') + (state.letters.length ? state.letters.map(letter => `<article class="ig-card"><h2>${esc(letter.subject)}</h2><p>收件人：${esc(letter.recipient)}</p><p class="ig-excerpt">${esc(letter.body)}</p><p>已保存到本机</p></article>`).join('') : '<p class="ig-card">还没有信件。</p>');
    else if (route === '/student/letters/new') content = heading('写私密信件') + `<section class="ig-card"><form class="offline-form" data-form="letter"><label>收件人<select name="recipient"><option>学工办老师</option><option>生活服务老师</option></select></label><label>主题<input name="subject" required maxlength="60"></label><label>正文<textarea name="body" required maxlength="1000"></textarea></label><button class="btn" type="submit">保存到本机</button></form></section>`;
    else if (route === '/student/votes') content = heading('校园投票') + `<section class="ig-card"><h2>你希望周末增加自习空间吗？</h2><p>从以下选项中选一项。</p><div class="offline-controls">${['支持','反对','中立'].map(value => button(value === state.vote ? value + ' · 已选择' : value, 'vote', value)).join('')}</div></section>`;
    else content = heading('学生首页') + link('/student', '返回首页');
    feed.innerHTML = `<div class="offline-page">${content}</div>`;
    const zoneSelect = feed.querySelector('select[name="zone"]');
    if (zoneSelect) updateTopics(zoneSelect);
    syncActions(items);
    document.querySelector('[data-followed-list]').innerHTML = state.follows.length ? state.follows.map(t => link(tagLink(t), '#' + t, 'followed-topic-link')).join('') : '<p class="ig-side-empty">还没有关注话题。</p>';
    if (resetScroll) {
      window.scrollTo(0, 0);
      if (location.hash.endsWith('#comments')) document.getElementById('comments')?.scrollIntoView();
    }
  }
  function syncActions(items) {
    for (const [attribute, selection, count] of [['like', state.likes, 'like_count'], ['favorite', state.favorites, 'favorite_count']]) {
      feed.querySelectorAll(`[data-${attribute}]`).forEach(btn => {
        const p = items.find(post => post.id === Number(btn.dataset[attribute]));
        const active = !!p && selection.includes(p.id);
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active);
        btn.querySelector('svg')?.classList.toggle('is-fill', active);
        const num = btn.querySelector('.num');
        if (num) num.textContent = (p?.[count] || 0) + Number(active);
      });
    }
  }
  function updateTopics(input) {
    input.form.elements.topic.innerHTML = topics.filter(t => t.zone === input.value).map(t => `<option>${esc(t.name)}</option>`).join('');
  }
  const toggle = (name, value) => { state[name] = state[name].includes(value) ? state[name].filter(v => v !== value) : [...state[name], value]; };
  function syncThemeLabel() {
    const label = document.documentElement.dataset.theme === 'dark' ? '切换到浅色主题' : '切换到深色主题';
    document.querySelectorAll('[data-theme-label]').forEach(el => { el.textContent = label; });
    document.querySelectorAll('[data-theme-toggle]').forEach(el => el.setAttribute('aria-label', label));
  }
  document.addEventListener('click', event => {
    const btn = event.target.closest('button');
    if (!btn) return;
    if (btn.matches('[data-like],[data-favorite]')) {
      if (btn.dataset.like) toggle('likes', Number(btn.dataset.like)); else toggle('favorites', Number(btn.dataset.favorite));
      save();
      if (route === '/student/favorites' && btn.dataset.favorite) render(); else syncActions(allPosts());
    } else if (btn.dataset.action === 'follow') { toggle('follows', btn.dataset.value); save(); render(); }
    else if (btn.dataset.action === 'vote') { state.vote = btn.dataset.value; save(); render(); }
    else if (btn.dataset.action === 'reset' && confirm('清除本机的点赞、收藏、发帖和其他预览操作？')) {
      state = { ...defaults, comments: {} }; save(); go('/student');
    } else if (btn.matches('[data-theme-toggle]')) {
      const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = theme;
      try { localStorage.setItem('theme', theme); } catch {}
      syncThemeLabel();
    } else if (btn.id === 'composeBtn') {
      const pop = document.getElementById('zonePop'); pop.hidden = !pop.hidden; btn.setAttribute('aria-expanded', !pop.hidden);
    }
  });
  document.addEventListener('change', event => { if (event.target.matches('[data-form="post"] select[name="zone"]')) updateTopics(event.target); });
  document.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    const data = Object.fromEntries([...new FormData(form)].map(([k,v]) => [k, v.trim()]));
    const kind = form.id === 'offline-search' ? 'search' : form.dataset.form;
    if (Object.values(data).some(v => !v)) return;
    if (kind === 'search') go('/student/search?' + new URLSearchParams({ q: data.q }));
    if (kind === 'post' && data.title.length >= 4) {
      const id = Math.max(1000, Date.now(), (state.posts[0]?.id || 0) + 1);
      state.posts = [{ id, title: data.title, content: data.content, zone: data.zone, post_type: data.type, tags: data.topic, display_name: '小林' }, ...state.posts];
      save(); go('/student/posts/' + id);
    }
    if (kind === 'comment') {
      const id = form.dataset.post;
      state.comments = { ...state.comments, [id]: [...(state.comments[id] || []), data.content] };
      save(); render();
    }
    if (kind === 'letter') { state.letters = [data, ...state.letters]; save(); go('/student/letters'); }
  });
  window.addEventListener('hashchange', () => render(true));
  syncThemeLabel();
  render();
})();
