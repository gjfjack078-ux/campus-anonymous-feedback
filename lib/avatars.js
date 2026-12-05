const styles = {
  planet: ['薄荷星球','#183e48','#b4edda','<circle cx="32" cy="32" r="13" fill="#76b4aa"/><ellipse cx="32" cy="32" rx="25" ry="7" transform="rotate(-24 32 32)"/><circle cx="48" cy="14" r="2" fill="currentColor"/>'],
  sun: ['暖暖太阳','#fff0d2','#bf6f24','<circle cx="32" cy="32" r="12" fill="#f6c265"/><path d="M32 9v6m0 34v6M9 32h6m34 0h6M16 16l4 4m24 24 4 4M16 48l4-4m24-24 4-4M27 34q5 6 10 0"/>'],
  plane: ['晴空纸飞机','#dceef8','#3a7192','<path d="m12 29 42-15-15 40-9-16-18-9Z" fill="#f6fcff"/><path d="m30 38 24-24M30 38l-2 12 8-6"/>'],
  cat: ['好奇小猫','#f2e4da','#805b4d','<path d="M16 29V14l13 9h6l13-9v15q9 24-16 24T16 29Z" fill="#fcefdc"/><path d="M24 33v3m16-3v3m-12 8q4 4 8 0m-17-5-8-2m34 2 8-2"/><path d="m29 38 3 3 3-3Z" fill="currentColor"/>'],
  moon: ['晚安月亮','#242e50','#f1dfae','<path d="M43 13a21 21 0 1 0 9 34 21 21 0 0 1-9-34Z" fill="#f1dfae"/><path d="m45 21 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/>'],
  leaf: ['春日新芽','#e3f1df','#497c52','<path d="M31 50V30m0 8Q10 40 12 17q21 0 19 21Zm0-6q0-19 22-20 0 21-22 20Z" fill="#b5d49c"/>']
};
const options = [{key:'initial',label:'默认首字'}, ...Object.entries(styles).map(([key,s]) => ({key,label:s[0]}))];
const valid = key => options.some(option => option.key === key);
function svg(key) { if (!Object.hasOwn(styles, key)) return null; const s=styles[key]; return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="'+s[1]+'"/><g stroke="'+s[2]+'" color="'+s[2]+'" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none">'+s[3]+'</g></svg>'; }
module.exports = { options, valid, svg };
