// Parent dashboard UI: player card, tabs, small charts and branded share images
import { esc } from './html.js';

export const UI_CSS = `<style>
.mt .bm{margin-top:6px;display:flex;flex-direction:column;align-items:flex-start;gap:3px}.mt .bm b{font-size:11px;font-weight:700;letter-spacing:.3px;text-transform:uppercase;border:1px solid;border-radius:999px;padding:1px 8px}.mt .bm span{font-size:11.5px;color:#8a96a1;line-height:1.3}
.pc{position:relative;overflow:hidden;background:linear-gradient(135deg,#0d1014 0%,#0b1820 100%);border:1px solid #1e242b;border-radius:16px;padding:20px;margin:0 0 14px}
.pc:before{content:"";position:absolute;right:-60px;top:-60px;width:220px;height:220px;border-radius:50%;background:radial-gradient(circle,rgba(96,201,231,.22),transparent 70%)}
.pc-top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;position:relative}
.pc h1{margin:0;font-size:32px}
.pc-body{display:flex;align-items:center;gap:18px;margin-top:14px;position:relative}
.pc-side{flex:1;min-width:0}
.pc-next{font-size:15px;color:#c9d2da;margin:0 0 10px}
.pc-next b{color:#fff}
.ring{width:112px;height:112px;flex:none}
.ring circle{fill:none;stroke-width:10}
.ring .bg{stroke:#1e242b}.ring .fg{stroke:#60C9E7;stroke-linecap:round;transform:rotate(-90deg);transform-origin:50% 50%}
.ring text{fill:#fff;font-family:Oswald,sans-serif;font-weight:700;text-anchor:middle}
.on-show .ring .fg{animation:ringin 1s ease-out both}
@keyframes ringin{from{stroke-dashoffset:var(--c)}}
.sh{background:rgba(96,201,231,.12);color:#60C9E7;border:1px solid #235563;border-radius:999px;font:600 14px Inter,sans-serif;padding:7px 12px;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:6px}
.sh svg{width:15px;height:15px}
.ptabs{position:sticky;top:var(--tb,69px);z-index:4;background:#000;margin:0 -20px 14px;padding:8px 20px;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;border-bottom:1px solid #1e242b}
.ptabs::-webkit-scrollbar{display:none}
.ptabs button{flex:none;background:#0d1014;border:1px solid #1e242b;color:#c9d2da;border-radius:999px;padding:9px 14px;font:600 14px Inter,sans-serif;cursor:pointer;display:inline-flex;gap:6px;align-items:center}
.ptabs button.on{background:#60C9E7;color:#000;border-color:#60C9E7}
.ptabs .dot{width:7px;height:7px;border-radius:50%;background:#ff6b6b;display:inline-block;margin-left:6px;vertical-align:middle}.ptabs .ts{display:none}
.ptabs .plink{flex:none;background:#0d1014;border:1px solid #1e242b;color:#c9d2da;border-radius:999px;padding:9px 14px;font:600 14px Inter,sans-serif;text-decoration:none;display:inline-flex;align-items:center}
.pbonly,.pbpad{display:none}
@media(max-width:760px){.ptabs[data-bottom="1"]{position:fixed;left:0;right:0;bottom:0;top:auto;margin:0;z-index:30;background:#0d1417;border-top:1px solid #22313a;border-bottom:0;padding:6px 4px calc(6px + env(safe-area-inset-bottom));justify-content:space-around;gap:0;overflow:visible;display:flex}
.ptabs[data-bottom="1"] button,.ptabs[data-bottom="1"] .plink{flex:1;justify-content:center;background:none;border:0;border-radius:10px;color:#a8b6bd;padding:10px 2px;font:600 13px Inter,sans-serif}
.ptabs[data-bottom="1"] button.on,.ptabs[data-bottom="1"] .plink.on{background:#12242b;color:#60C9E7;font-weight:700}.pbpad{display:block;height:84px}
.ptabs[data-bottom="1"]{gap:8px;padding:8px 12px calc(10px + env(safe-area-inset-bottom))}.ptabs[data-bottom="1"] button,.ptabs[data-bottom="1"] .plink{flex-direction:column;gap:2px;padding:8px 4px}.ptabs[data-bottom="1"] .tl{font-size:15px;font-weight:700;color:#fff}.ptabs[data-bottom="1"] .on .tl{color:#60C9E7}.ptabs[data-bottom="1"] .ts{display:block;font-size:11px;font-weight:500;color:#a8b6bd}}
.pp{display:none}.pp.on{display:block;animation:fadein .25s ease-out}
@keyframes fadein{from{opacity:0;transform:translateY(6px)}}
.mini{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.mini>div{background:#07090b;border:1px solid #1e242b;border-radius:10px;padding:12px 10px;text-align:center}
.mini b{display:block;font:700 28px Oswald,sans-serif;color:#60C9E7;line-height:1}
.mini span{font-size:12px;color:#a8b3bd;display:block;margin-top:4px;line-height:1.2}
.hd{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px}
.hd h2{margin:0}
.chart{width:100%;height:auto;display:block}
.on-show .grow{animation:grow .8s cubic-bezier(.2,.8,.2,1) both}
@keyframes grow{from{transform:scaleY(0)}}
.grow{transform-origin:bottom;transform-box:fill-box}
.gb{display:grid;gap:14px}
.gb .t{display:flex;justify-content:space-between;font-size:15px;margin-bottom:6px}
.gb .t span{color:#a8b3bd}
.track{height:10px;background:#1e242b;border-radius:6px;overflow:hidden}
.track i{display:block;height:100%;background:linear-gradient(90deg,#3aa9cc,#60C9E7);border-radius:6px;width:var(--w)}
.on-show .track i{animation:fill 1s ease-out both}
@keyframes fill{from{width:0}}
.mt{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
@media (min-width:700px){.mt{grid-template-columns:repeat(3,1fr)}}
.mt>div{background:#07090b;border:1px solid #1e242b;border-radius:12px;padding:12px}
.mt .v{font:700 28px Oswald,sans-serif;color:#fff;line-height:1}
.mt .v small{font:500 13px Inter,sans-serif;color:#a8b3bd;margin-left:2px}
.mt .l{font-size:13px;color:#a8b3bd;margin-top:4px}
.mt .d{font-size:12px;margin-top:2px}
.mt svg{width:100%;height:28px;margin-top:6px;display:block}
.grp{margin:16px 0 8px;color:#60C9E7;text-transform:uppercase;letter-spacing:1px;font-size:12px;font-weight:700}
.nl details{border-top:1px solid #1e242b;padding:12px 0}
.nl details:first-child{border-top:0;padding-top:0}
.nl summary{cursor:pointer;list-style:none;display:flex;justify-content:space-between;gap:10px;align-items:center}
.nl summary::-webkit-details-marker{display:none}
.nl summary:after{content:"+";color:#60C9E7;font-weight:700;font-size:20px}
.nl details[open] summary:after{content:"−"}
.nl summary small{display:block;color:#a8b3bd;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:62vw}
.nl .nb{margin-top:10px}
.nl .nb p{margin:6px 0}
.vg{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
.vg a{display:block;text-decoration:none;color:#fff;background:#07090b;border:1px solid #1e242b;border-radius:12px;overflow:hidden}
.vg .th{position:relative;aspect-ratio:16/9;background:#0b1820 center/cover no-repeat;display:flex;align-items:center;justify-content:center}
.vg .th:after{content:"";width:44px;height:44px;border-radius:50%;background:rgba(96,201,231,.9) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M9 7l8 5-8 5z' fill='%23000'/%3E%3C/svg%3E") center/26px no-repeat}
.vg .cap{padding:8px 10px;font-size:13px}.vg .cap b{display:block}.vg .cap span{color:#a8b3bd}
.goalbar{display:flex;align-items:center;gap:10px;margin:6px 0 10px}.goalbar .track{flex:1}
.gl{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid #1e242b}
.gl i{flex:none;width:22px;height:22px;border-radius:50%;border:2px solid #2a323b;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:13px;margin-top:1px}
.gl i.ok{background:#60C9E7;border-color:#60C9E7;color:#000;font-weight:700}
.quote{border-left:3px solid #60C9E7;padding:4px 0 4px 12px;margin:14px 0 0}
.jump{display:flex;justify-content:space-between;align-items:center;text-decoration:none;color:#fff;background:#07090b;border:1px solid #1e242b;border-radius:12px;padding:12px 14px;margin-top:8px;cursor:pointer;width:100%;font:inherit;text-align:left}
.jump span{color:#a8b3bd;font-size:14px}.jump:after{content:"›";color:#60C9E7;font-size:24px;line-height:1}
.shm{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.88);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;gap:14px}
.shm img{max-width:100%;max-height:68vh;border-radius:12px;border:1px solid #1e242b}
.shm .row{justify-content:center}
.shm p{color:#a8b3bd;font-size:14px;margin:0;text-align:center}
</style>`;

