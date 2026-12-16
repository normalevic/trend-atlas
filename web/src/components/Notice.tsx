import type { ReactNode } from 'react'
import { Close, Info, Warning } from './icons.tsx'

type Props = { tone: 'warning' | 'info'; onClose: () => void; children: ReactNode }

export function Notice({ tone, onClose, children }: Props) {
  return (
    <div className={'notice ' + tone}>
      <div className="wrap notice-row">
        {tone === 'warning' ? <Warning /> : <Info />}
        <p>{children}</p>
        <button className="notice-close" type="button" onClick={onClose} aria-label="Close notice">
          <Close />
        </button>
      </div>
    </div>
  )
}
