export interface OfflineReadOnlyBannerProps {
  readonly reconnecting?: boolean
  readonly onReconnect: () => void
}

export const OfflineReadOnlyBanner = ({ reconnecting = false, onReconnect }: OfflineReadOnlyBannerProps) => (
  <aside className="offline-readonly-banner" role="status" aria-label="离线只读">
    <div><strong>离线只读</strong><p>正在查看此账号上次同步的进度。重新连接后才能答题、领取奖励或修改进度。</p></div>
    <button type="button" className="pressable-button" disabled={reconnecting} onClick={onReconnect}>
      {reconnecting ? '正在连接…' : '重新连接'}
    </button>
  </aside>
)
