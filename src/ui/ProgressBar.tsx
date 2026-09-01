export interface ProgressBarProps { readonly label: string; readonly value: number; readonly total: number }

export const ProgressBar = ({ label, value, total }: ProgressBarProps) => {
  const max = Math.max(0, Number.isFinite(total) ? total : 0)
  const now = max === 0 ? 0 : Math.min(max, Math.max(0, Number.isFinite(value) ? value : 0))
  const percent = max === 0 ? 0 : (now / max) * 100
  return <div className="progress-bar" data-component="progress-bar">
    <span className="progress-bar__label">{label}</span>
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={now} className="progress-bar__track">
      <span className="progress-bar__fill" style={{ width: `${percent}%` }} />
    </div>
  </div>
}
