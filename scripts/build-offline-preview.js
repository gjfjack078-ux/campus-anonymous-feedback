const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');
const avatars = require('../lib/avatars');
const catalog = require('./topic-demo-content');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const render = (file, data) => ejs.render(read(file), data, { filename: path.join(root, file) });
const zones = { study: '学习交流区', life: '生活交流区' };
const types = { discussion: '讨论', help: '求助', share: '分享', lost: '失物招领', secondhand: '二手' };
const authors = [['橘子汽水', 'planet'], ['晚风', 'leaf'], ['小林', 'plane'], ['阿沈', 'moon'], ['周末不躺平', 'sun']];
const topics = Object.keys(catalog).map((name, index) => ({ name, zone: index < 7 ? 'study' : 'life', count: catalog[name].length }));
const posts = topics.flatMap(({ name, zone }, index) => catalog[name].map(({ title, body }, i) => {
  const [display_name, avatar_key] = authors[(index + i) % authors.length];
  let post_type = i % 3 === 0 ? 'share' : /怎么|怎样|如何|吗$/.test(title) ? 'help' : 'discussion';
  if (name === '二手' && /转让|求购|收一套/.test(title)) post_type = 'secondhand';
  if (name === '失物招领' && /拾到|寻找|遗落/.test(title)) post_type = 'lost';
  return { id: i * topics.length + index + 1, title, content: body, zone, tags: name, display_name,
    avatar_key, post_type, created_at: `2026-12-${i < 6 ? '06' : i < 12 ? '05' : '04'} ${String(19 - i % 6 * 2).padStart(2, '0')}:00`,
    like_count: (index * 7 + i * 3) % 19, favorite_count: (index + i * 3) % 7, comment_count: 0 };
})).sort((a, b) => a.id - b.id);

const user = { type: 'student', nickname: '小林', personalAvatar: 'plane' };
const helpers = { user, title: '学生首页', postSource: '', postDetailHref: (id, source, hash) => `/student/posts/${id}${hash || ''}`,
  postTypeLabel: type => types[type] };
let html = render('views/student-home.ejs', { ...helpers, announcements: [], feedPosts: posts.slice(0, 8),
  homeTopics: topics.slice(0, 8), starterTopics: [], activeVotes: 1 });

const embedAvatars = markup => markup.replace(/\/avatars\/([a-z]+)\.svg/g,
  (_, key) => 'data:image/svg+xml,' + encodeURIComponent(avatars.svg(key)));
const cards = Object.fromEntries(posts.map(p => [p.id, embedAvatars(render('views/partials/ig-card.ejs', { ...helpers, p }))]));
const icons = Object.fromEntries(['message', 'heart', 'star', 'bookmark', 'book', 'leaf'].map(name => [name, global.icon(name, 18)]));
html = embedAvatars(html)
  .replace(/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/g, '')
  .replace(/<link\b[^>]*rel="stylesheet"[^>]*>/g, '')
  .replace(/<section class="phone-orientation-notice"[\s\S]*?<\/section>/, '')
  .replace(/<a[^>]+href="\/(?:logout|change-password|change-nickname)"[^>]*>[\s\S]*?<\/a>/g, '')
  .replace(/<dialog\b[\s\S]*?<\/dialog>/g, '')
  .replace(/<p class="sr-only" role="status" id="topicFollowStatus">[\s\S]*?(?=<\/body>)/, '')
  .replace(/<button[^>]*data-report=[\s\S]*?<\/button>/g, '')
  .replace(/href="(\/student[^"\s]*)"/g, 'href="#$1"')
  .replace(/<form class="ig-search" action="\/student\/search"/, '<form class="ig-search" id="offline-search"')
  .replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">`)
  .replace('</head>', () => `<style>${read('public/style.css')}
.offline-page { display: grid; gap: 12px; }
.offline-page .ig-card { margin: 0; }
.offline-controls, .offline-pages { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.offline-form { display:grid; gap:14px; }
.offline-form label { display:grid; gap:5px; }
.offline-form textarea { min-height:115px; resize:vertical; }
.offline-detail .ig-excerpt { white-space:pre-wrap; }
.offline-detail .ig-title { overflow-wrap:anywhere; }
@media (min-width:1101px) { body.offline-inner.echo-home .ig-main { grid-template-areas:'feed topics'; grid-template-rows:auto; } }
body.offline-preview :is(.ig-card,.ig-side-card,.ig-search,.echo-topics,.echo-hero,.ig-user-card) { backdrop-filter:none; -webkit-backdrop-filter:none; }
html[data-theme] body.offline-preview::before, html[data-theme] body.offline-preview::after,
html[data-theme] body.offline-preview :is(.echo-hero,.echo-hero-plane,.echo-action-main),
html[data-theme] body.offline-preview .echo-hero::before, html[data-theme] body.offline-preview .echo-hero::after { animation:none; }
</style></head>`)
  .replace('page-ig echo-home student-scope', 'page-ig echo-home student-scope offline-preview');

const data = JSON.stringify({ posts, topics, zones, types, cards: Object.fromEntries(Object.entries(cards).map(([key, card]) =>
  [key, card.replace(/href="(\/student[^"\s]*)"/g, 'href="#$1"').replace(/<button[^>]*data-report=[\s\S]*?<\/button>/, '')])), icons }).replace(/</g, '\\u003c');
html = html.replace('</body>', () => `<script>const preview = ${data};\n${read('scripts/offline-preview-client.js')}\n</script></body>`);
fs.writeFileSync(path.join(root, '校园回响-学生端离线预览.html'), html);
