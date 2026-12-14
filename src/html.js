// Shared page layout, styles and HTML helpers for the portal

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#000;color:#fff;font-family:Inter,system-ui,sans-serif;font-size:16px;line-height:1.5}
a{color:#60C9E7}
.top{border-bottom:1px solid #1e242b;background:#000;position:sticky;top:0;z-index:5}
.top-in{max-width:980px;margin:0 auto;padding:12px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:#fff}
.brand img{height:44px}
.brand b{font-family:Oswald,sans-serif;font-size:18px;letter-spacing:1px;text-transform:uppercase;line-height:1.05}
.brand b span{color:#60C9E7}
.tabs{display:flex;gap:6px;flex-wrap:wrap}
.tabs a{color:#c9d2da;text-decoration:none;font-family:Oswald,sans-serif;text-transform:uppercase;letter-spacing:.5px;font-size:15px;padding:10px 12px;border-radius:6px}
.tabs a.on{background:#151a20;color:#fff}
main{max-width:980px;margin:0 auto;padding:28px 20px 80px}
h1,h2,h3{font-family:Oswald,sans-serif;text-transform:uppercase;letter-spacing:.5px;margin:0 0 12px;line-height:1.1}
h1{font-size:36px}h2{font-size:26px}h3{font-size:20px}
.muted{color:#a8b3bd}
.card{background:#0d1014;border:1px solid #1e242b;border-radius:12px;padding:20px;margin:0 0 16px}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
label{display:block;font-weight:600;font-size:14px;margin:12px 0 6px}
input,select,textarea{box-sizing:border-box;max-width:100%;min-width:0;width:100%;padding:12px 14px;border-radius:8px;border:1px solid #2a323b;background:#07090b;color:#fff;font:inherit}
textarea{min-height:80px}
.btn{display:inline-block;border:0;cursor:pointer;background:#60C9E7;color:#000;font-family:Oswald,sans-serif;font-weight:700;letter-spacing:1px;text-transform:uppercase;font-size:16px;padding:13px 20px;border-radius:8px;text-decoration:none;min-height:46px}
.btn.ghost{background:transparent;color:#fff;border:1px solid #2a323b}
.btn.small{font-size:13px;padding:8px 12px;min-height:36px}
.btn.danger{background:#3a1416;color:#ffb4b4;border:1px solid #6b2a2e}
input[type=date]{-webkit-appearance:none;appearance:none;display:block;min-height:48px;text-align:left}
.pw{position:relative}.pw input{padding-right:76px}.pw-btn{position:absolute;right:6px;top:50%;transform:translateY(-50%);background:none;border:0;color:#60C9E7;font:inherit;font-weight:700;font-size:14px;padding:10px 12px;cursor:pointer}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:13px;font-weight:600;border:1px solid #2a323b}
.pill.active{background:#0f2a33;color:#60C9E7;border-color:#235563}
.pill.single{background:#2a2410;color:#f0d27a;border-color:#5a4b1c}
.pill.inactive{color:#a8b3bd}
.pill.new{background:#1b1f3a;color:#aab4ff;border-color:#343c78}
.alert{padding:12px 14px;border-radius:8px;margin:0 0 16px;background:#0f2a33;border:1px solid #235563}
.alert.err{background:#2a1214;border-color:#6b2a2e;color:#ffd0d0}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:10px 8px;border-bottom:1px solid #1e242b;vertical-align:top}
th{font-size:13px;color:#a8b3bd;font-weight:600;text-transform:uppercase;letter-spacing:.5px}
.scroll{overflow-x:auto}
.slots{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}
.slot{display:block;width:100%;text-align:left;background:#07090b;border:1px solid #2a323b;border-radius:8px;padding:10px;color:#fff;font:inherit;cursor:pointer;min-height:56px}
.slot b{display:block;font-size:15px}
.slot small{color:#a8b3bd}
.slot.full,.slot.closed,.slot.past{opacity:.45;cursor:not-allowed}
.slot.wl{opacity:.8;cursor:pointer;border-style:dashed}.slot.wl span{color:#a8b3bd;font-size:12.5px}
.slot.view{cursor:default}
.slot.mine{border-color:#60C9E7;background:#0f2a33}
.stat{font-family:Oswald,sans-serif;font-size:34px;color:#60C9E7;line-height:1}
.note{border-left:0;border-top:1px solid #1e242b;padding-top:14px;margin-top:14px}
.note:first-child{border-top:0;margin-top:0;padding-top:0}
form.inline{display:inline}
@media (max-width:640px){h1{font-size:30px}.brand b{display:none}.top{position:static}.top-in{flex-wrap:wrap;padding:10px 16px;gap:8px}.brand img{height:38px}.tabs{order:3;width:100%;flex-wrap:nowrap;overflow-x:auto;gap:4px;scrollbar-width:none}.tabs::-webkit-scrollbar{display:none}.tabs a{white-space:nowrap;padding:8px 10px;font-size:14px}.tabs form{margin-left:auto}:root{--tb:0px}main{padding-top:18px}}
`;

export function page({ title, user, tabs = [], active = '', body, flash, error, head = '', foot = '' }) {
  const tabHtml = tabs.map(([href, label]) => `<a href="${href}" class="${href === active ? 'on' : ''}">${esc(label)}</a>`).join('');
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · JC Hitting Performance</title><meta name="robots" content="noindex">
<link rel="icon" href="/logo.png"><link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>${CSS}</style>${head}</head><body>
<div class="top"><div class="top-in"><a class="brand" href="/"><img src="/logo.png" alt="JC Hitting Performance"><b>JC Hitting<br><span>Performance</span></b></a>
<nav class="tabs">${tabHtml}${user ? `<form class="inline" method="post" action="/portal/logout"><button class="btn ghost small">Log out</button></form>` : ''}</nav></div></div>
<main>${flash ? `<div class="alert">${esc(flash)}</div>` : ''}${error ? `<div class="alert err">${esc(error)}</div>` : ''}${body}</main><script>document.querySelectorAll('input[type=password]').forEach(function(i){var w=document.createElement('div');w.className='pw';i.parentNode.insertBefore(w,i);w.appendChild(i);var b=document.createElement('button');b.type='button';b.className='pw-btn';b.textContent='Show';b.setAttribute('aria-label','Show password');b.onclick=function(){var s=i.type==='password';i.type=s?'text':'password';b.textContent=s?'Hide':'Show';b.setAttribute('aria-label',s?'Hide password':'Show password');};w.appendChild(b);});</script>${foot}</body></html>`, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function statusPill(status, reviewed = 1) {
  const cls = status === 'Active Member' ? 'active' : status === 'Session by Session' ? 'single' : 'inactive';
  return `<span class="pill ${cls}">${esc(status)}</span>${reviewed ? '' : ' <span class="pill new">New</span>'}`;
}

export const redirect = (to, cookie) => new Response(null, { status: 303, headers: { Location: to, ...(cookie ? { 'Set-Cookie': cookie } : {}) } });