const SHARE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v13M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>';
export const shareBtn = (payload, label = 'Share') => `<button type="button" class="sh" data-share="${esc(JSON.stringify(payload))}">${SHARE_ICON}${label}</button>`;

export function ring(done, total, label) {
  const r = 46, c = +(2 * Math.PI * r).toFixed(1);
  const pct = total ? Math.min(1, done / total) : 0;
  const off = +(c * (1 - pct)).toFixed(1);
  return `<svg class="ring" viewBox="0 0 112 112" role="img" aria-label="${esc(`${done} of ${total} ${label}`)}"><circle class="bg" cx="56" cy="56" r="${r}"/><circle class="fg" cx="56" cy="56" r="${r}" style="stroke-dasharray:${c};stroke-dashoffset:${off};--c:${c}"/>
<text x="56" y="60" font-size="34">${done}<tspan font-size="18" fill="#a8b3bd">/${total}</tspan></text><text x="56" y="80" font-size="11" fill="#a8b3bd" style="font-family:Inter,sans-serif;font-weight:600;letter-spacing:.5px">${esc(label.toUpperCase())}</text></svg>`;
}

export function bigNumber(n, label) {
  return `<div class="ring" style="display:flex;flex-direction:column;align-items:center;justify-content:center;border:10px solid #1e242b;border-radius:50%"><b style="font:700 36px Oswald,sans-serif;color:#60C9E7;line-height:1">${n}</b><span style="font-size:11px;color:#a8b3bd;font-weight:600;text-align:center;line-height:1.1">${esc(label.toUpperCase())}</span></div>`;
}

