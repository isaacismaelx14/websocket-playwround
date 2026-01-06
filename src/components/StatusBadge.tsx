type Status = 'disconnected' | 'connecting' | 'open' | 'error'

const colorByStatus: Record<Status, string> = {
  disconnected: 'var(--gray-500)',
  connecting: 'var(--amber-500)',
  open: 'var(--green-500)',
  error: 'var(--red-500)',
}

const labelByStatus: Record<Status, string> = {
  disconnected: 'Disconnected',
  connecting: 'Connecting',
  open: 'Connected',
  error: 'Error',
}

function StatusBadge({ status }: { status: Status }) {
  const color = colorByStatus[status]
  return (
    <span className="status-badge" style={{ color }}>
      <span className="dot" style={{ backgroundColor: color }} />
      {labelByStatus[status]}
    </span>
  )
}

export default StatusBadge

