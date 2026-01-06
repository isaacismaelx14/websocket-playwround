import { useEffect, useRef } from 'react'

type RawEntry = {
  id: number
  ts: string
  direction: 'in' | 'out'
  content: string
}

function RawLog({ entries }: { entries: RawEntry[] }) {
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!listRef.current) return
    listRef.current.scrollTop = listRef.current.scrollHeight
  }, [entries])

  if (!entries.length) {
    return <div className="empty">No messages yet</div>
  }

  return (
    <div className="raw-log" ref={listRef}>
      {entries.map((entry) => (
        <div key={entry.id} className="raw-line">
          <span className={`pill ${entry.direction === 'in' ? 'pill-in' : 'pill-out'}`}>
            {entry.direction === 'in' ? 'IN' : 'OUT'}
          </span>
          <span className="timestamp">{entry.ts}</span>
          <code className="raw-text">{entry.content}</code>
        </div>
      ))}
    </div>
  )
}

export default RawLog