// Vertical bars: [{label, value, current}]
export function monthBars(items) {
  const max = Math.max(4, ...items.map((i) => i.value));
  const w = 320, h = 130, base = 104, gap = 10, bw = (w - gap * (items.length + 1)) / items.length;
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Sessions by month">${items.map((it, i) => {
    const x = gap + i * (bw + gap), bh = Math.max(it.value ? 6 : 2, (it.value / max) * 82);
    return `<rect class="grow" style="animation-delay:${i * 70}ms" x="${x.toFixed(1)}" y="${(base - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="5" fill="${it.current ? '#60C9E7' : '#2b5f70'}"/>
<text x="${(x + bw / 2).toFixed(1)}" y="${(base - bh - 6).toFixed(1)}" fill="#fff" font-size="13" font-weight="700" text-anchor="middle" font-family="Oswald,sans-serif">${it.value}</text>
<text x="${(x + bw / 2).toFixed(1)}" y="${h - 8}" fill="${it.current ? '#60C9E7' : '#a8b3bd'}" font-size="11" text-anchor="middle" font-family="Inter,sans-serif">${esc(it.label)}</text>`;
  }).join('')}</svg>`;
}

export function spark(values, color = '#60C9E7') {
  const v = values.filter((x) => x != null).map(Number);
  if (v.length < 2) return '';
  const min = Math.min(...v), max = Math.max(...v), span = max - min || 1;
  const pts = v.map((x, i) => [4 + (i * 92) / (v.length - 1), 24 - ((x - min) / span) * 20]);
  const last = pts[pts.length - 1];
  return `<svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.6" fill="${color}"/></svg>`;
}

