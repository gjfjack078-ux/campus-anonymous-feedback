const icons = {
  "heart": "<path d=\"M20.84 4.61a5.5 5.5 0 0 0-7.84 0L12 5.27l-1-1.07a5.5 5.5 0 0 0-7.84 7.84l1.07 1.07L12 21l7.77-7.89 1.07-1.07a5.5 5.5 0 0 0 0-7.43z\"/>",
  "message": "<path d=\"M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.9-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z\"/>",
  "hash": "<line x1=\"10\" y1=\"3\" x2=\"8\" y2=\"21\"/><line x1=\"16\" y1=\"3\" x2=\"14\" y2=\"21\"/><line x1=\"4\" y1=\"9\" x2=\"21\" y2=\"9\"/><line x1=\"3\" y1=\"15\" x2=\"20\" y2=\"15\"/>",
  "filter": "<path d=\"M4 5h16l-6 7v6l-4 2v-8z\"/>",
  "flame": "<path d=\"M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z\"/>",
  "search": "<circle cx=\"11\" cy=\"11\" r=\"8\"/><line x1=\"21\" y1=\"21\" x2=\"16.65\" y2=\"16.65\"/>",
  "star": "<path d=\"M12 2l3.09 6.26L22 9.27l-5 4.73L18.18 21 12 17.77 5.82 21 7 14 2 9.27l6.91-1.01L12 2z\"/>",
  "bookmark": "<path d=\"M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z\"/>",
  "book": "<path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z\"/>",
  "leaf": "<path d=\"M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 6z\"/><path d=\"M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12\"/>",
  "envelope": "<rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"2\"/><polyline points=\"22,6 12,13 2,6\"/>",
  "pencil": "<path d=\"M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z\"/>",
  "vote": "<polyline points=\"9 11 12 14 22 4\"/><path d=\"M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11\"/>",
  "more": "<circle cx=\"5\" cy=\"12\" r=\"1\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/><circle cx=\"19\" cy=\"12\" r=\"1\"/>",
  "flag": "<path d=\"M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z\"/><line x1=\"4\" y1=\"15\" x2=\"4\" y2=\"22\"/>",
  "trash": "<polyline points=\"3 6 5 6 21 6\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/><line x1=\"10\" y1=\"11\" x2=\"10\" y2=\"17\"/><line x1=\"14\" y1=\"11\" x2=\"14\" y2=\"17\"/>",
  "send": "<line x1=\"22\" y1=\"2\" x2=\"11\" y2=\"13\"/><polygon points=\"22 2 15 22 11 13 2 9 22 2\"/>",
  "chevron-right": "<polyline points=\"9 18 15 12 9 6\"/>",
  "chevron-left": "<polyline points=\"15 18 9 12 15 6\"/>",
  "chevron-down": "<polyline points=\"6 9 12 15 18 9\"/>",
  "arrow-left": "<line x1=\"19\" y1=\"12\" x2=\"5\" y2=\"12\"/><polyline points=\"12 19 5 12 12 5\"/>",
  "arrow-up": "<line x1=\"12\" y1=\"19\" x2=\"12\" y2=\"5\"/><polyline points=\"5 12 12 5 19 12\"/>",
  "x": "<line x1=\"18\" y1=\"6\" x2=\"6\" y2=\"18\"/><line x1=\"6\" y1=\"6\" x2=\"18\" y2=\"18\"/>",
  "home": "<path d=\"M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/><polyline points=\"9 22 9 12 15 12 15 22\"/>",
  "user": "<path d=\"M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2\"/><circle cx=\"12\" cy=\"7\" r=\"4\"/>",
  "plus": "<line x1=\"12\" y1=\"5\" x2=\"12\" y2=\"19\"/><line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\"/>",
  "clock": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><polyline points=\"12 6 12 12 16 14\"/>",
  "check": "<polyline points=\"20 6 9 17 4 12\"/>",
  "check-circle": "<path d=\"M22 11.08V12a10 10 0 1 1-5.93-9.14\"/><polyline points=\"22 4 12 14.01 9 11.01\"/>",
  "thumbs-up": "<path d=\"M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h3\"/>",
  "thumbs-down": "<path d=\"M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3z\"/><path d=\"M17 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-3\"/>",
  "minus": "<line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\"/>",
  "inbox": "<path d=\"M22 12h-6l-2 3h-4l-2-3H2\"/><path d=\"M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\"/>",
  "image": "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><circle cx=\"8.5\" cy=\"8.5\" r=\"1.5\"/><polyline points=\"21 15 16 10 5 21\"/>",
  "logout": "<path d=\"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4\"/><polyline points=\"16 17 21 12 16 7\"/><line x1=\"21\" y1=\"12\" x2=\"9\" y2=\"12\"/>",
  "bell": "<path d=\"M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9\"/><path d=\"M13.73 21a2 2 0 0 1-3.46 0\"/>",
  "alert": "<path d=\"M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z\"/><line x1=\"12\" y1=\"9\" x2=\"12\" y2=\"13\"/><line x1=\"12\" y1=\"17\" x2=\"12.01\" y2=\"17\"/>",
  "lock": "<rect x=\"3\" y=\"11\" width=\"18\" height=\"11\" rx=\"2\"/><path d=\"M7 11V7a5 5 0 0 1 10 0v4\"/>",
  "moon": "<path d=\"M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z\"/>",
  "sun": "<circle cx=\"12\" cy=\"12\" r=\"5\"/><line x1=\"12\" y1=\"1\" x2=\"12\" y2=\"3\"/><line x1=\"12\" y1=\"21\" x2=\"12\" y2=\"23\"/><line x1=\"4.22\" y1=\"4.22\" x2=\"5.64\" y2=\"5.64\"/><line x1=\"18.36\" y1=\"18.36\" x2=\"19.78\" y2=\"19.78\"/><line x1=\"1\" y1=\"12\" x2=\"3\" y2=\"12\"/><line x1=\"21\" y1=\"12\" x2=\"23\" y2=\"12\"/><line x1=\"4.22\" y1=\"19.78\" x2=\"5.64\" y2=\"18.36\"/><line x1=\"18.36\" y1=\"5.64\" x2=\"19.78\" y2=\"4.22\"/>"
};

