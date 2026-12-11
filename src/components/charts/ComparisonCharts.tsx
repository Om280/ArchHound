import type { BatchResult } from '../../worker/client';
import { downloadCSV } from '../../lib/export';
import { modeLabel } from '../../lib/format';
import { BarMetric } from './BarMetric';
import { TtcDistribution } from './TtcDistribution';

/** both exports carry a `realism` column (Idealised / Realistic) and the mode in the file name */
export const exportBatchCSV = (b: BatchResult) => {
  const realism = modeLabel(b.config?.realism);
  const tag = realism.toLowerCase();
  downloadCSV(`archhound-trials-${tag}.csv`, b.rows.map((r) => ({ realism, ...r })));
  downloadCSV(`archhound-summary-${tag}.csv`, b.summary.map((s) => ({ realism, ...s, timerInterval: b.timerInterval })));
};

export function ComparisonCharts({ batch }: { batch: BatchResult }) {
  const { summary, trials: n } = batch;
  const realism = !!batch.config?.realism;
  const csv = () => exportBatchCSV(batch);
  const loc = summary.filter((s) => ['nominal', 'archhound', 'ablation'].includes(s.controller));
  const p = { n, realism, onCSV: csv };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-stretch gap-4 lg:grid-cols-2">
      <div className="min-w-0 lg:col-span-2">
        <TtcDistribution rows={batch.rows} summary={summary} n={n} realism={realism} />
      </div>
      <BarMetric {...p} title="Recovery rate" unit="% of blockages cleared" file="recovery-rate" summary={summary} get={(s) => s.recoveryRate * 100} d={1} domainMax={100} />
      <BarMetric {...p} title="Mean time to clear" unit="s" file="mean-time-to-clear" summary={summary} get={(s) => s.ttcMean} d={2} />
      <BarMetric {...p} title="Firings per clear" unit="main shots per cleared blockage" file="firings-per-clear" summary={summary} get={(s) => s.firingsPerClear} d={2} />
      <BarMetric {...p} title="Operating air" unit="Nm³ per blockage, incl. interrogation pulses" file="operating-air" summary={summary} get={(s) => s.airMean} d={3} />
      <BarMetric {...p} title="Calibration air (one-off)" unit="Nm³, commissioning only, not per blockage" file="calibration-air" summary={summary} get={(s) => s.airCalibration} d={3} />
      <BarMetric {...p} title="Localization error" unit="m, first estimate (localizing controllers only)" file="localization-error" summary={loc} get={(s) => s.locErrorMean} d={2} />
    </div>
  );
}
