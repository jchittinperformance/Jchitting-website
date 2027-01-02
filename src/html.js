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

// Important messages (saved, booked, cancelled, errors) pop up in a white card in the middle of the screen
export function popup(flash, error, head) {
  const bad = !!error, msg = error || flash, auto = !bad && !head;
  return `<div class="pop"${auto ? ' data-auto="1"' : ''} role="alertdialog" aria-modal="true" aria-labelledby="popt"><div class="pop-card ${bad ? 'bad' : 'good'}"><div class="pop-ic">${bad ? '!' : '✓'}</div><div class="pop-h">${esc(head || (bad ? 'Heads up' : 'Done'))}</div><p id="popt">${esc(msg)}</p><button type="button" class="pop-ok">Got it</button></div></div>
<style>.pop{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:20px;animation:popbg .2s ease-out}
.pop-card{background:#fff;color:#0d1014;border-radius:18px;max-width:400px;width:100%;padding:26px 22px 20px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.5);border-top:6px solid #60C9E7;animation:popin .28s cubic-bezier(.2,1.3,.5,1)}
.pop-ic{width:54px;height:54px;border-radius:50%;margin:0 auto 10px;display:flex;align-items:center;justify-content:center;font:700 28px/1 sans-serif;color:#fff;background:#60C9E7}
.pop-h{font:700 22px Oswald,sans-serif;text-transform:uppercase;letter-spacing:.5px}.pop-card p{margin:8px 0 18px;font-size:16.5px;line-height:1.45;color:#2b333b}
.pop-ok{width:100%;padding:14px;border:0;border-radius:10px;background:#0d1014;color:#fff;font:700 15px Oswald,sans-serif;letter-spacing:1px;text-transform:uppercase;cursor:pointer}
@keyframes popin{from{transform:scale(.85);opacity:0}}@keyframes popbg{from{opacity:0}}</style>
<script>(function(){var p=document.querySelector('.pop');function close(){p.remove();try{var u=new URL(location.href);u.searchParams.delete('msg');u.searchParams.delete('err');history.replaceState(null,'',u)}catch(e){}}p.querySelector('.pop-ok').onclick=close;p.addEventListener('click',function(e){if(e.target===p)close()});document.addEventListener('keydown',function(e){if(e.key==='Escape'&&document.body.contains(p))close()});p.querySelector('.pop-ok').focus();if(p.dataset.auto)setTimeout(function(){if(document.body.contains(p)){p.style.transition='opacity .3s';p.style.opacity='0';setTimeout(close,300)}},3000)})();</script>`;
}

// Coach area: a small banner that fades by itself (coaches save things all day)
function toast(msg) {
  return `<div class="toast" role="status">✓ ${esc(msg)}</div><style>.toast{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:80;background:#fff;color:#0d1014;font-weight:600;font-size:15px;padding:12px 18px;border-radius:12px;border-left:5px solid #60C9E7;box-shadow:0 10px 30px rgba(0,0,0,.45);max-width:calc(100% - 28px);animation:tin .25s ease-out}@keyframes tin{from{transform:translate(-50%,-20px);opacity:0}}</style><script>setTimeout(function(){var t=document.querySelector('.toast');if(!t)return;t.style.transition='opacity .4s';t.style.opacity='0';setTimeout(function(){t.remove()},400);try{var u=new URL(location.href);u.searchParams.delete('msg');history.replaceState(null,'',u)}catch(e){}},2600)</script>`;
}

export function page({ title, user, tabs = [], active = '', body, flash, error, head = '', foot = '', coach = false }) {
  const tabHtml = tabs.map(([href, label]) => `<a href="${href}" class="${href === active ? 'on' : ''}">${esc(label)}</a>`).join('');
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · JC Hitting Performance</title><meta name="robots" content="noindex">
<link rel="icon" href="/logo.png"><link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet" media="print" onload="this.media='all'"><noscript><link href="https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet"></noscript>
<style>${CSS}</style>${head}</head><body>
<div class="top"><div class="top-in"><a class="brand" href="/"><img src="/logo.png" alt="JC Hitting Performance"><b>JC Hitting<br><span>Performance</span></b></a>${coach ? '' : '<!--LANG-->'}
${user && user.bell ? `<a href="${user.bell.href}" class="bell" aria-label="Alerts${user.bell.n ? `, ${user.bell.n} new` : ''}">🔔${user.bell.n ? `<span>${user.bell.n > 9 ? '9+' : user.bell.n}</span>` : ''}</a><style>.top-in{position:relative;padding-right:52px}.bell{position:absolute;top:12px;right:10px;font-size:22px;text-decoration:none;padding:4px 6px;z-index:5}.bell span{position:absolute;top:-4px;right:0;background:#ef7d7d;color:#fff;font:700 10px Inter,system-ui,sans-serif;border-radius:8px;padding:1px 5px}</style>` : ''}<nav class="tabs">${tabHtml}${user ? `<form class="inline" method="post" action="/portal/logout"><button class="btn ghost small">Log out</button></form>` : ''}</nav></div></div>
<main>${body}</main>${error ? popup(null, error) : flash ? (coach ? toast(flash) : popup(flash)) : ''}<div id="tapbar"></div><style>#tapbar{position:fixed;top:0;left:0;height:3px;width:0;background:#60C9E7;z-index:99;box-shadow:0 0 8px #60C9E7;opacity:0}#tapbar.go{opacity:1;width:85%;transition:width 2.5s cubic-bezier(.1,.7,.3,1)}</style>
<script>(function(){var b=document.getElementById('tapbar');function go(){b.classList.remove('go');void b.offsetWidth;b.classList.add('go')}
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(!a||e.defaultPrevented||a.target||e.metaKey||e.ctrlKey)return;var h=a.getAttribute('href');if(!h||h[0]==='#'||/^(mailto|tel|sms|webcal|https?):/.test(h)&&a.host!==location.host)return;if(a.pathname===location.pathname&&a.search===location.search&&a.hash)return;go()});
document.addEventListener('submit',function(e){setTimeout(function(){if(!e.defaultPrevented)go()},0)});
window.addEventListener('pageshow',function(){b.classList.remove('go')})})();</script><script>document.querySelectorAll('input[type=password]').forEach(function(i){var w=document.createElement('div');w.className='pw';i.parentNode.insertBefore(w,i);w.appendChild(i);var b=document.createElement('button');b.type='button';b.className='pw-btn';b.textContent='Show';b.setAttribute('aria-label','Show password');b.onclick=function(){var s=i.type==='password';i.type=s?'text':'password';b.textContent=s?'Hide':'Show';b.setAttribute('aria-label',s?'Hide password':'Show password');};w.appendChild(b);});</script>${foot}</body></html>`, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function statusPill(status, reviewed = 1) {
  const cls = status === 'Active Member' ? 'active' : status === 'Session by Session' ? 'single' : 'inactive';
  return `<span class="pill ${cls}">${esc(status)}</span>${reviewed ? '' : ' <span class="pill new">New</span>'}`;
}

export const redirect = (to, cookie) => new Response(null, { status: 303, headers: { Location: to, ...(cookie ? { 'Set-Cookie': cookie } : {}) } });
