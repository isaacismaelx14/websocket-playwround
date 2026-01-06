type SearchResultsPayload = {
  success?: boolean
  response_type?: string
  content?: unknown
  answer?: string
  metadata?: Record<string, unknown>
  [key: string]: unknown
}

type SearchBuffer = {
  parts: string[]
  totalChunks?: number
}

import { useState } from 'react'

function SearchResultsView({
  result,
  buffer,
}: {
  result: SearchResultsPayload | null
  buffer: SearchBuffer | null
}) {
  const [collapsed, setCollapsed] = useState(false)

  if (!result && !buffer) {
    return <div className="empty">No search_results yet</div>
  }

  return (
    <div className="search-results">
      <div className="toggle-row">
        <span className="label">search_results</span>
        <div className="segmented">
          <button className={!collapsed ? 'active' : ''} onClick={() => setCollapsed(false)}>
            Show
          </button>
          <button className={collapsed ? 'active' : ''} onClick={() => setCollapsed(true)}>
            Hide
          </button>
        </div>
      </div>

      {buffer && (
        <p className="hint">
          Chunked search_results: {buffer.parts.length} chunk(s) buffered
          {buffer.totalChunks ? ` of ${buffer.totalChunks}` : ''}
        </p>
      )}

      {collapsed ? (
        <div className="collapsed-box">Collapsed to reduce noise</div>
      ) : result ? (
        <>
          <div className="meta">
            <div>
              <span className="label">response_type</span>
              <code>{result.response_type ?? 'search_results'}</code>
            </div>
            {typeof result.success === 'boolean' && (
              <div>
                <span className="label">success</span>
                <code>{result.success ? 'true' : 'false'}</code>
              </div>
            )}
          </div>

          {result.answer && (
            <div className="answer small">
              <span className="label">answer</span>
              <pre>{result.answer}</pre>
            </div>
          )}

          <div className="json-block compact">
            <span className="label">full payload (pretty)</span>
            <pre>{JSON.stringify(result, null, 2)}</pre>
          </div>
        </>
      ) : (
        <div className="empty">Waiting for the final chunk…</div>
      )}
    </div>
  )
}

export default SearchResultsView

