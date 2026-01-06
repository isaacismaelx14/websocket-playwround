import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

function TextStreamView({ text }: { text: string }) {
  const [mode, setMode] = useState<'rendered' | 'raw'>('rendered')

  if (!text) {
    return <div className="empty">No text messages yet</div>
  }

  return (
    <div className="text-stream">
      <div className="toggle-row">
        <span className="label">assembled text</span>
        <div className="segmented">
          <button
            className={mode === 'rendered' ? 'active' : ''}
            onClick={() => setMode('rendered')}
          >
            Rendered
          </button>
          <button className={mode === 'raw' ? 'active' : ''} onClick={() => setMode('raw')}>
            Raw markdown
          </button>
        </div>
      </div>
      {mode === 'rendered' ? (
        <div className="markdown">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
        </div>
      ) : (
        <pre className="raw-markdown">{text}</pre>
      )}
    </div>
  )
}

export default TextStreamView