const app = document.getElementById('app');
const dialog = document.getElementById('dialog');
const notice = document.getElementById('notice');
const theme = matchMedia('(prefers-color-scheme: dark)');
const posts = [
  { zone:'学习', kind:'求助', title:'期末周自习室什么时候比较空？', text:'最近图书馆下午座位比较紧张，想找一个能安静复习的地方。大家有推荐的时间段吗？', time:'30 分钟前', comments:8, likes:12 },
  { zone:'生活', kind:'分享', title:'食堂二楼的冬季新菜单', text:'今天路过二楼看到了几道新菜，顺手记了几个窗口。周末想换口味的同学可以看看。', time:'2 小时前', comments:5, likes:18 },
  { zone:'学习', kind:'讨论', title:'考研资料交流：如何规划第一轮复习', text:'想听听大家在做题和复盘之间怎么分配时间。', time:'昨天', comments:3, likes:7 }
];
const studentNav = [['home','首页','home'],['exchange','交流','message'],['feedback','反馈','envelope'],['votes','投票','vote'],['me','我的','user']];
const adminNav = [['admin','工作台','home'], ['内容治理'], ['reports','举报','flag'],['admin-posts','帖子','message'],['admin-comments','评论','message'],['admin-featured','精选','star'],['admin-topics','话题','hash'],['admin-announcements','公告','bell'],['沟通与反馈'],['admin-letters','私密信件','envelope'],['admin-votes','投票','vote'],['账号管理'],['students','学生账号','user'],['administrators','管理员账号','user']];
const navSection = {
  thread:'exchange', life:'exchange', featured:'exchange', topics:'exchange', compose:'exchange',
  letter:'feedback', 'letter-new':'feedback', ballot:'votes', results:'votes',
  favorites:'me', settings:'me'
};
const adminRoutes = new Set(adminNav.filter(item=>item.length>1).map(item=>item[0]));
const inbox = [
  { name:'学工办 · 周老师', category:'生活权益', timestamp:'今天 10:30', text:'谢谢你反馈，已转给后勤老师核实。' },
  { name:'教务办公室 · 李老师', category:'学习方面', timestamp:'昨天', text:'选课安排请以教务系统通知为准。' }
];
let read = false;
let selectedLetter = 0;
let voted = false;
let liked = false;
let favorite = false;
let postIndex = 0;
let reportState = '待处理';
let reply = '';
let comment = '';
let postQuery = '';
let typeFilter = '';
let sort = '';
let timeout;

