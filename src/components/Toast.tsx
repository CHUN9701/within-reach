import { useEffect } from 'react'
import { ExternalLink } from 'lucide-react'

interface Props {
  message: string | null
  onDismiss: () => void
  durationMs?: number
}

export default function Toast({ message, onDismiss, durationMs = 2600 }: Props) {
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(onDismiss, durationMs)
    return () => window.clearTimeout(timer)
  }, [message, durationMs, onDismiss])

  if (!message) return null

  return (
    <div
      role="status"
      className="glass-dark fixed bottom-8 left-1/2 z-[60] flex animate-toast-in items-center gap-2.5 px-5 py-3 text-sm font-light shadow-2xl"
    >
      <ExternalLink className="h-4 w-4 text-white/85" strokeWidth={1.75} />
      {message}
    </div>
  )
}
