import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle, Info, X } from 'lucide-react'

type ToastVariant = 'success' | 'error' | 'warning' | 'info'

interface ToastItem {
  id: string
  message: string
  variant: ToastVariant
}

interface ToastContextType {
  success: (message: string) => void
  error: (message: string) => void
  warning: (message: string) => void
  info: (message: string) => void
}

const ToastContext = createContext<ToastContextType | undefined>(undefined)

const variantStyles: Record<ToastVariant, string> = {
  success: 'bg-primary-600 text-white',
  error: 'bg-red-600 text-white',
  warning: 'bg-amber-600 text-white',
  info: 'bg-primary-600 text-white',
}

const variantIcons: Record<ToastVariant, typeof CheckCircle> = {
  success: CheckCircle,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const push = useCallback(
    (message: string, variant: ToastVariant) => {
      const id = crypto.randomUUID()
      setToasts((prev) => [...prev.slice(-4), { id, message, variant }])
      setTimeout(() => dismiss(id), variant === 'error' ? 5000 : 3200)
    },
    [dismiss],
  )

  const value: ToastContextType = {
    success: useCallback((m: string) => push(m, 'success'), [push]),
    error: useCallback((m: string) => push(m, 'error'), [push]),
    warning: useCallback((m: string) => push(m, 'warning'), [push]),
    info: useCallback((m: string) => push(m, 'info'), [push]),
  }

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 max-w-md pointer-events-none"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const Icon = variantIcons[t.variant]
          return (
            <div
              key={t.id}
              role="alert"
              className={`pointer-events-auto px-4 py-3 rounded-xl shadow-lg flex items-center gap-2.5 text-sm font-medium ${variantStyles[t.variant]}`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="flex-1">{t.message}</span>
              <button
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss"
                className="opacity-80 hover:opacity-100 p-0.5 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextType {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
