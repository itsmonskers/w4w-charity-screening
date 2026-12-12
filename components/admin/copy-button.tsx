'use client'

import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'

// Moved from admin-dashboard.tsx so every admin screen can use it. `children` replaces the
// visible "Copy" (e.g. "Copy email text"); `label` names what is copied for screen readers.
// `text` can be a function, to build the text at the moment of copying (e.g. a time stamp);
// `className` replaces the small copy style (e.g. "btn-primary"); `disabled` turns it off.
type Props = { text: string | (() => string); label: string; children?: string; className?: string; disabled?: boolean }
export function CopyButton({ text, label, children = 'Copy', className = 'copy-button', disabled = false }: Props) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (copy === 'idle') return
    const timer = window.setTimeout(() => setCopy('idle'), 2000)
    return () => window.clearTimeout(timer)
  }, [copy])
  return <>
    <button type="button" className={className} aria-label={`Copy ${label}`} disabled={disabled} onClick={() => navigator.clipboard.writeText(typeof text === 'function' ? text() : text).then(() => setCopy('copied'), () => setCopy('failed'))}>{copy === 'copied' ? <><Check /> Copied</> : copy === 'failed' ? 'Copy failed' : <><Copy /> {children}</>}</button>
    <span className="sr-only" aria-live="polite">{copy === 'copied' ? `${label} copied` : ''}</span>
  </>
}
