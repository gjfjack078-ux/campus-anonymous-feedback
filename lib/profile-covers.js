const options = [
  { key: 'campus', name: '校园树影', url: '/campus.jpg' },
  { key: 'dawn', name: '晨光山色', url: '/cover-dawn.svg' },
  { key: 'lake', name: '静谧湖光', url: '/cover-lake.svg' }
];
function resolve(key, y) {
  const preset = options.find(option => option.key === key);
  const custom = typeof key === 'string' && /^\/uploads\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(key);
  return { key: preset?.key || (custom ? key : 'campus'), url: preset?.url || (custom ? key : options[0].url),
    y: Number.isFinite(Number(y)) ? Math.max(0, Math.min(100, Number(y))) : 50 };
}
module.exports = { options, resolve };