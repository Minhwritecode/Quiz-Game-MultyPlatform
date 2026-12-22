const fs = require('node:fs');
const path = require('node:path');
const data = require('../../src/core/legal.json');
const titles = { privacy: 'Quyền riêng tư', support: 'Hỗ trợ Papyrus', delete: 'Xóa tài khoản' };
const esc = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
for (const [slug,title] of Object.entries(titles)) {
  const output = `<!doctype html>
<html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Papyrus</title><link rel="stylesheet" href="/legal/paper.css">
<header><a href="/">Papyrus</a><nav>${Object.entries(titles).map(([k,t])=>`<a href="/legal/${k}.html"${k===slug?' aria-current="page"':''}>${t}</a>`).join('')}</nav></header>
<main><h1>${title}</h1>
${data.draft && slug==='privacy'?'<strong>Dự thảo · Chưa áp dụng cho phát hành thương mại</strong>':''}
${data[slug].map(([h,p])=>`<section><h2>${esc(h)}</h2><p>${esc(p)}</p></section>`).join('\n')}
</main>
<footer><b>Đại diện · ${esc(data.publisher)}</b><p>Nhóm phát triển gồm ${esc(data.team)}.</p>
${data.emails.map(email=>`<a href="mailto:${esc(email)}?subject=${encodeURIComponent(slug==='delete'?'Yêu cầu xóa tài khoản Papyrus':title)}">${esc(email)}</a>`).join(' ')}</footer>
</html>
`;
  const file=path.join(__dirname,'../../public/legal',slug+'.html');
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(file,'utf8')!==output) throw Error('Regenerate the legal pages');
  } else fs.writeFileSync(file,output);
}
