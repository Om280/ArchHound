import { cssVar } from '../theme';

// Export helpers: CSV and PNG (SVG -> canvas), no dependencies.
export function download(name: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    const s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n');
}

export const downloadCSV = (name: string, rows: Record<string, unknown>[]) =>
  download(name, new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8' }));

const SANS = "'Inter Tight Variable'";
const MONO = "'IBM Plex Mono'";

// An SVG drawn through <img> cannot see page fonts, so the self-hosted faces are inlined as data URIs (latin subset only).
let fontCss: Promise<string> | null = null;
function embeddedFonts(): Promise<string> {
  fontCss ??= (async () => {
    const out: string[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const r of Array.from(rules)) {
        if (!(r instanceof CSSFontFaceRule)) continue;
        const fam = r.style.getPropertyValue('font-family').replace(/['"]/g, '').trim();
        if (!/^(Inter Tight|IBM Plex Mono)/.test(fam)) continue;
        const range = r.style.getPropertyValue('unicode-range');
        if (range && !/U\+0000-00FF/i.test(range)) continue;
        const m = /url\(["']?([^"')]+\.woff2)["']?\)/.exec(r.cssText);
        if (!m) continue;
        try {
          const blob = await (await fetch(new URL(m[1], sheet.href ?? location.href))).blob();
          const data = await new Promise<string>((ok) => {
            const fr = new FileReader();
            fr.onload = () => ok(String(fr.result));
            fr.readAsDataURL(blob);
          });
          out.push(`@font-face{font-family:${/\s/.test(fam) ? `'${fam}'` : fam};font-weight:${r.style.getPropertyValue('font-weight') || '400'};font-style:${r.style.getPropertyValue('font-style') || 'normal'};src:url(${data}) format('woff2')}`);
        } catch {
          /* a font that fails to load falls back to the system face */
        }
      }
    }
    return out.join('');
  })();
  return fontCss;
}

/** Serialize the chart SVG inside `box`, resolve CSS variables for the CURRENT theme, draw it on a solid card-coloured canvas with a title + caption, save PNG. */
export async function exportSvgPng(box: HTMLElement, name: string, title: string, caption: string, scale = 2) {
  const svg = box.querySelector<SVGSVGElement>('svg.recharts-surface, svg[data-chart]');
  if (!svg) throw new Error('no chart to export');
  const r = svg.getBoundingClientRect();
  const w = Math.round(r.width);
  const h = Math.round(r.height);
  const bg = cssVar('--ink-900') || '#ffffff';
  const fg = cssVar('--ink-100') || '#12151a';
  const muted = cssVar('--ink-500') || '#666b76';
  await Promise.all([document.fonts.load(`600 14px ${SANS}`), document.fonts.load(`11px ${MONO}`)]).catch(() => undefined);
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', `0 0 ${w} ${h}`);
  clone.setAttribute('style', `font-family:${MONO},ui-monospace,monospace;background:${bg}`);
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = await embeddedFonts();
  clone.insertBefore(style, clone.firstChild);
  let xml = new XMLSerializer().serializeToString(clone);
  xml = xml.replace(/var\((--[\w-]+)\)/g, (_, v) => cssVar(v).replace(/"/g, "'") || muted);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    await new Promise<void>((ok, bad) => {
      img.onload = () => ok();
      img.onerror = () => bad(new Error('svg render failed'));
      img.src = url;
    });
    const head = 48;
    const foot = 36;
    const c = document.createElement('canvas');
    c.width = (w + 32) * scale;
    c.height = (h + head + foot) * scale;
    const g = c.getContext('2d')!;
    g.scale(scale, scale);
    g.fillStyle = bg;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = fg;
    g.font = `600 14px ${SANS}, system-ui, sans-serif`;
    g.fillText(title, 16, 30);
    g.drawImage(img, 16, head, w, h);
    g.fillStyle = muted;
    g.font = `11px ${MONO}, ui-monospace, monospace`;
    g.fillText(caption, 16, h + head + 22);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
    if (!blob) throw new Error('png encode failed');
    download(name, blob);
  } finally {
    URL.revokeObjectURL(url);
  }
}