const icon = (name, size=19) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || ''}</svg>`;
const badge = (text, cls='') => `<span class="badge ${cls}">${text}</span>`;
const btn = (url, text, name='', cls='primary') => `<a class="button ${cls}" href="#${url}">${name ? icon(name) : ''}${text}</a>`;
const back = (url, text) => `<a class="back" href="#${url}">${icon('arrow-left',17)}${text}</a>`;
const action = (name, text, svg='', cls='quiet') => `<button class="button ${cls}" type="button" data-action="${name}">${svg ? icon(svg) : ''}${text}</button>`;
const alertText = (message) => {
  notice.textContent = message;
  clearTimeout(timeout);
  timeout = setTimeout(()=>{ notice.textContent=''; },2500);
};
const escaped = value => value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const pageTitle = (title, button='', description='') => `<div class="page-title"><div><h1>${title}</h1>${description?`<p class="muted">${description}</p>`:''}</div>${button}</div>`;
const sectionHead = (title, button='') => `<div class="section-head"><h2>${title}</h2>${button}</div>`;
const link = (url,text) => `<a class="text-link" href="#${url}">${text}${icon('chevron-right',15)}</a>`;
const brand = admin => `<a class="brand" href="#${admin?'admin':'home'}"><span class="logo">${icon('send')}</span>校园回响${admin?'<small>管理</small>':''}</a>`;
const choices = (options) => options.map(option=>`<option>${option}</option>`).join('');
const lookup = key => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const save = (key,value) => {
  try { localStorage.setItem(key,value); } catch { /* file previews may restrict storage */ }
};
const searchControl = (full=false) => `<form class="${full?'field':'search'}" data-form="search"><label ${full?'':'class="skip"'} for="${full?'page-search':'global-search'}">搜索帖子</label><div class="${full?'actions':''}">${full?`<input id="page-search" name="q" type="search" placeholder="搜索标题、正文或话题" value="${escaped(postQuery)}"><button class="button primary">搜索</button>`:''}</div>${full?'':`<button aria-label="搜索帖子">${icon('search',17)}</button><input id="global-search" name="q" type="search" placeholder="搜索帖子或话题">`}</form>`;
const nav = (items, active) => `<nav class="nav" aria-label="${items[0][0]==='admin'?'管理导航':'学生主导航'}">${items.map(([key,label,img])=>{
  if(!label) return `<p class="nav-label">${key}</p>`;
  const count = key==='feedback'&&!read || key==='votes';
  return `<a href="#${key}" ${key===active?'aria-current="page"':''}>${icon(img)}<span>${label}</span>${count?badge('1'):''}</a>`;
}).join('')}</nav>`;
function shell(route, content) {
  const admin = adminRoutes.has(route);
  const items = admin?adminNav:studentNav;
  const active = navSection[route] || route;
  return `<div class="app ${admin?'admin':'student'}">
    <aside class="rail">${brand(admin)}${nav(items,active)}<div class="switch-role">${link(admin?'home':'admin',admin?'学生端原型':'管理端原型')}</div></aside>
    <div>
      <header class="bar">${brand(admin)}
        <p class="bar-path">${admin?'超级管理员原型':''}</p>
        ${admin?`<details class="mobile-admin"><summary>菜单 ${icon('chevron-down',17)}</summary>${nav([...items,['home','学生端原型','home']],active)}</details>`:''}
        <div class="bar-right">
          ${admin?'':searchControl()}
          ${admin?'':`<a class="icon-button search-mobile" href="#search" aria-label="搜索">${icon('search')}</a>`}
          <button class="icon-button" type="button" data-action="theme" aria-label="切换深浅色">${icon('moon')}</button>
          <a class="avatar" href="#${admin?'admin':'me'}" aria-label="${admin?'管理员工作台':'我的'}">${admin?'周':'林'}</a>
        </div>
      </header>
      ${admin?'':`<div class="mid-nav">${nav(items,active)}</div>`}
      <main id="content" class="wrap" tabindex="-1">${content}</main>
      ${admin?'':`<div class="bottom">${nav(items,active)}</div>`}
    </div>
  </div>`;
}
function postCard(post) {
  const idx = posts.indexOf(post);
  return `<article class="post">
    <div class="meta">${badge(post.zone)}${post.kind}<span>${post.time}</span></div>
    <h3><a href="#thread" data-post="${idx}">${post.title}</a></h3>
    <p>${post.text}</p>
    <div class="actions"><span>${icon('message',16)}${post.comments} 条评论</span><span>${icon('heart',16)}${post.likes} 个赞</span></div>
  </article>`;
}
function home() {
  return `<section class="hero"><div class="hero-copy"><h1>校园动态</h1><p>查看校园公告，参与同学讨论。</p>${btn('compose','发帖','plus')}</div><img src="campus.jpg" alt=""></section>
    <div class="columns">
      <div class="stack home-main">
        <section class="panel home-ann">${sectionHead('校园公告')}
          <details class="announcement"><summary>${badge('置顶')} 期末考试安排已发布${icon('chevron-down',16)}</summary><p>请登录教务系统查询考试时间与考场，提前准备证件。</p></details>
          <details class="announcement"><summary>周六宿舍区网络维护${icon('chevron-down',16)}</summary><p>本周六凌晨 0:00–6:00 可能短暂中断。</p></details>
        </section>
        <section class="panel home-feed">${sectionHead('最新讨论',link('exchange','进入交流'))}${posts.map(postCard).join('')}</section>
      </div>
      <aside class="stack home-side" aria-label="校园参与入口">
        <section class="panel side home-vote"><h2>${icon('vote')} 正在投票</h2><p><strong>图书馆是否延长开放时间？</strong></p><small>12 月 10 日 23:59 截止</small><div>${btn('votes','查看投票','chevron-right','quiet')}</div></section>
        <section class="panel side private-card home-private"><h2>${icon('lock')} 私密反馈</h2><p>${read?'仅你与收件管理员可查看。':'你有 1 条未读回信。'}</p><div>${btn('feedback','查看信件','chevron-right','quiet')}</div></section>
        <section class="panel side home-topic"><h2>${icon('hash')} 校园话题</h2><div class="topic"><a href="#topics">#期末复习</a><small>8 篇</small></div><div class="topic"><a href="#topics">#图书馆</a><small>5 篇</small></div>${link('topics','话题广场')}</section>
      </aside>
    </div>`;
}
const exchangeTabs = active => `<nav class="tabs" aria-label="交流分区">${[['exchange','学习'],['life','生活'],['featured','精选'],['topics','话题']].map(([key,title])=>`<a ${key===active?'aria-current="page"':''} href="#${key}">${title}</a>`).join('')}</nav>`;
function exchange(route) {
  let visiblePosts = route==='life'?posts.filter(p=>p.zone==='生活'):route==='exchange'?posts.filter(p=>p.zone==='学习'):posts;
  if(typeFilter) visiblePosts=visiblePosts.filter(p=>p.kind===typeFilter);
  if(sort==='最多点赞') visiblePosts = [...visiblePosts].sort((a,b)=>b.likes-a.likes);
  if(sort==='最多评论') visiblePosts = [...visiblePosts].sort((a,b)=>b.comments-a.comments);
  return `${pageTitle('交流',btn('compose','发帖','plus'))}<section class="panel">${exchangeTabs(route)}
    ${route==='topics'?'<div class="post"><h3># 期末复习</h3><p>学习交流区 · 话题示例</p></div><div class="post"><h3># 校园生活</h3><p>生活交流区 · 话题示例</p></div>':`<div class="filter-bar"><label>排序 <select data-sort>${['最新','最多评论','最多点赞'].map(item=>`<option ${item===sort?'selected':''}>${item}</option>`).join('')}</select></label>${action('filter',typeFilter?'筛选 · '+typeFilter:'筛选','filter','secondary')}</div>${visiblePosts.map(postCard).join('')||'<div class="post muted">未找到符合条件的帖子。</div>'}`}
  </section>`;
}
function thread() {
  const post = posts[postIndex];
  return `<div class="reading">${back('exchange','返回交流')}<article class="panel"><div class="meta">${badge(post.zone)} ${post.kind} ${post.time}</div>
    <h1>${post.title}</h1><div class="meta"><span class="avatar">林</span> 林间</div>
    <p class="post-content">${post.text}</p>
    <div class="actions subtle">
      ${action('like',liked?'已点赞':'点赞','heart')}${action('favorite',favorite?'已收藏':'收藏','bookmark')}${action('report','举报','flag')}
    </div><div class="subtle stack"><h2>评论</h2><p>教学楼二层靠窗的位置下午更容易找到。</p>${comment?`<p>${escaped(comment)}</p>`:''}
    <form class="form-stack" data-form="comment"><div class="field"><label for="comment">发表评论</label><textarea id="comment" name="content" maxlength="300" required></textarea></div><div class="actions form-end"><button class="button primary">发表评论</button></div></form></div></article></div>`;
}
function feedback(detail) {
  const selected = inbox[selectedLetter];
  return `${pageTitle('私密反馈',btn('letter-new','写私密信件','pencil'))}
    <div class="panel inbox ${detail?'has-thread':''}">
      <div class="inbox-list"><h2>私密信件</h2>${inbox.map((item,idx)=>`<a class="letter" href="#letter" data-letter="${idx}" ${detail&&selectedLetter===idx?'aria-current="page"':''}><div class="meta">${badge(item.category,'privacy')}<small>${item.timestamp}</small>${!read&&idx===0?badge('未读'):''}</div><h3>${item.name}</h3><p class="muted">${item.text}</p></a>`).join('')}</div>
      ${detail?`<section class="conversation" aria-label="信件对话"><div class="header">${back('feedback','信件列表')}<h2>${selected.name}</h2><div class="meta">${badge(selected.category,'privacy')} 仅收发双方可见</div></div><div class="messages"><div class="bubble mine"><p>老师您好，我想反馈一下最近遇到的问题。</p></div><div class="bubble"><p>${selected.text}</p><small>${selected.timestamp}</small></div>${reply?`<div class="bubble mine"><p>${escaped(reply)}</p><small>刚刚</small></div>`:''}</div><form data-form="reply"><textarea name="content" aria-label="回复信件" placeholder="写下回复" rows="2" maxlength="1000" required></textarea><button class="button primary">发送回复</button></form></section>`:'<section class="conversation"><div class="header"><h2>信件对话</h2><p class="muted">选择一封信件查看对话。</p></div></section>'}
    </div>`;
}
function writeForm(isLetter) {
  const title = isLetter?'写私密信件':'发布帖子';
  return `<div class="form-page">${back(isLetter?'feedback':'exchange',isLetter?'返回反馈':'返回交流')}${pageTitle(title)}
    <form class="panel form-stack" data-form="${isLetter?'letter':'post'}">
      <div class="grid-two">
        <div class="field"><label for="target">${isLetter?'收件管理员':'分区'}</label><select id="target" ${isLetter?'required':'data-zone'}>${isLetter?'<option value="">选择收件管理员</option>'+choices(['学工办 · 周老师','教务办公室 · 李老师']):choices(['学习交流区','生活交流区'])}</select></div>
        <div class="field"><label for="category">${isLetter?'类别':'类型'}</label><select id="category">${choices(isLetter?['生活权益','心理','学习方面','其他']:['讨论','求助','分享'])}</select></div>
      </div>
      ${isLetter?'':'<div class="field"><label for="title">标题</label><input id="title" name="title" required minlength="4" maxlength="40"></div>'}
      ${isLetter?identity(true):''}
      <div class="field"><label for="body">${isLetter?'信件正文':'正文'}</label><textarea name="content" id="body" maxlength="${isLetter?1000:800}" rows="6" required></textarea><small aria-live="polite" data-count>0 / ${isLetter?1000:800}</small></div>
      ${isLetter?'':'<div class="field"><label for="tags">话题</label><input id="tags" placeholder="最多 5 个话题，用空格分隔"></div>'}
      <div class="field"><label for="image">附图</label><input id="image" type="file" multiple accept="image/png,image/jpeg,image/gif,image/webp"><small>最多 9 张，每张不超过 5 MB</small></div>
      ${isLetter?'':identity(false)}
      <div class="actions form-end">${btn(isLetter?'feedback':'exchange','取消','','quiet')}<button class="button primary">${icon('send',17)} ${isLetter?'发送信件':'发布帖子'}</button></div>
    </form></div>`;
}
const identity = isLetter => `<div><label class="check-row"><input type="checkbox" checked data-identity>匿名${isLetter?'写信':'发布'}</label><p class="info">${icon('lock',17)}<span data-identity-text>显示网名「林间」。${isLetter?'仅你和收件管理员可以查看此信件。':'帖子发布到所选交流区。'}</span></p></div>`;
function votes() {
  return `${pageTitle('投票')}<div class="stack">
    <section class="panel">${sectionHead('进行中')}<div class="vote-row"><div><h3>图书馆是否延长开放时间？</h3><small>12 月 10 日 23:59 截止${voted?' · 已投票':''}</small></div>${link('ballot',voted?'查看':'去投票')}</div></section>
    <section class="panel">${sectionHead('未开始')}<div class="vote-row"><div><h3>校园活动时段征集</h3><small>12 月 12 日 09:00 开始</small></div>${badge('未开始','waiting')}</div></section>
    <section class="panel">${sectionHead('已结束')}<div class="vote-row"><div><h3>是否增设自习座位？</h3><small>11 月 30 日 23:59 结束</small></div>${link('results','查看结果')}</div></section>
  </div>`;
}
function voteResult() {
  const result=[['支持',39,73],['反对',6,11],['中立',8,15]];
  return `<div class="stack"><h2>投票结果 · 53 票</h2>${result.map(([title,count,ratio])=>`<div class="field"><div class="section-row"><strong>${title}</strong><span>${count} 票 · ${ratio}%</span></div><progress aria-label="${title}" value="${ratio}" max="100"></progress></div>`).join('')}</div>`;
}
function ballot(ended) {
  return `<div class="reading">${back('votes','返回投票')}${pageTitle(ended?'是否增设自习座位？':'图书馆是否延长开放时间？')}
    <section class="panel stack"><div class="meta">${badge(ended?'已结束':voted?'已投票':'进行中')} ${ended?'11 月 30 日 23:59 结束':'12 月 10 日 23:59 截止'}</div>
    <p>${ended?'关于教学楼自习座位的意见征集。':'拟将图书馆闭馆时间延至 23:00，现征集学生意见。'}</p>
    ${ended?voteResult():voted?'<div class="info">投票已提交，结束后可以查看结果。</div>':`<form class="form-stack" data-form="vote"><h2>你的选择</h2><div class="options">${['支持','反对','中立'].map((choice,index)=>`<label><span>${icon(['thumbs-up','thumbs-down','minus'][index])} ${choice}</span><input type="radio" name="choice" required aria-label="${choice}"></label>`).join('')}</div><p class="muted">每人一票，提交后不可修改。</p><div class="actions form-end"><button class="button primary">提交投票</button></div></form>`}
    </section></div>`;
}
function dashboard() {
  return `${pageTitle('管理工作台')}<div class="stack"><div class="work-grid">
    ${[['reports','处理举报','查看待处理的帖子和评论举报','flag'],['admin-letters','查看私密信件','查看发给自己的信件','envelope'],['admin-votes','管理投票','创建投票、改期与查看汇总','vote']].map(([key,title,detail,img])=>`<a class="panel" href="#${key}">${icon(img,23)}<h2>${title}</h2><p class="muted">${detail}</p></a>`).join('')}
    </div><section class="panel">${sectionHead('运营与账号')}${[['admin-posts','帖子'],['admin-topics','话题'],['admin-announcements','公告'],['students','学生账号']].map(([key,title])=>`<div class="vote-row">${link(key,title)}</div>`).join('')}</section></div>`;
}
function reports() {
  return `${pageTitle('举报处理','','处理交流区的帖子与评论举报。')}
    <div class="panel overflow"><div class="section-head"><h2>举报记录</h2><small>${reportState==='待处理'?1:0} 条待处理</small></div>
    <table><thead><tr><th>内容</th><th>理由</th><th>状态</th><th>操作</th></tr></thead><tbody>
    <tr><td><strong>图书馆座位使用情况</strong><div class="meta">帖子 · 今天 09:32</div></td><td data-label="理由">重复广告</td><td data-label="状态">${badge(reportState,reportState==='待处理'?'waiting':'')}</td><td>${reportState==='待处理'?action('moderate','处理举报','flag','secondary'):'已处理'}</td></tr>
    <tr><td><strong>校园二手交易留言</strong><div class="meta">评论 · 昨天</div></td><td data-label="理由">其他</td><td data-label="状态">${badge('已驳回')}</td><td>内容已保留</td></tr></tbody></table></div>`;
}
function students() {
  return `${pageTitle('学生账号',action('import','导入学生','plus','primary'))}
    <section class="panel overflow">${sectionHead('学生名单')}
      <table><thead><tr><th>姓名</th><th>学号</th><th>账号状态</th><th>操作</th></tr></thead><tbody>${[['演示学生甲','99129901','正常'],['演示学生乙','99129902','待改密']].map(([name,id,status])=>`<tr><td><strong>${name}</strong></td><td data-label="学号">${id}</td><td data-label="状态">${badge(status,status==='待改密'?'waiting':'')}</td><td>${action('account','账号操作','more','secondary')}</td></tr>`).join('')}</tbody></table>
    </section>`;
}
const identityPage = () => `<main id="content" class="sign-in" tabindex="-1">${brand(false)}<h1>欢迎来到校园回响</h1><p class="muted">校园匿名交流与意见反馈平台</p><section class="panel">
  <nav class="tabs"><a href="#login" aria-current="page">学生登录</a><a href="#admin">管理员原型</a></nav>
  <form class="form-stack subtle" data-form="login"><div class="field"><label for="student-number">学号</label><input id="student-number" required></div><div class="field"><label for="student-password">密码</label><input id="student-password" type="password" required></div><button class="button primary">进入演示</button></form></section></main>`;
function myPage() {
  return `${pageTitle('我的')}<div class="stack"><div class="panel side"><div class="meta"><span class="avatar">林</span><strong>林间</strong></div></div><section class="panel">${sectionHead('个人内容')}
    ${[['exchange','我的帖子与评论'],['favorites','我的收藏'],['topics','关注的主题'],['feedback','我的私密信件']].map(([key,title])=>`<div class="vote-row">${link(key,title)}</div>`).join('')}</section><section class="panel">${sectionHead('账号与主题')}<div class="vote-row">${action('theme','切换深浅色','moon')}${link('login','登录原型')}</div></section>
    <div class="preview-switches">${btn('admin','管理端原型','','secondary')}</div></div>`;
}
function adminStub(route) {
  const label=adminNav.find(item=>item[0]===route)?.[1] || '工作台';
  const references = {
    'admin-posts':'真实界面复用表格，支持分区筛选、进入详情、管理回复、精选及删除。',
    'admin-comments':'真实界面保留来源、评论内容与删除。',
    'admin-featured':'真实界面展示精选清单，管理动作从帖子管理进入。',
    'admin-topics':'真实界面按学习、生活管理预设话题。',
    'admin-announcements':'真实界面维护公告内容与置顶。',
    'admin-letters':'真实界面按收件管理员展示授权信件与回复入口。',
    'admin-votes':'真实界面提供创建、查看汇总与改期。',
    administrators:'真实界面提供创建、查看角色及启用与停用。'
  };
  return `${pageTitle(label)}<section class="panel side"><p>${references[route]||''}</p>${link('reports','预览管理表格')}${link('admin','返回工作台')}</section>`;
}
const views = {
  home, exchange:()=>exchange('exchange'), life:()=>exchange('life'), featured:()=>exchange('featured'),
  topics:()=>exchange('topics'), thread, compose:()=>writeForm(false),
  search:()=>`${pageTitle('搜索')}<div class="panel side">${searchControl(true)}</div><div class="panel subtle">${posts.filter(p=>!postQuery||p.title.includes(postQuery)||p.text.includes(postQuery)).map(postCard).join('')||'<p class="post muted">没有找到相符的帖子。</p>'}</div>`,
  feedback:()=>feedback(false), letter:()=>feedback(true), 'letter-new':()=>writeForm(true),
  votes, ballot:()=>ballot(false), results:()=>ballot(true), me:myPage, login:identityPage,
  favorites:()=>`${pageTitle('我的收藏')}<div class="panel">${favorite?postCard(posts[postIndex]):'<p class="post muted">收藏的帖子会显示在这里。</p>'}</div>`,
  admin:dashboard, reports, students
};
const routeName = () => location.hash.slice(1) || 'home';
function render() {
  const route = routeName();
  if(route==='letter' && selectedLetter===0) read=true;
  document.documentElement.dataset.theme = lookup('echo-prototype-theme') || (theme.matches?'dark':'light');
  const view = views[route] || (adminRoutes.has(route)?()=>adminStub(route):home);
  app.innerHTML = route==='login'?identityPage():shell(route,view());
}
function openDialog(content) {
  dialog.innerHTML = content;
  const title = dialog.querySelector('h2');
  title.id = 'dialog-title';
  dialog.setAttribute('aria-labelledby', title.id);
  dialog.showModal();
}
app.addEventListener('click',event=>{
  const item = event.target.closest('a,button');
  if(!item) return;
  if(item.dataset.letter!==undefined) {
    selectedLetter = Number(item.dataset.letter);
    if (selectedLetter===0) read=true;
    if(routeName()==='letter') render();
  }
  if(item.dataset.post!==undefined) postIndex = Number(item.dataset.post);
  switch(item.dataset.action) {
    case 'theme': {
      const value=document.documentElement.dataset.theme==='dark'?'light':'dark';
      save('echo-prototype-theme',value);
      document.documentElement.dataset.theme=value;
      break;
    }
    case 'like': liked=!liked; render(); break;
    case 'favorite': favorite=!favorite; render(); alertText(favorite?'已加入收藏':'已取消收藏'); break;
    case 'report': openDialog('<h2>举报帖子</h2><form method="dialog" class="form-stack"><label class="field">举报理由<select><option>广告信息</option><option>不当内容</option><option>其他</option></select></label><div class="actions"><button class="button secondary" value="cancel">取消</button><button class="button primary" value="report">提交举报</button></div></form>'); break;
    case 'filter': openDialog(`<h2>筛选</h2><form method="dialog" class="form-stack"><label class="field">内容类型<select name="type"><option value="">全部</option>${['讨论','求助','分享'].map(v=>`<option ${v===typeFilter?'selected':''}>${v}</option>`).join('')}</select></label><div class="actions"><button class="button secondary" value="clear">清除</button><button class="button primary" value="filter">应用筛选</button></div></form>`); break;
    case 'moderate': openDialog('<h2>处理举报</h2><form method="dialog" class="form-stack"><p>图书馆座位使用情况</p><label class="check-row"><input type="checkbox">删除被举报内容</label><div class="actions"><button class="button secondary" value="dismiss">驳回</button><button class="button primary" value="moderated">标记为已处理</button></div></form>'); break;
    case 'import': openDialog('<h2>导入学生</h2><form method="dialog" class="form-stack"><p>上传 XLSX 或 CSV，第一列学号，第二列姓名。</p><label class="field">学生名单<input type="file" accept=".csv,.xlsx" required></label><div class="actions"><button class="button secondary" value="cancel" formnovalidate>取消</button><button class="button primary" value="import">预览导入</button></div></form>'); break;
    case 'account': openDialog('<h2>账号操作</h2><form method="dialog" class="form-stack"><button class="button secondary" value="reset">重置密码</button><button class="button secondary danger" value="delete">删除账号</button><button class="button quiet" value="cancel">返回</button></form>'); break;
  }
});
app.addEventListener('submit',event=>{
  const form=event.target;
  if(!form.dataset.form) return;
  event.preventDefault();
  const fields=new FormData(form);
  switch(form.dataset.form) {
    case 'search': postQuery=String(fields.get('q')||'').trim(); if(routeName()==='search') render(); else location.hash='search'; break;
    case 'comment': comment=String(fields.get('content')); render(); break;
    case 'reply': reply=String(fields.get('content')); render(); alertText('演示回复已显示'); break;
    case 'post': alertText('演示表单已完成'); location.hash='exchange'; break;
    case 'letter': alertText('演示表单已完成'); location.hash='feedback'; break;
    case 'vote': voted=true; render(); alertText('演示投票已提交'); break;
    case 'login': location.hash='home'; break;
  }
});
app.addEventListener('change',event=>{
  const target=event.target;
  if(target.matches('[data-sort]')) { sort=target.value; render(); }
  if(target.matches('[data-zone]')) document.getElementById('category').innerHTML=choices(target.selectedIndex===0?['讨论','求助','分享']:['讨论','求助','分享','失物招领','二手']);
  if(target.matches('[data-identity]')) {
    const targetText=document.querySelector('[data-identity-text]');
    targetText.textContent=(target.checked?'显示网名「林间」。':'显示真实姓名。')+(routeName()==='letter-new'?'仅你和收件管理员可以查看此信件。':'帖子发布到所选交流区。');
  }
});
app.addEventListener('input',event=>{
  if(event.target.id==='body') document.querySelector('[data-count]').textContent=event.target.value.length+' / '+event.target.maxLength;
});
dialog.addEventListener('close',()=>{
  const value=dialog.returnValue;
  if(value==='clear'||value==='filter') { typeFilter=value==='clear'?'':dialog.querySelector('[name=type]').value; render(); }
  if(value==='moderated'||value==='dismiss') { reportState=value==='dismiss'?'已驳回':'已处理'; render(); }
  if(['report','import','reset','delete'].includes(value)) alertText('演示操作已完成');
});
dialog.addEventListener('cancel',()=>{ dialog.returnValue='cancel'; });
window.addEventListener('hashchange',()=>{ render(); window.scrollTo(0,0); });
render();
