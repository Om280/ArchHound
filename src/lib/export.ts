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

/** Serialize the chart SVG inside `box`, resolve CSS variables, draw it on a canvas with a title + caption, save PNG. */
export async function exportSvgPng(box: HTMLElement, name: string, title: string, caption: string, scale = 2) {
  const svg = box.querySelector<SVGSVGElement>('svg.recharts-surface, svg[data-chart]');
  if (!svg) throw new Error('no chart to export');
  const r = svg.getBoundingClientRect();
  const w = Math.round(r.width);
  const h = Math.round(r.height);
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', `0 0 ${w} ${h}`);
  clone.setAttribute('style', "font-family:'JetBrains Mono',ui-monospace,monospace");
  let xml = new XMLSerializer().serializeToString(clone);
  const cs = getComputedStyle(document.documentElement);
  xml = xml.replace(/var\((--[\w-]+)\)/g, (_, v) => cs.getPropertyValue(v).trim() || '#888');
  const img = new Image();
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  await new Promise<void>((ok, bad) => {
    img.onload = () => ok();
    img.onerror = () => bad(new Error('svg render failed'));
    img.src = url;
  });
  const head = 44;
  const foot = 30;
  const c = document.createElement('canvas');
  c.width = (w + 32) * scale;
  c.height = (h + head + foot) * scale;
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  g.fillStyle = '#111317';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#e7e9ee';
  g.font = "600 14px 'JetBrains Mono',monospace";
  g.fillText(title, 16, 28);
  g.drawImage(img, 16, head, w, h);
  g.fillStyle = '#5b6270';
  g.font = "11px 'JetBrains Mono',monospace";
  g.fillText(caption, 16, h + head + 18);
  URL.revokeObjectURL(url);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
  if (!blob) throw new Error('png encode failed');
  download(name, blob);
}
