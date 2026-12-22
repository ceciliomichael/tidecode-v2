import { Tooltip } from '../ui/components/tooltip/Tooltip'
import styles from './ContextIndicator.module.css'

interface ContextIndicatorProps {
  usedTokens: number
  maxTokens: number
}

const segments = 8

function formatTokens(tokens: number) {
  return tokens < 1000 ? String(tokens) : new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(tokens / 1000) + 'k'
}

export function ContextIndicator({ usedTokens, maxTokens }: ContextIndicatorProps) {
  if (!Number.isFinite(usedTokens) || !Number.isFinite(maxTokens) || maxTokens <= 0 || usedTokens < 0) return null
  const ratio = usedTokens / maxTokens
  const percent = Math.round(ratio * 100)
  const activeSegments = Math.min(segments, Math.ceil(ratio * segments))
  const pressure = ratio >= 0.9 ? 'critical' : ratio >= 0.75 ? 'warning' : 'normal'
  return (
    <Tooltip side="top" align="end" content={(
      <span className={styles.details}>
        <span className={styles.heading}>Context estimate <strong>{percent}%</strong></span>
        <span className={styles.tokens}>{formatTokens(usedTokens)} / {formatTokens(maxTokens)} tokens</span>
      </span>
    )}>
      <span className={styles.indicator} data-context-indicator data-pressure={pressure} role="img"
        aria-label={`Estimated context usage: ${percent}%`}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          {Array.from({ length: segments }, (_, index) => (
            <circle key={index} cx="9" cy="9" r="7.5" pathLength="100" strokeDasharray="8 92"
              transform={`rotate(${-90 + (index * 360 / segments)} 9 9)`}
              className={index < activeSegments ? styles.active : styles.inactive} />
          ))}
        </svg>
      </span>
    </Tooltip>
  )
}
