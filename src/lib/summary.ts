import type { BatchResult } from '../worker/client';
import type { ControllerId } from '../sim/types';
import { CONTROLLERS } from '../sim/controllers';
import { fmt, modeLabel, pct, REALISTIC_NOTE } from './format';

export const label = (id: string) => CONTROLLERS.find((c) => c.id === id)?.label.replace(/^[A-E] · /, '') ?? id;
const lower = (s: string) => (s.startsWith('ArchHound') ? s : s.charAt(0).toLowerCase() + s.slice(1));
const TOL = 0.02;

/** relative difference of a vs b (positive = a is lower, i.e. better for time and air) */
const diff = (a: number, b: number) => (b - a) / b;
const phrase = (d: number, better: string, worse: string) => (!Number.isFinite(d) ? null : Math.abs(d) < TOL ? 'about the same' : `${Math.abs(d * 100).toFixed(0)}% ${d > 0 ? better : worse}`);

export interface SummaryModel {
  mode: string;
  head: string;
  lead: string;
  items: { id: ControllerId; text: string }[];
  /** where a baseline matched or beat ArchHound on median time or operating air */
  verdict: string;
  realNote?: string;
}

/** Plain-language summary built only from the measured numbers. Says so when a baseline wins or ties. */
export function summaryModel(b: BatchResult, presetName: string): SummaryModel {
  const real = !!b.config?.realism;
  const mode = modeLabel(real);
  const realNote = real ? REALISTIC_NOTE : undefined;
  const head = `${mode} mode, ${presetName} preset, ${b.trials} seeded trials per controller, reduced-order model.`;
  const a = b.summary.find((s) => s.controller === 'archhound');
  if (!a) return { mode, head, lead: 'ArchHound was not included in this batch, so there is nothing to compare it against.', items: [], verdict: '', realNote };
  const lead = `ArchHound cleared ${pct(a.recoveryRate)} of blockages with a median time to clear of ${fmt(a.ttcMedian)} s, using ${fmt(a.airMean, 2)} Nm³ of operating air per blockage, plus a one-off ${fmt(a.airCalibration, 1)} Nm³ calibration.`;
  const items: SummaryModel['items'] = [];
  const notWins: string[] = [];
  for (const s of b.summary) {
    if (s.controller === 'archhound') continue;
    const dt = diff(a.ttcMedian, s.ttcMedian);
    const da = diff(a.airMean, s.airMean);
    const t = phrase(dt, 'faster', 'slower');
    const air = phrase(da, 'less operating air', 'more operating air');
    const rec = pct(a.recoveryRate) === pct(s.recoveryRate) ? `both cleared ${pct(a.recoveryRate)}` : `it cleared ${pct(s.recoveryRate)} against ${pct(a.recoveryRate)}`;
    const name = label(s.controller);
    items.push({
      id: s.controller,
      text: `Against ${lower(name)} (median ${fmt(s.ttcMedian)} s, ${fmt(s.airMean, 2)} Nm³): ArchHound was ${t === 'about the same' ? 'about the same speed' : (t ?? 'not comparable on speed')}, with ${air === 'about the same' ? 'about the same operating air' : (air ?? 'no air comparison')}; ${rec}.`,
    });
    const bits: string[] = [];
    if (dt < -TOL) bits.push('was faster on median time');
    else if (Number.isFinite(dt) && Math.abs(dt) < TOL) bits.push('matched it on median time');
    if (da < -TOL) bits.push('used less operating air');
    else if (Number.isFinite(da) && Math.abs(da) < TOL) bits.push('matched it on operating air');
    if (bits.length) notWins.push(`${name} ${bits.join(' and ')}`);
  }
  const verdict = notWins.length ? `Where ArchHound does not win in this batch: ${notWins.join('; ')}.` : 'In this batch no baseline matched or beat ArchHound on median time or operating air.';
  return { mode, head, lead, items, verdict, realNote };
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
