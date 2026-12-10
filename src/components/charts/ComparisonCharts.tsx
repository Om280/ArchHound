import type { BatchResult } from '../../worker/client';
import { downloadCSV } from '../../lib/export';
import { BarMetric } from './BarMetric';
import { TtcDistribution } from './TtcDistribution';

export const exportBatchCSV = (b: BatchResult) => {
  downloadCSV('archhound-trials.csv', b.rows.map((r) => ({ ...r })));
  downloadCSV('archhound-summary.csv', b.summary.map((s) => ({ ...s, timerInterval: b.timerInterval })));
};

export function ComparisonCharts({ batch }: { batch: BatchResult }) {
  const { summary, trials: n } = batch;
  const csv = () => exportBatchCSV(batch);
  const loc = summary.filter((s) => ['nominal', 'archhound', 'ablation'].includes(s.controller));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
      <div className="min-w-0 lg:col-span-2">
        <TtcDistribution rows={batch.rows} summary={summary} n={n} />
      </div>
      <BarMetric title="Recovery rate" unit="% of blockages cleared" file="recovery-rate" n={n} summary={summary} get={(s) => s.recoveryRate * 100} d={1} domainMax={100} onCSV={csv} />
      <BarMetric title="Mean time to clear" unit="s" file="mean-time-to-clear" n={n} summary={summary} get={(s) => s.ttcMean} d={2} onCSV={csv} />
      <BarMetric title="Firings per clear" unit="main shots per cleared blockage" file="firings-per-clear" n={n} summary={summary} get={(s) => s.firingsPerClear} d={2} onCSV={csv} />
      <BarMetric title="Operating air" unit="Nm³ per blockage, incl. interrogation pulses" file="operating-air" n={n} summary={summary} get={(s) => s.airMean} d={3} onCSV={csv} />
      <BarMetric title="Calibration air (one-off)" unit="Nm³, commissioning only, not per blockage" file="calibration-air" n={n} summary={summary} get={(s) => s.airCalibration} d={3} onCSV={csv} />
      <BarMetric title="Localization error" unit="m, first estimate (localizing controllers only)" file="localization-error" n={n} summary={loc} get={(s) => s.locErrorMean} d={2} onCSV={csv} />
    </div>
  );
}
