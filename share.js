import { routeNames } from './routes.js';

const number = new Intl.NumberFormat('en-US');
const grades = result => Array.from({ length: 3 }, (_, index) => ['S', 'A', 'B', 'C'].includes(result.legGrades?.[index]) ? result.legGrades[index] : '—');
const hearts = result => Math.max(0, Math.min(3, Math.trunc(result.hearts) || 0));
const code = result => result.routeId === 'daily' ? result.seed : routeNames[result.routeId] ?? 'Wugang';

export function formatShareText(result) {
  return `🏮 Wugang: Lantern Run · ${code(result)}\nScore: ${number.format(result.score)} · Lanterns: ${result.lanterns}/36 · ${'♥'.repeat(hearts(result))}${'♡'.repeat(3 - hearts(result))}\nLegs: ${grades(result).map(grade => `[${grade}]`).join(' ')}`;
}

export async function copyText(text, doc = globalThis.document, navigator = globalThis.navigator) {
  try {
    if (navigator?.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch {}
  if (!doc?.body) return false;
  const field = doc.createElement('textarea');
  const previous = doc.activeElement;
  field.value = text;
  field.readOnly = true;
  field.style.cssText = 'position:fixed;left:0;top:0;opacity:0;pointer-events:none';
  const parent = previous?.closest('dialog[open]') ?? doc.body;
  parent.append(field);
  try { field.select(); field.setSelectionRange(0, text.length); return doc.execCommand('copy'); }
  catch { return false; }
  finally { field.remove(); previous?.focus?.({ preventScroll: true }); }
}

export function renderShareCardCanvas(result, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const gradient = context.createLinearGradient(0, 0, 0, 600);
  gradient.addColorStop(0, '#30234f'); gradient.addColorStop(0.63, '#754779'); gradient.addColorStop(1, '#dc826c');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1200, 630);
  const polygon = (color, points) => {
    context.fillStyle = color; context.beginPath();
    points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
    context.closePath(); context.fill();
  };
  const text = (value, x, y, font, color = '#ffe5bb') => { context.font = font; context.fillStyle = color; context.fillText(value, x, y); };
  context.fillStyle = '#ffd791'; context.beginPath(); context.arc(1002, 129, 59, 0, Math.PI * 2); context.fill();
  polygon('#654e79', [[0, 310], [110, 231], [218, 298], [340, 205], [573, 316], [687, 237], [780, 315], [905, 235], [1023, 281], [1121, 200], [1200, 250], [1200, 630], [0, 630]]);
  polygon('#433e65', [[0, 383], [154, 270], [294, 352], [394, 306], [553, 390], [777, 339], [928, 384], [1040, 300], [1200, 367], [1200, 630], [0, 630]]);
  context.fillStyle = '#154755'; context.fillRect(0, 451, 1200, 179);
  for (let index = 0; index < 24; index++) {
    const x = (index * 263) % 1200, y = 459 + index * 7;
    polygon(index % 2 ? '#215765' : '#113747', [[x - 66, y + 8], [x + 22, y], [x + 110, y + 4], [x + 16, y + 13]]);
  }
  context.fillStyle = '#c99f81'; context.beginPath(); context.moveTo(636, 457); context.quadraticCurveTo(924, 156, 1212, 457); context.lineTo(1117, 457); context.quadraticCurveTo(924, 255, 731, 457); context.closePath(); context.fill();
  context.strokeStyle = '#a84539'; context.lineWidth = 9; context.beginPath(); context.moveTo(643, 432); context.quadraticCurveTo(924, 128, 1205, 432); context.stroke();
  for (const [x, y] of [[720, 353], [838, 270], [1008, 270], [1126, 353]]) {
    context.fillStyle = '#973d33'; context.fillRect(x - 4, y - 20, 8, 49);
    polygon('#ffd475', [[x - 12, y - 31], [x + 12, y - 31], [x + 10, y - 12], [x - 10, y - 12]]);
  }
  for (const [x, y, size] of [[930, 447, 14], [949, 482, 19], [990, 526, 23], [1087, 579, 31]]) {
    polygon('#cb8650', [[x - size * 0.6, y + 3], [x + size * 0.6, y + 3], [x + size * 0.35, y + size], [x - size * 0.42, y + size * 1.5]]);
    polygon('#ffa143', [[x - size, y - size * 0.8], [x - size * 0.35, y - size * 0.53], [x, y - size], [x + size * 0.35, y - size * 0.54], [x + size, y - size * 0.78], [x + size * 0.55, y], [x - size * 0.55, y]]);
    polygon('#ffdb79', [[x, y - size * 0.8], [x + size * 0.55, y - size * 0.38], [x + size * 0.3, y], [x - size * 0.33, y], [x - size * 0.59, y - size * 0.38]]);
  }
  polygon('#332943', [[50, 52], [617, 52], [643, 78], [643, 541], [616, 566], [50, 566], [29, 544], [29, 74]]);
  context.strokeStyle = '#e2b88d'; context.lineWidth = 2; context.stroke();
  text('W U G A N G   /   雾 港 灯 行', 78, 121, 'bold 22px sans-serif', '#efad78');
  text('Lantern Run', 72, 204, 'bold 78px Georgia, serif');
  text(code(result), 79, 252, '24px monospace', '#f6bb85');
  text(number.format(result.score), 74, 347, 'bold 78px Georgia, serif');
  text(`${result.lanterns}/36 lanterns`, 79, 395, '26px sans-serif');
  text(`${'♥'.repeat(hearts(result))}${'♡'.repeat(3 - hearts(result))}`, 328, 395, '28px sans-serif', '#ff8f76');
  grades(result).forEach((grade, index) => {
    const x = 80 + index * 96;
    const color = { S: '#fbd889', A: '#eea4a5', B: '#a4cebf', C: '#beabcd', '—': '#b59bb7' }[grade];
    context.strokeStyle = color; context.lineWidth = 2; context.strokeRect(x, 431, 70, 72);
    text(`LEG ${index + 1}`, x + 13, 450, '12px monospace', color);
    text(grade, x + 23, 488, 'bold 34px Georgia, serif', color);
  });
  return canvas;
}

export function downloadShareCard(result, sdk, doc = globalThis.document) {
  if (!sdk.hasOutboundLinksAllowed() || !doc?.body) return false;
  try {
    const canvas = renderShareCardCanvas(result, doc);
    const anchor = doc.createElement('a');
    anchor.href = canvas.toDataURL('image/png');
    anchor.download = `wugang-${result.seed ?? result.routeId}.png`;
    anchor.hidden = true;
    doc.body.append(anchor);
    try { anchor.click(); } finally { anchor.remove(); }
    return true;
  } catch { return false; }
}
