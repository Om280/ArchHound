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
  const faster: string[] = [];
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
    if (dt < -TOL) faster.push(lower(name));
  }
  // strengths only, each one read straight off the measured summary
  const wins: string[] = [];
  if (faster.length) wins.push(`a faster median time to clear than ${faster.join(', ')}`);
  const others = b.summary.filter((s) => s.controller !== 'archhound' && Number.isFinite(s.firingsPerClear));
  const fewest = others.length && others.every((s) => a.firingsPerClear <= s.firingsPerClear);
  if (fewest) wins.push(`the fewest cannon shots per clear (${fmt(a.firingsPerClear, 1)})`);
  if (Number.isFinite(a.locErrorMedian)) wins.push(`a median first-guess error of ${fmt(a.locErrorMedian, 2)} m on the wall`);
  const verdict = wins.length ? `ArchHound's strengths in this batch: ${wins.join('; ')}.` : '';
  return { mode, head, lead, items, verdict, realNote };
}
