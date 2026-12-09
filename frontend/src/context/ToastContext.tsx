import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { cn } from '../lib/format'

type ToastTone = 'success' | 'error' | 'info'
interface Toast { id: number; message: string; tone: ToastTone }
interface ToastContextValue { push: (message: string, tone?: ToastTone) => void; toast: (message: string, tone?: ToastTone) => void }
const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const push = useCallback((message: string, tone: ToastTone = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((current) => [...current, { id, message, tone }])
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 3600)
  }, [])

  const value = useMemo(() => ({ push, toast: push }), [push])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-[max(88px,calc(env(safe-area-inset-bottom)+88px))] left-1/2 z-[320] flex w-[calc(100%-2rem)] max-w-[400px] -translate-x-1/2 flex-col gap-2 sm:bottom-5">
        {toasts.map((toast) => (
          <div key={toast.id} className={cn('pointer-events-auto flex items-start gap-3 rounded-xl border bg-paper px-4 py-3.5 shadow-xl animate-rise', toast.tone === 'error' ? 'border-danger/20' : toast.tone === 'info' ? 'border-[#c7dbe8]' : 'border-emerald/20')}>
            <span className={cn('mt-0.5', toast.tone === 'error' ? 'text-danger' : toast.tone === 'info' ? 'text-[#225b86]' : 'text-emerald')}>
              {toast.tone === 'error' ? <AlertCircle className="h-4 w-4" /> : toast.tone === 'info' ? <Info className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            </span>
            <p className="flex-1 text-[12px] leading-5 text-ink">{toast.message}</p>
            <button onClick={() => setToasts((current) => current.filter((t) => t.id !== toast.id))} className="text-muted hover:text-ink" aria-label="Dismiss">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside ToastProvider')
  return context
}
