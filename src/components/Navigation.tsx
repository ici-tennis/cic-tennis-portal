import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { isManager, isStaff, getInitials, cn } from '../lib/utils'
import { useChatConversations, useRealtimeSync } from '../hooks/useApiData'
import { LanguageSwitcher } from './LanguageSwitcher'
import { NotificationCenter } from './NotificationCenter'
import { CommandPalette } from './CommandPalette'
import { VIPBadge } from './VIPBadge'
import {
  LayoutDashboard, Users, GraduationCap, Building2, Calendar,
  BookOpen, Trophy, Medal, CreditCard, BarChart3, MessageSquare,
  UserCog, Settings, FlaskConical, Menu, X, LogOut, Sun, Moon, Wrench, Shield,
} from 'lucide-react'

function CourtLogo({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 'w-8 h-8' : 'w-10 h-10'
  return (
    <div className={`${dim} rounded-lg bg-[#0d0c0a] border border-primary-500/60 flex items-center justify-center shrink-0`}>
      <img src="/brand/gold-sign.png" alt="" className="w-[70%] h-[70%] object-contain" />
    </div>
  )
}

export function Navigation({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  const { user, signOut } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { data: conversations = [] } = useChatConversations()
  useRealtimeSync()

  if (!user) return <>{children}</>

  const totalUnreadChat = conversations.reduce((acc, c) => acc + (c.unreadCount || 0), 0)

  const staff = isStaff(user.role)
  const mgr = isManager(user.role)

  const navSections = [
    {
      label: t('nav.sections.overview'),
      items: [
        { to: '/', icon: LayoutDashboard, label: t('nav.dashboard') },
        { to: '/calendar', icon: Calendar, label: t('nav.calendar') },
        { to: '/chat', icon: MessageSquare, label: t('nav.chat'), badge: totalUnreadChat },
      ],
    },
    {
      label: t('nav.sections.academy'),
      items: [
        ...(staff ? [{ to: '/players', icon: Users, label: t('nav.players') }] : []),
        ...(staff ? [{ to: '/coaches', icon: GraduationCap, label: t('nav.coaches') }] : []),
        { to: '/courses', icon: BookOpen, label: t('nav.courses') },
      ],
    },
    {
      label: t('nav.sections.club'),
      items: [
        ...(mgr ? [{ to: '/clubs', icon: Building2, label: t('nav.clubs') }] : []),
        { to: '/events', icon: Trophy, label: t('nav.events') },
        { to: '/ladder', icon: Medal, label: t('nav.ladder') },
        { to: '/teams', icon: Shield, label: t('nav.teams') },
        { to: '/stringing', icon: Wrench, label: t('nav.stringing') },
      ],
    },
    {
      label: t('nav.sections.admin'),
      items: [
        { to: '/billing', icon: CreditCard, label: t('nav.billing') },
        ...(mgr ? [{ to: '/reports', icon: BarChart3, label: t('nav.reports') }] : []),
        ...(mgr ? [{ to: '/users', icon: UserCog, label: t('nav.userManagement') }] : []),
        { to: '/settings', icon: Settings, label: t('nav.settings') },
        ...(user.role === 'beta_tester' ? [{ to: '/beta-guide', icon: FlaskConical, label: t('nav.betaGuide') }] : []),
      ],
    },
  ].filter((sec) => sec.items.length > 0)

  const handleSignOut = async () => {
    await signOut()
    navigate('/auth')
  }

  return (
    <div className="flex min-h-screen">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-[var(--color-surface)] border-r border-[var(--color-border)] fixed h-full z-30">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-[var(--color-border)]">
          <CourtLogo />
          <div>
            <h1 className="text-sm font-bold text-[var(--color-text-primary)]">CIC Tennis Portal</h1>
            <p className="text-[10px] text-[var(--color-text-tertiary)]">Tennis Academy</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
          {navSections.map((section) => (
            <div key={section.label} className="space-y-1">
              <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-tertiary)]">
                {section.label}
              </p>
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) => cn(
                    'flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-primary-50/90 text-primary-700 font-semibold dark:bg-primary-500/15 dark:text-primary-400'
                      : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]',
                  )}
                >
                  <item.icon className="w-[18px] h-[18px] flex-shrink-0" />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-primary-600 text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="border-t border-[var(--color-border)] p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-9 h-9 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-700 dark:text-primary-400 font-semibold text-sm overflow-hidden">
              {user.avatar_url ? (
                <img src={user.avatar_url} alt={user.full_name} className="w-full h-full object-cover" />
              ) : (
                getInitials(user.full_name)
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">{user.full_name}</p>
              <p className="text-xs text-[var(--color-text-tertiary)] capitalize">{user.role}</p>
            </div>
            <VIPBadge tier={user.vip_tier} />
          </div>
          <button
            onClick={handleSignOut}
            className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            {t('auth.logout')}
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-30 bg-[var(--color-surface)] border-b border-[var(--color-border)]">
        <div className="flex items-center justify-between px-4 py-3">
          <button onClick={() => setSidebarOpen(true)} className="p-2 rounded-lg hover:bg-[var(--color-surface-secondary)]" aria-label="Menu">
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <CourtLogo size="sm" />
            <span className="font-bold text-sm">Tennis Portal</span>
          </div>
          <div className="flex items-center gap-1">
            <CommandPalette />
            <button
              onClick={toggleTheme}
              role="switch"
              aria-checked={theme === 'dark'}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="p-2 rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-tertiary)] transition-colors"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <NotificationCenter />
          </div>
        </div>
      </div>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-72 h-full bg-[var(--color-surface)] flex flex-col overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-border)]">
              <div className="flex items-center gap-3">
                <CourtLogo size="sm" />
                <span className="font-bold text-sm">Tennis Portal</span>
              </div>
              <button onClick={() => setSidebarOpen(false)} className="p-1.5 rounded-lg hover:bg-[var(--color-surface-secondary)]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-4 space-y-4">
              {navSections.map((section) => (
                <div key={section.label} className="space-y-1">
                  <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-tertiary)]">
                    {section.label}
                  </p>
                  {section.items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) => cn(
                        'flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-primary-50/90 text-primary-700 font-semibold dark:bg-primary-500/15 dark:text-primary-400'
                          : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]',
                      )}
                    >
                      <item.icon className="w-[18px] h-[18px]" />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge && item.badge > 0 ? (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-primary-600 text-white">
                          {item.badge}
                        </span>
                      ) : null}
                    </NavLink>
                  ))}
                </div>
              ))}
            </nav>

            <div className="border-t border-[var(--color-border)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-700 dark:text-primary-400 font-semibold text-xs overflow-hidden shrink-0">
                    {user.avatar_url ? (
                      <img src={user.avatar_url} alt={user.full_name} className="w-full h-full object-cover" />
                    ) : (
                      getInitials(user.full_name)
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{user.full_name}</p>
                    <p className="text-[10px] text-[var(--color-text-tertiary)] capitalize">{user.role}</p>
                  </div>
                </div>
                <LanguageSwitcher />
              </div>
              <button onClick={handleSignOut} className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/10">
                <LogOut className="w-4 h-4" />
                {t('auth.logout')}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 lg:ml-64">
        {/* Desktop Top Bar */}
        <header className="hidden lg:flex items-center justify-between gap-3 px-6 py-3 bg-[var(--color-surface)]/85 backdrop-blur-md border-b border-[var(--color-border)] sticky top-0 z-20">
          <CommandPalette />
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <button
              onClick={toggleTheme}
              role="switch"
              aria-checked={theme === 'dark'}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="p-2 rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-tertiary)] transition-colors"
            >
              {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            </button>
            <NotificationCenter />
          </div>
        </header>

        <div className="p-4 lg:p-6 mt-14 lg:mt-0">
          {children}
        </div>
      </main>
    </div>
  )
}
