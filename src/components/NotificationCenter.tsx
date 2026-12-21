import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, Check, CheckCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNotifications, useNotificationMutations } from '../hooks/useApiData'

export function NotificationCenter() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const { data: notifications = [] } = useNotifications()
  const { markRead, markAllRead } = useNotificationMutations()
  const ref = useRef<HTMLDivElement>(null)

  const unreadCount = notifications.filter((n) => !n.read).length

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        aria-label={t('notifications.title')}
        className="relative p-2 rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-tertiary)] transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 w-4.5 h-4.5 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-border)]">
            <h3 className="font-semibold text-sm">{t('notifications.title')}</h3>
            {unreadCount > 0 && (
              <button
                onClick={() => markAllRead.mutate()}
                className="text-xs text-primary-600 hover:text-primary-700 flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {t('notifications.markAllRead')}
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="p-4 text-center text-sm text-[var(--color-text-tertiary)]">
                {t('notifications.noNotifications')}
              </p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  onClick={() => {
                    if (!n.read) markRead.mutate(n.id)
                    if (n.link) {
                      nav(n.link)
                      setOpen(false)
                    }
                  }}
                  className={`w-full text-left px-4 py-3 border-b border-[var(--color-border)] hover:bg-[var(--color-surface-secondary)] transition-colors ${!n.read ? 'bg-primary-50 dark:bg-primary-900/10' : ''}`}
                >
                  <div className="flex items-start gap-2">
                    {!n.read && <div className="w-2 h-2 mt-1.5 rounded-full bg-primary-500 flex-shrink-0" />}
                    <div className={!n.read ? '' : 'ml-4'}>
                      <p className="text-sm font-medium text-[var(--color-text-primary)]">{n.title}</p>
                      <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">{n.message}</p>
                      <p className="text-[10px] text-[var(--color-text-tertiary)] mt-1">
                        {new Date(n.created_at).toLocaleDateString('nl-NL')}
                      </p>
                    </div>
                    {n.read && <Check className="w-3.5 h-3.5 text-primary-500 flex-shrink-0 ml-auto" />}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
