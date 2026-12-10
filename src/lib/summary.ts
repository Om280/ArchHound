import type { BatchResult } from '../worker/client';
import type { Summary } from '../sim/batch';
import { CONTROLLERS } from '../sim/controllers';
import { fmt, pct } from './format';

export const label = (id: string) => CONTROLLERS.find((c) => c.id === id)?.label.replace(/^[A-E] · /, '') ?? id;
const lower = (s: string) => (s.startsWith('ArchHound') ? s : s.charAt(0).toLowerCase() + s.slice(1));

/** relative difference of a vs b as a sentence fragment; `lowerIsBetter` picks the wording */
function rel(a: number, b: number, better: string, worse: string) {
  const d = (b - a) / b;
  if (!Number.isFinite(d)) return null;
  if (Math.abs(d) < 0.02) return 'about the same';
  return `${Math.abs(d * 100).toFixed(0)}% ${d > 0 ? better : worse}`;
}

export function summaryParagraphs(b: BatchResult, presetName: string): string[] {
  const get = (id: string) => b.summary.find((s: Summary) => s.controller === id);
  const a = get('archhound');
  const head = `${presetName} preset, ${b.trials} seeded trials per controller (reduced-order model).`;
  if (!a) return [head, 'ArchHound was not included in this batch, so there is nothing to compare it against.'];
  const out = [
    `${head} ArchHound cleared ${pct(a.recoveryRate)} of blockages with a median time to clear of ${fmt(a.ttcMedian)} s, using ${fmt(a.airMean, 2)} Nm³ of operating air per blockage (plus a one-off ${fmt(a.airCalibration, 1)} Nm³ calibration).`,
  ];
  for (const s of b.summary) {
    if (s.controller === 'archhound') continue;
    const t = rel(a.ttcMedian, s.ttcMedian, 'faster', 'slower');
    const air = rel(a.airMean, s.airMean, 'less operating air', 'more operating air');
    const rec =
      pct(a.recoveryRate) === pct(s.recoveryRate)
        ? `both cleared ${pct(a.recoveryRate)}`
        : `it cleared ${pct(s.recoveryRate)} against ArchHound's ${pct(a.recoveryRate)}`;
    const win = a.ttcMedian > s.ttcMedian * 1.02 ? ` ${label(s.controller)} was faster on time to clear.` : '';
    out.push(
      `Against ${lower(label(s.controller))} (median ${fmt(s.ttcMedian)} s, ${fmt(s.airMean, 2)} Nm³): ArchHound was ${t ? (t === 'about the same' ? 'about the same speed' : t) : 'not comparable on speed'}, with ${air === 'about the same' ? 'about the same operating air' : (air ?? 'no air comparison')}; ${rec}.${win}`,
    );
  }
  return out;
}

/** verdict for the failure preset, built from the measured numbers only */
export function failureVerdict(b: BatchResult): string {
  const a = b.summary.find((s) => s.controller === 'archhound');
  const f = b.summary.find((s) => s.controller === 'fireAll');
  if (!a || !f) return '';
  const d = (a.ttcMedian - f.ttcMedian) / f.ttcMedian;
  const air = a.airMean < f.airMean ? 'less' : 'more';
  if (d > 0.02)
    return `Measured: detect-then-fire-all cleared faster (median ${fmt(f.ttcMedian)} s against ${fmt(a.ttcMedian)} s for ArchHound, ${(d * 100).toFixed(0)}% slower), while ArchHound used ${air} operating air (${fmt(a.airMean, 2)} against ${fmt(f.airMean, 2)} Nm³). The expected loss shows up in the numbers.`;
  return `Measured: the expected loss does not show up here. ArchHound's median time to clear was ${fmt(a.ttcMedian)} s against ${fmt(f.ttcMedian)} s for detect-then-fire-all, with ${fmt(a.airMean, 2)} against ${fmt(f.airMean, 2)} Nm³ of operating air (${air} than fire-all). Recovery: ${pct(a.recoveryRate)} against ${pct(f.recoveryRate)}.`;
}