export const track = (pct) => `<div class="track"><i style="--w:${Math.round(Math.max(0, Math.min(1, pct)) * 100)}%"></i></div>`;

// Grade trend line: rows [{label, avg}] oldest → newest, avg 1–5
export function trendChart(rows) {
  if (rows.length < 2) return '';
  const w = 320, h = 120, x0 = 26, x1 = w - 12;
  const y = (v) => 96 - ((v - 1) / 4) * 80;
  const pts = rows.map((r, i) => [x0 + (i * (x1 - x0)) / (rows.length - 1), y(r.avg)]);
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Average grade by month">${[1, 3, 5].map((g) => `<line x1="${x0}" x2="${x1}" y1="${y(g)}" y2="${y(g)}" stroke="#1e242b"/><text x="4" y="${y(g) + 4}" fill="#a8b3bd" font-size="10" font-family="Inter,sans-serif">${g}</text>`).join('')}
<polyline points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="#60C9E7" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
${pts.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4.5" fill="#000" stroke="#60C9E7" stroke-width="2.5"/><text x="${p[0].toFixed(1)}" y="${h - 4}" fill="#a8b3bd" font-size="10" text-anchor="middle" font-family="Inter,sans-serif">${esc(rows[i].label)}</text>`).join('')}</svg>`;
}

const ytId = (u) => { const m = String(u || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([\w-]{11})/); return m ? m[1] : null; };
export function videoTiles(list, fmt) {
  return `<div class="vg">${list.map((n) => {
    const id = ytId(n.video_url);
    return `<a href="${esc(n.video_url)}" target="_blank" rel="noopener"><div class="th"${id ? ` style="background-image:url(https://i.ytimg.com/vi/${id}/mqdefault.jpg)"` : ''}></div><div class="cap"><b>${esc(fmt(n.date))}</b><span>${esc((n.worked_on || 'Session video').slice(0, 60))}</span></div></a>`;
  }).join('')}</div>`;
}

// Tabs: [{id, label, html, dot}]
export function tabsShell(key, tabs, def, force = def === 'plan' || def === 'pay', bottom = false) {
  const list = tabs.filter((t) => t.html || t.href);
  return `<div class="ptabs" role="tablist" data-key="${esc(key)}" data-default="${esc(def)}" data-force="${force ? 1 : 0}"${bottom ? ' data-bottom="1"' : ''}>${list.map((t) => t.href ? `<a class="plink" href="${esc(t.href)}">${esc(t.label)}</a>` : `<button type="button" role="tab" data-tab="${t.id}"><span class="tl">${esc(t.label)}${t.dot ? '<span class="dot"></span>' : ''}</span>${t.sub ? `<span class="ts">${esc(t.sub)}</span>` : ''}</button>`).join('')}</div>
${list.filter((t) => t.html).map((t) => `<section class="pp" role="tabpanel" data-panel="${t.id}">${t.html}</section>`).join('')}${bottom ? '<div class="pbpad"></div>' : ''}`;
}
// The same bottom menu on pages outside the athlete view (Schedule = Book)
export function bottomNav(aid, active) {
  const items = [['train', 'Training', 'Plan · numbers · reports'], ['sessions', 'Sessions', 'Book · plan · renewals']];
  return `<nav class="ptabs pbonly" data-bottom="1" aria-label="Main">${items.map(([id, l, sub]) => `<a class="plink${id === active ? ' on' : ''}" href="/portal?a=${aid}#${id}"${id === active ? ' aria-current="page"' : ''}><span class="tl">${l}</span><span class="ts">${sub}</span></a>`).join('')}</nav><div class="pbpad"></div>`;
}

export const UI_JS = `<script>
(function(){
var bar=document.querySelector('.ptabs');
var ALIAS={home:'train',progress:'train',workout:'train',compare:'train',report:'train',data:'train',notes:'train',videos:'train',training:'train',online:'train',pay:'sessions',plan:'sessions',book:'sessions',membership:'sessions',plans:'sessions',reschedule:'sessions',cash:'sessions'};
function show(id,scroll){if(!bar)return;var sub=null;if(!bar.querySelector('[data-tab="'+id+'"]')&&ALIAS[id]){sub=id;id=ALIAS[id]}var b=bar.querySelector('[data-tab="'+id+'"]');if(!b)return;
bar.querySelectorAll('button').forEach(function(x){var on=x===b;x.classList.toggle('on',on);x.setAttribute('aria-selected',on)});
document.querySelectorAll('.pp').forEach(function(p){var on=p.getAttribute('data-panel')===id;p.classList.toggle('on',on);if(on){p.classList.remove('on-show');void p.offsetWidth;p.classList.add('on-show');count(p)}});
try{sessionStorage.setItem('tab:'+bar.dataset.key,id)}catch(e){}
history.replaceState(null,'','#'+id);
b.scrollIntoView({block:'nearest',inline:'center'});
if(sub){var el=document.getElementById('sec-'+sub)||document.getElementById(sub);if(el){if(el.hidden){document.querySelectorAll('.pmore').forEach(function(m){m.hidden=true});el.hidden=false}setTimeout(function(){el.scrollIntoView({behavior:'smooth',block:'start'})},60);return}}
if(scroll){var y=bar.getBoundingClientRect().top+scrollY-(parseInt(getComputedStyle(bar).top)||0);if(scrollY>y)scrollTo({top:y,behavior:'smooth'})}}
function count(root){root.querySelectorAll('[data-count]').forEach(function(el){var t=+el.dataset.count,d=+(el.dataset.dec||0),s=performance.now();function f(n){var k=Math.min(1,(n-s)/700);el.textContent=(t*(1-Math.pow(1-k,3))).toFixed(d);if(k<1)requestAnimationFrame(f)}requestAnimationFrame(f)})}
if(bar){bar.addEventListener('click',function(e){var b=e.target.closest('[data-tab]');if(b)show(b.dataset.tab,true)});
document.addEventListener('click',function(e){var j=e.target.closest('[data-go]');if(j){e.preventDefault();show(j.dataset.go,true)}var k=e.target.closest('[data-back]');if(k){var m=k.closest('.pmore');if(m)m.hidden=true;scrollTo({top:0,behavior:'smooth'})}});
var st=null;try{st=sessionStorage.getItem('tab:'+bar.dataset.key)}catch(e){}
var h=location.hash.slice(1);var force=bar.dataset.force==='1';
show((h&&(bar.querySelector('[data-tab="'+h+'"]')||ALIAS[h]))?h:(!force&&st&&bar.querySelector('[data-tab="'+st+'"]'))?st:bar.dataset.default);}
var pc=document.querySelector('.pc');if(pc){pc.classList.add('on-show');count(pc)}

// ---- Share images
var LOGO=new Image();LOGO.src='/logo.png';
function fit(ctx,txt,font,size,max){do{ctx.font=font.replace('%',size)}while(ctx.measureText(txt).width>max&&(size-=4)>20);return size}
function wrap(ctx,txt,max){var w=String(txt).split(/\\s+/),lines=[],l='';w.forEach(function(x){var t=l?l+' '+x:x;if(ctx.measureText(t).width>max&&l){lines.push(l);l=x}else l=t});if(l)lines.push(l);return lines}
function rr(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function draw(p){var W=1080,H=1350,c=document.createElement('canvas');c.width=W;c.height=H;var x=c.getContext('2d'),B='#60C9E7',G='#a8b3bd',M=64,CW=W-2*M;
x.fillStyle='#000';x.fillRect(0,0,W,H);var g=x.createRadialGradient(W-80,80,10,W-80,80,700);g.addColorStop(0,'rgba(96,201,231,.30)');g.addColorStop(1,'rgba(96,201,231,0)');x.fillStyle=g;x.fillRect(0,0,W,H);
x.fillStyle=B;x.fillRect(0,0,W,10);
if(LOGO.complete&&LOGO.naturalWidth){var lh=120,lw=LOGO.naturalWidth*lh/LOGO.naturalHeight;x.drawImage(LOGO,M,52,lw,lh)}
x.textBaseline='alphabetic';var y=250;
if(p.k){x.fillStyle=B;x.font='600 34px Oswald, sans-serif';x.fillText(String(p.k).toUpperCase(),M,y);y+=104}
x.fillStyle='#fff';var ts=fit(x,String(p.t).toUpperCase(),'700 %px Oswald, sans-serif',100,CW);x.fillText(String(p.t).toUpperCase(),M,y);y+=Math.round(ts*.25)+38;
if(p.s){x.fillStyle=G;x.font='500 34px Inter, sans-serif';x.fillText(p.s,M,y);y+=40}
y+=26;var END=1190;
function boxes(items,cols,h,fn){var gap=20,bw=(CW-gap*(cols-1))/cols;items.forEach(function(it,i){var cx=M+(i%cols)*(bw+gap),cy=y+Math.floor(i/cols)*(h+gap);if(cy+h>END)return;x.fillStyle='#0d1014';rr(x,cx,cy,bw,h,22);x.fill();x.strokeStyle='#1e242b';x.lineWidth=2;x.stroke();fn(it,cx,cy,bw)});y+=Math.ceil(items.length/cols)*(h+gap)+14}
if(p.stats&&p.stats.length)boxes(p.stats,Math.min(3,p.stats.length),160,function(it,cx,cy,bw){x.fillStyle=B;x.font='700 88px Oswald, sans-serif';x.textAlign='center';x.fillText(it[0],cx+bw/2,cy+94);x.fillStyle=G;x.font='500 26px Inter, sans-serif';x.fillText(it[1],cx+bw/2,cy+134);x.textAlign='left'});
if(p.metrics&&p.metrics.length)boxes(p.metrics,2,p.metrics.some(function(m){return m[5]&&m[5].length>1})?250:170,function(it,cx,cy,bw){x.fillStyle='#fff';x.font='700 70px Oswald, sans-serif';x.fillText(it[0],cx+28,cy+82);var vw=x.measureText(it[0]).width;x.fillStyle=G;x.font='500 28px Inter, sans-serif';x.fillText(it[1],cx+36+vw,cy+82);x.fillText(it[2],cx+28,cy+122);if(it[3]){x.fillStyle=it[4]===0?'#e07a7a':it[4]===1?B:G;x.font='600 24px Inter, sans-serif';x.fillText(it[3],cx+28,cy+154)}var h=it[5]&&it[5].filter(function(v){return v!=null});if(h&&h.length>1){var mn=Math.min.apply(0,h),mx=Math.max.apply(0,h),sp=mx-mn||1,px=cx+28,pw=bw-56,py=cy+176,ph=50;x.strokeStyle=it[4]===0?'#e07a7a':B;x.lineWidth=5;x.lineJoin=x.lineCap='round';x.beginPath();h.forEach(function(v,i){var X=px+i*pw/(h.length-1),Y=py+ph-(v-mn)/sp*ph;i?x.lineTo(X,Y):x.moveTo(X,Y)});x.stroke();x.fillStyle=x.strokeStyle;x.beginPath();x.arc(px+pw,py+ph-(h[h.length-1]-mn)/sp*ph,8,0,7);x.fill()}});
if(p.bars&&p.bars.length){p.bars.forEach(function(b){if(y+70>END)return;x.fillStyle='#fff';x.font='600 32px Inter, sans-serif';x.fillText(b[0],M,y+30);x.fillStyle=G;x.textAlign='right';x.font='500 28px Inter, sans-serif';x.fillText(b[2],M+CW,y+30);x.textAlign='left';var sw=(CW-4*12)/5;for(var i=0;i<5;i++){x.fillStyle=i<b[1]?B:'#1e242b';rr(x,M+i*(sw+12),y+46,sw,16,8);x.fill()}y+=84});y+=6}
if(p.goals&&p.goals.length){p.goals.forEach(function(gl){if(y+50>END)return;x.fillStyle=gl[1]?B:'#1e242b';x.beginPath();x.arc(M+18,y+18,18,0,7);x.fill();if(gl[1]){x.fillStyle='#000';x.font='700 24px Inter, sans-serif';x.fillText('✓',M+9,y+27)}x.fillStyle='#fff';x.font='500 30px Inter, sans-serif';var t=wrap(x,gl[0],CW-60)[0];x.fillText(t,M+54,y+29);y+=58});y+=8}
if(p.q&&y+90<END){x.font='500 32px Inter, sans-serif';var ls=wrap(x,'“'+p.q+'”',CW-34).slice(0,Math.max(1,Math.floor((END-y-50)/44)));x.fillStyle=B;x.fillRect(M,y,6,ls.length*44+(p.by?40:0));x.fillStyle='#fff';ls.forEach(function(l,i){x.fillText(l,M+30,y+34+i*44)});y+=ls.length*44;if(p.by){x.fillStyle=G;x.font='500 26px Inter, sans-serif';x.fillText('— '+p.by,M+30,y+30);y+=40}}
x.fillStyle='#1e242b';x.fillRect(M,1228,CW,2);x.fillStyle='#fff';x.font='700 34px Oswald, sans-serif';x.fillText('JCHITTING.COM',M,1290);x.fillStyle=B;x.textAlign='right';x.font='600 28px Inter, sans-serif';x.fillText('@jchittingperformance',W-M,1290);x.textAlign='left';
return c}
function modal(canvas,p){canvas.toBlob(function(blob){var name=(p.t+' '+(p.k||'')).replace(/[^\\w ]+/g,'').trim().replace(/\\s+/g,'-')+'.png';var file=new File([blob],name,{type:'image/png'});var url=URL.createObjectURL(blob);
var m=document.createElement('div');m.className='shm';m.innerHTML='<img alt="Share image"><div class="row"></div><p>On iPhone you can also press and hold the image to save it.</p>';m.querySelector('img').src=url;var row=m.querySelector('.row');
if(navigator.canShare&&navigator.canShare({files:[file]})){var s=document.createElement('button');s.className='btn';s.textContent='Share';s.onclick=function(){navigator.share({files:[file],title:p.t}).catch(function(){})};row.appendChild(s)}
var a=document.createElement('a');a.className='btn ghost';a.textContent='Save image';a.href=url;a.download=name;row.appendChild(a);
var cl=document.createElement('button');cl.className='btn ghost';cl.textContent='Close';cl.onclick=function(){m.remove();URL.revokeObjectURL(url)};row.appendChild(cl);
m.addEventListener('click',function(e){if(e.target===m)cl.onclick()});document.body.appendChild(m)},'image/png')}
document.addEventListener('click',function(e){var b=e.target.closest('[data-share]');if(!b)return;var p=JSON.parse(b.dataset.share);
var ready=document.fonts&&document.fonts.load?Promise.all([document.fonts.load('700 40px Oswald'),document.fonts.load('600 40px Oswald'),document.fonts.load('500 30px Inter'),document.fonts.load('600 30px Inter')]).catch(function(){}):Promise.resolve();
Promise.all([ready,new Promise(function(r){if(LOGO.complete)r();else{LOGO.onload=LOGO.onerror=r}})]).then(function(){modal(draw(p),p)})});
})();
</script>`;
