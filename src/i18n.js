// Spanish for the parent portal: a parent picks ES once (cookie "lang"), and every portal page is translated on the way out.
import { EXACT, RULES, SCRIPT, dates } from './i18n-es.js';

export function langOf(request) {
  const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)lang=(es|en)\b/);
  return m ? m[1] : null;
}
export const langCookie = (l) => `lang=${l === 'es' ? 'es' : 'en'}; Path=/; Max-Age=31536000; SameSite=Lax`;

const dec = (s) => s.replace(/&#10;/g, '\n').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const enc = (s, attr) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, attr ? '&quot;' : '"').replace(/\n/g, attr ? '&#10;' : '\n');

export function tr(raw) {
  const s = dec(raw);
  if (Object.prototype.hasOwnProperty.call(EXACT, s)) return EXACT[s];
  const suffix = ' · JC Hitting Performance';
  if (s.endsWith(suffix)) { const head = tr(s.slice(0, -suffix.length)); return head == null ? null : head + suffix; }
  for (const [re, fn] of RULES) { const m = s.match(re); if (m) return fn(...m); }
  const d = dates(s);
  return d !== s ? d : null;
}

function seg(text, attr) {
  const core = text.trim();
  if (!core || !/[A-Za-z]{2}/.test(core)) return text;
  const t = tr(core);
  if (t == null) return text;
  const i = text.indexOf(core);
  return text.slice(0, i) + enc(t, attr) + text.slice(i + core.length);
}

const ATTRS = /\b(placeholder|aria-label|title|alt)="([^"]*)"/g;
const scripted = (s) => { for (const [a, b] of SCRIPT) s = s.split(a).join(b); return s; };

export function translateHtml(html) {
  let out = '', i = 0;
  const re = /<[^>]+>/g;
  const low = html.toLowerCase();
  let m;
  while ((m = re.exec(html))) {
    out += seg(html.slice(i, m.index), false);
    let tag = m[0];
    const t = tag.toLowerCase();
    // Script/style bodies: jump straight to the closing tag, so a "<" inside the code can't hide the rest of the page
    const raw = t.startsWith('<script') ? 'script' : t.startsWith('<style') ? 'style' : null;
    if (raw) {
      const end = low.indexOf('</' + raw, re.lastIndex);
      const stop = end < 0 ? html.length : end;
      const body = html.slice(re.lastIndex, stop);
      out += tag + (raw === 'script' ? scripted(body) : body);
      i = stop; re.lastIndex = stop;
      continue;
    }
    tag = tag.replace(ATTRS, (a, k, v) => `${k}="${seg(v, true)}"`);
    if (/^<(input|button)\b[^>]*type="(submit|button)"/i.test(tag)) tag = tag.replace(/\bvalue="([^"]*)"/, (a, v) => `value="${seg(v, true)}"`);
    if (/\bon(click|submit)="/i.test(tag)) tag = scripted(tag);
    out += tag;
    i = re.lastIndex;
  }
  out += seg(html.slice(i), false);
  return out.replace('<html lang="en">', '<html lang="es">');
}

// Language switch shown in the portal header (replaces the <!--LANG--> marker that page() leaves)
export function langSwitch(html, lang, path) {
  const to = lang === 'es' ? 'en' : 'es';
  const r = encodeURIComponent(path);
  return html.replace('<!--LANG-->', `<a class="btn ghost small" style="margin-left:auto" href="/portal/lang?l=${to}&amp;r=${r}" hreflang="${to}" aria-label="${to === 'es' ? 'Ver en español' : 'View in English'}">${to.toUpperCase()}</a>`);
}
