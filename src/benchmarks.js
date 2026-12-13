// Age / level benchmarks for every metric.
// Each range is the typical range for that group: below it = Below average,
// lower half = Average, upper half = Above average, past the top = Elite.
// For 'down' metrics (time to contact) lower is better, so it is flipped.
// For target metrics (angles, connection) we show In range / Out of range.
// Sources: Blast Motion level ranges, PBR/Blast averages, Rapsodo medians by age.
// Numbers marked est. are estimates where no published chart exists.

export const GROUPS = ['8–10', '11–12', '13–14', '15–16', '17–18', 'College', 'Pro'];

// one [low, high] per group, in GROUPS order
const R = {
  exit_velo:  [[45, 58], [55, 68], [65, 78], [72, 85], [78, 90], [88, 98], [95, 108]],
  avg_ev:     [[40, 54], [50, 64], [59, 73], [65, 79], [72, 86], [74, 88], [84, 97]],
  distance:   [[100, 160], [150, 220], [200, 280], [250, 330], [290, 370], [330, 400], [370, 430]],
  bat_speed:  [[30, 45], [40, 52], [46, 62], [55, 65], [60, 70], [65, 75], [66, 78]],
  hand_speed: [[15, 21], [17, 23], [18, 24], [19, 25], [20, 26], [21, 27], [23, 29]],
  rot_acc:    [[5, 9], [6, 10], [7, 11], [8, 12], [9, 13], [11, 15], [14, 19]],
  ope:        Array(7).fill([60, 80]),
  ttc:        [[0.17, 0.23], [0.17, 0.23], [0.16, 0.21], [0.15, 0.20], [0.14, 0.18], [0.14, 0.18], [0.13, 0.17]],
};
// target ranges (good zone), same idea per group
const T = {
  launch_angle: Array(7).fill([10, 25]),
  attack_angle: [[0, 14], [0, 14], [0, 14], [0, 14], [0, 14], [0, 14], [2, 16]],
  early_conn:   Array(7).fill([80, 105]),
  conn_impact:  Array(7).fill([80, 105]),
};

export function groupFor(a) {
  const lv = String(a.level || '').toLowerCase();
  if (/pro|mlb|milb/.test(lv)) return 6;
  if (/college/.test(lv)) return 5;
  let age = a.age;
  if (a.dob) {
    const d = new Date(a.dob + 'T12:00:00Z'), n = new Date();
    age = n.getUTCFullYear() - d.getUTCFullYear() - (n < new Date(Date.UTC(n.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) ? 1 : 0);
  }
  if (!age) return null;
  if (age <= 10) return 0; if (age <= 12) return 1; if (age <= 14) return 2; if (age <= 16) return 3; return 4;
}

export const RATING_COLOR = { 'Below average': '#e07a7a', 'Average': '#a8b3bd', 'Above average': '#60C9E7', 'Elite': '#f2c94c', 'In range': '#60C9E7', 'Out of range': '#e0a35a' };

const fmt = (n, dec) => (+n).toFixed(dec).replace(/\.0+$/, '');

// m = METRICS row, v = number, g = group index. Returns { label, color, range, group } or null.
export function rate(m, v, g) {
  if (g == null || v == null) return null;
  const [k, , unit, , , dec, , better] = m;
  const u = unit === '°' || unit === '%' ? unit : ' ' + unit;
  const d = Math.min(dec, k === 'ttc' ? 2 : dec);
  if (T[k]) {
    const [lo, hi] = T[k][g];
    const label = v >= lo && v <= hi ? 'In range' : 'Out of range';
    return { label, color: RATING_COLOR[label], range: `Target: ${fmt(lo, d)}–${fmt(hi, d)}${u}`, group: GROUPS[g] };
  }
  if (!R[k]) return null;
  const [lo, hi] = R[k][g], mid = (lo + hi) / 2;
  let label;
  if (better === 'down') label = v < lo ? 'Elite' : v <= mid ? 'Above average' : v <= hi ? 'Average' : 'Below average';
  else label = v < lo ? 'Below average' : v < mid ? 'Average' : v <= hi ? 'Above average' : 'Elite';
  return { label, color: RATING_COLOR[label], range: `avg: ${fmt(lo, d)}–${fmt(hi, d)}${u}`, group: GROUPS[g] };
}

// Small badge + age average line, inline styles so it works on any page.
const bmEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function bmHtml(m, v, g) {
  const r = rate(m, v, g); if (!r) return '';
  const who = r.range.startsWith('avg') ? (/^[CP]/.test(r.group) ? r.group : 'Age ' + r.group) + ' ' + r.range : r.range;
  return `<div style="margin-top:6px;display:flex;flex-direction:column;align-items:flex-start;gap:3px"><b style="font-size:11px;font-weight:700;letter-spacing:.3px;text-transform:uppercase;border:1px solid ${r.color}55;color:${r.color};border-radius:999px;padding:1px 8px">${r.label}</b><span style="font-size:11.5px;color:#8a96a1;line-height:1.3">${bmEsc(who)}</span></div>`;
}
