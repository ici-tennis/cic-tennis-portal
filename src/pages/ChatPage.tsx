import { useState, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { Button, Input, Badge, Dialog } from '../components/ui'
import { formatDate, formatTime, getInitials, isManager, isStaff } from '../lib/utils'
import {
  Send, Search, Plus, Users, QrCode, ArrowLeft, X, MessageSquare,
  Settings, Camera, ScanLine, CheckCircle2,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import {
  useChatConversations,
  useChatDirectory,
  useChatMessages,
  useChatMutations,
  useCheckinMutations,
  useCheckins,
  type ApiChatConversation,
  type CheckinRecord,
} from '../hooks/useApiData'

type Tab = 'chat' | 'checkin' | 'groups'

export default function ChatPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()

  const staff = isStaff(user?.role ?? '')
  const manager = isManager(user?.role ?? '')

  const { data: conversations = [] } = useChatConversations()
  const { data: directory = [] } = useChatDirectory()
  const { sendMessage, markConversationRead, createConversation, updateGroup, deleteGroup } = useChatMutations()
  const { data: checkinHistory = [] } = useCheckins(staff)
  const { recordCheckin, clearCheckins } = useCheckinMutations()

  const [tab, setTab] = useState<Tab>('chat')
  const [selectedConversation, setSelectedConversation] = useState<string | null>(null)
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [newMessage, setNewMessage] = useState('')
  const [showNewChat, setShowNewChat] = useState(false)
  const [newChatSearch, setNewChatSearch] = useState('')

  const [showCreateGroup, setShowCreateGroup] = useState(false)
  const [editingGroup, setEditingGroup] = useState<ApiChatConversation | null>(null)
  const [groupName, setGroupName] = useState('')
  const [groupMembers, setGroupMembers] = useState<string[]>([])

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const [lastCheckin, setLastCheckin] = useState<CheckinRecord | null>(null)
  const [isScanning, setIsScanning] = useState(false)
  const html5QrScannerRef = useRef<import('html5-qrcode').Html5Qrcode | null>(null)
  const [showCheckinLog, setShowCheckinLog] = useState(false)

  const { data: messages = [] } = useChatMessages(selectedConversation)

  useEffect(() => {
    if (!selectedConversation && conversations.length > 0) {
      setSelectedConversation(conversations[0].id)
    }
  }, [conversations, selectedConversation])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, selectedConversation])

  useEffect(() => {
    return () => {
      html5QrScannerRef.current?.stop().catch(() => {})
    }
  }, [])

  const getConversationDisplayName = (conv: ApiChatConversation) => {
    if (conv.type === 'group') return conv.name || 'Groep'
    const other = conv.participants.find((p) => p.id !== user?.id)
    return other?.full_name || conv.name || 'Direct chat'
  }

  const conversation = conversations.find((c) => c.id === selectedConversation)
  const groupConversations = conversations.filter((c) => c.type === 'group')

  const filteredConversations = conversations.filter((c) =>
    getConversationDisplayName(c).toLowerCase().includes(search.toLowerCase()),
  )

  const selectConversation = (conv: ApiChatConversation) => {
    setSelectedConversation(conv.id)
    setMobileThreadOpen(true)
    if (conv.unreadCount > 0) {
      markConversationRead.mutate(conv.id)
    }
  }

  const handleSend = async () => {
    if (!newMessage.trim() || !selectedConversation) return
    const text = newMessage.trim()
    setNewMessage('')
    try {
      await sendMessage.mutateAsync({ conversation_id: selectedConversation, content: text })
    } catch (err: any) {
      toast.error(err.message || 'Bericht versturen mislukt')
    }
  }

  const handleQrDecoded = async (decodedText: string) => {
    try {
      const record = await recordCheckin.mutateAsync(decodedText)
      setLastCheckin(record)
      toast.success(
        record.booking_completed
          ? `${record.user_name || 'Speler'} ingecheckt & les afgetekend!`
          : t('chat.checkinSuccess', 'Check-in succesvol!'),
      )
    } catch (err: any) {
      toast.error(err.message || 'Check-in mislukt')
    }
  }

  const [checkinQRValue] = useState(
    () => `cic-tennis://checkin/${user?.id ?? 'demo'}/${new Date().toISOString()}`,
  )

  return (
    <div className="h-[calc(100vh-6rem)] flex flex-col">
      {/* Tab bar */}
      <div className="flex gap-1 bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-1.5 mb-4">
        <button
          onClick={() => setTab('chat')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === 'chat' ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-400' : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]'}`}
        >
          <MessageSquare className="w-4 h-4" /> {t('chat.title')}
        </button>
        <button
          onClick={() => setTab('checkin')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === 'checkin' ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-400' : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]'}`}
        >
          <QrCode className="w-4 h-4" /> {t('chat.qrCheckin')}
        </button>
        {staff && (
          <button
            onClick={() => setTab('groups')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === 'groups' ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-400' : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]'}`}
          >
            <Users className="w-4 h-4" /> {t('chat.groups')}
          </button>
        )}
      </div>

      {/* Chat Tab */}
      {tab === 'chat' && (
        <div className="flex flex-1 min-h-0 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden">
          {/* Conversations Sidebar */}
          <div className={`w-full md:w-80 border-r border-[var(--color-border)] flex-col ${mobileThreadOpen ? 'hidden md:flex' : 'flex'}`}>
            <div className="p-3 border-b border-[var(--color-border)]">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)] w-4 h-4" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('chat.searchConversations')}
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--color-surface-secondary)] border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <button
                  onClick={() => { setNewChatSearch(''); setShowNewChat(true) }}
                  title={t('chat.newConversation')}
                  className="p-2 rounded-lg hover:bg-[var(--color-surface-secondary)] text-[var(--color-text-secondary)]"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {filteredConversations.length === 0 ? (
                <p className="p-6 text-center text-sm text-[var(--color-text-tertiary)]">
                  {t('common.noResults')}
                </p>
              ) : (
                filteredConversations.map((conv) => {
                  const name = getConversationDisplayName(conv)
                  const lastText = conv.lastMessage?.content || ''
                  const lastTime = conv.lastMessage?.created_at || conv.created_at
                  return (
                    <button
                      key={conv.id}
                      onClick={() => selectConversation(conv)}
                      className={`w-full flex items-center gap-3 p-3 text-left hover:bg-[var(--color-surface-secondary)] transition-colors ${selectedConversation === conv.id ? 'bg-[var(--color-surface-secondary)]' : ''}`}
                    >
                      <div className="w-10 h-10 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-sm font-bold text-primary-700 dark:text-primary-400 shrink-0">
                        {conv.type === 'group' ? <Users className="w-5 h-5" /> : getInitials(name)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium truncate">{name}</span>
                          <span className="text-xs text-[var(--color-text-tertiary)] shrink-0">
                            {formatTime(new Date(lastTime))}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--color-text-tertiary)] truncate">{lastText}</p>
                      </div>
                      {conv.unreadCount > 0 && (
                        <span className="w-5 h-5 rounded-full bg-primary-600 text-white text-xs flex items-center justify-center shrink-0">
                          {conv.unreadCount}
                        </span>
                      )}
                    </button>
                  )
                })
              )}
            </div>
          </div>

          {/* Messages area */}
          <div className={`flex-1 flex-col min-w-0 ${mobileThreadOpen ? 'flex' : 'hidden md:flex'}`}>
            {conversation ? (
              <>
                <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-border)]">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      onClick={() => setMobileThreadOpen(false)}
                      className="md:hidden p-1.5 rounded-lg hover:bg-[var(--color-surface-secondary)]"
                      aria-label={t('common.back')}
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div className="w-9 h-9 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-sm font-bold text-primary-700 dark:text-primary-400 shrink-0">
                      {conversation.type === 'group' ? (
                        <Users className="w-4 h-4" />
                      ) : (
                        getInitials(getConversationDisplayName(conversation))
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold truncate">{getConversationDisplayName(conversation)}</h3>
                      <p className="text-xs text-[var(--color-text-tertiary)] truncate">
                        {conversation.participants.map((p) => p.full_name).join(', ')}
                      </p>
                    </div>
                  </div>
                  <Badge variant={conversation.type === 'group' ? 'info' : 'default'}>
                    {conversation.participants.length} {t('chat.members')}
                  </Badge>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {messages.map((msg) => {
                    const isOwn = msg.sender_id === user?.id
                    return (
                      <div key={msg.id} className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}>
                        <div className="max-w-[75%]">
                          {!isOwn && conversation.type === 'group' && (
                            <span className="text-xs font-medium text-primary-600 ml-1">
                              {msg.sender_name || 'Lid'}
                            </span>
                          )}
                          <div className={`rounded-2xl px-4 py-2 ${isOwn ? 'bg-primary-600 text-white rounded-br-md' : 'bg-[var(--color-surface-secondary)] rounded-bl-md'}`}>
                            <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                          </div>
                          <p className={`text-xs text-[var(--color-text-tertiary)] mt-1 ${isOwn ? 'text-right' : ''}`}>
                            {formatTime(new Date(msg.created_at))}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                  <div ref={messagesEndRef} />
                </div>

                <div className="px-4 py-3 border-t border-[var(--color-border)]">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                      placeholder={t('chat.typeMessage')}
                      className="flex-1 px-4 py-2 rounded-full bg-[var(--color-surface-secondary)] border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                    <button
                      onClick={handleSend}
                      disabled={sendMessage.isPending || !newMessage.trim()}
                      className="p-2.5 rounded-full bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50 transition-colors"
                      aria-label={t('common.send')}
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-[var(--color-text-tertiary)]">
                <div className="text-center">
                  <MessageSquare className="w-12 h-12 mx-auto mb-2 opacity-50" />
                  <p>{t('chat.selectConversation')}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* QR Check-in Tab */}
      {tab === 'checkin' && (
        <div className="flex-1 bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 overflow-y-auto">
          <div className="max-w-lg mx-auto text-center space-y-6">
            <h2 className="text-xl font-bold">{t('chat.qrCheckin')}</h2>
            <p className="text-[var(--color-text-secondary)]">{t('chat.qrCheckinDescription')}</p>

            <div className="bg-white p-6 rounded-xl inline-block border border-[var(--color-border)]">
              <QRCodeSVG value={checkinQRValue} size={200} level="H" includeMargin />
            </div>
            <div className="bg-[var(--color-surface-secondary)] rounded-lg p-4">
              <p className="text-sm font-medium">{user?.full_name}</p>
              <p className="text-xs text-[var(--color-text-tertiary)]">{formatDate(new Date())}</p>
            </div>
            <p className="text-xs text-[var(--color-text-tertiary)]">{t('chat.qrValidFor')}</p>

            {staff && (
              <div className="border-t border-[var(--color-border)] pt-6 space-y-4">
                <h3 className="text-lg font-semibold flex items-center justify-center gap-2">
                  <ScanLine className="w-5 h-5" /> {t('chat.scanQR', 'Scan QR Code')}
                </h3>
                <div className="flex flex-wrap justify-center gap-2">
                  {!isScanning ? (
                    <Button
                      onClick={async () => {
                        setIsScanning(true)
                        setLastCheckin(null)
                        try {
                          const { Html5Qrcode } = await import('html5-qrcode')
                          await new Promise((r) => setTimeout(r, 100))
                          const scanner = new Html5Qrcode('qr-reader')
                          html5QrScannerRef.current = scanner
                          await scanner.start(
                            { facingMode: 'environment' },
                            { fps: 10, qrbox: { width: 250, height: 250 } },
                            (decodedText) => {
                              scanner.stop().catch(() => {})
                              html5QrScannerRef.current = null
                              setIsScanning(false)
                              handleQrDecoded(decodedText)
                            },
                            () => {},
                          )
                        } catch {
                          setIsScanning(false)
                          toast.error(t('chat.cameraError', 'Camera niet beschikbaar'))
                        }
                      }}
                    >
                      <Camera className="w-4 h-4" /> {t('chat.startScanning', 'Start Camera')}
                    </Button>
                  ) : (
                    <Button
                      variant="danger"
                      onClick={() => {
                        html5QrScannerRef.current?.stop().catch(() => {})
                        html5QrScannerRef.current = null
                        setIsScanning(false)
                      }}
                    >
                      {t('chat.stopScanning', 'Stop Scanning')}
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    disabled={recordCheckin.isPending}
                    onClick={() => handleQrDecoded(checkinQRValue)}
                  >
                    <CheckCircle2 className="w-4 h-4" /> Snelle check-in test
                  </Button>
                </div>

                <div id="qr-reader" className="mx-auto max-w-xs rounded-lg overflow-hidden" />

                {lastCheckin && (
                  <div className="bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-lg p-4 text-left">
                    <p className="text-sm font-medium text-primary-700 dark:text-primary-400">
                      {t('chat.checkinSuccess', 'Check-in succesvol!')}
                    </p>
                    <p className="text-xs text-primary-700 dark:text-primary-300 mt-1">
                      Speler: <strong>{lastCheckin.user_name || lastCheckin.user_id || 'Onbekend'}</strong>
                    </p>
                    {lastCheckin.booking_id && (
                      <p className="text-xs text-primary-700 dark:text-primary-300 mt-0.5">
                        Les: {lastCheckin.booking_date} {lastCheckin.booking_time}
                        {lastCheckin.booking_completed ? ' (afgetekend als voltooid)' : ''}
                      </p>
                    )}
                  </div>
                )}

                {checkinHistory.length > 0 && (
                  <div className="border-t border-[var(--color-border)] pt-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <button
                        onClick={() => setShowCheckinLog(!showCheckinLog)}
                        className="text-sm font-medium text-primary-600 hover:text-primary-700"
                      >
                        {showCheckinLog ? t('chat.hideHistory', 'Verberg Geschiedenis') : t('chat.showHistory', 'Toon Geschiedenis')} ({checkinHistory.length})
                      </button>
                      {manager && (
                        <Button variant="ghost" size="sm" onClick={() => clearCheckins.mutate()}>
                          <X className="w-3 h-3" /> {t('common.clear', 'Wissen')}
                        </Button>
                      )}
                    </div>
                    {showCheckinLog && (
                      <div className="max-h-48 overflow-y-auto space-y-2 text-left">
                        {checkinHistory.map((entry) => (
                          <div key={entry.id} className="flex items-center justify-between bg-[var(--color-surface-secondary)] rounded-lg px-3 py-2 text-xs">
                            <div>
                              <span className="font-medium">{entry.user_name || entry.qr_value.slice(0, 28)}</span>
                              {entry.booking_date && (
                                <span className="ml-2 text-[var(--color-text-tertiary)]">
                                  ({entry.booking_date} {entry.booking_time})
                                </span>
                              )}
                            </div>
                            <span className="text-[var(--color-text-tertiary)]">
                              {formatDate(new Date(entry.created_at))} {formatTime(new Date(entry.created_at))}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Groups Tab */}
      {tab === 'groups' && staff && (
        <div className="flex-1 space-y-4 overflow-y-auto">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-bold">{t('chat.groups')}</h2>
            <Button
              size="sm"
              onClick={() => {
                setEditingGroup(null)
                setGroupName('')
                setGroupMembers([])
                setShowCreateGroup(true)
              }}
            >
              <Plus className="w-4 h-4" /> {t('chat.createGroup')}
            </Button>
          </div>
          {groupConversations.length === 0 ? (
            <p className="text-center py-12 text-[var(--color-text-tertiary)]">{t('common.noResults')}</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {groupConversations.map((g) => (
                <div key={g.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
                      <Users className="w-5 h-5 text-primary-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-sm truncate">{g.name || 'Groep'}</h3>
                      <p className="text-xs text-[var(--color-text-tertiary)] truncate">
                        {g.participants.map((p) => p.full_name).join(', ')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="info">{g.participants.length} {t('chat.members')}</Badge>
                    <div className="flex gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setTab('chat')
                          selectConversation(g)
                        }}
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Open
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingGroup(g)
                          setGroupName(g.name || '')
                          setGroupMembers(g.participants.map((p) => p.id))
                        }}
                      >
                        <Settings className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* New Chat Dialog */}
      <Dialog open={showNewChat} onClose={() => setShowNewChat(false)} title={t('chat.newConversation')}>
        <div className="space-y-4">
          <Input
            label={t('chat.searchUser')}
            placeholder="Zoek op naam..."
            value={newChatSearch}
            onChange={(e) => setNewChatSearch(e.target.value)}
          />
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {directory
              .filter((u) => u.full_name.toLowerCase().includes(newChatSearch.toLowerCase()))
              .map((person) => (
                <button
                  key={person.id}
                  onClick={async () => {
                    try {
                      const res = await createConversation.mutateAsync({
                        type: 'direct',
                        participants: [person.id],
                      })
                      setSelectedConversation(res.id)
                      setMobileThreadOpen(true)
                      setShowNewChat(false)
                    } catch (err: any) {
                      toast.error(err.message)
                    }
                  }}
                  className="w-full flex items-center justify-between gap-3 p-3 rounded-lg hover:bg-[var(--color-surface-secondary)] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-xs font-bold text-primary-700 dark:text-primary-400">
                      {getInitials(person.full_name)}
                    </div>
                    <span className="text-sm font-medium">{person.full_name}</span>
                  </div>
                  <Badge variant="default">{person.role}</Badge>
                </button>
              ))}
          </div>
        </div>
      </Dialog>

      {/* Create / Edit Group Dialog */}
      <Dialog
        open={showCreateGroup || Boolean(editingGroup)}
        onClose={() => { setShowCreateGroup(false); setEditingGroup(null) }}
        title={editingGroup ? `${t('chat.editGroup')}: ${editingGroup.name || ''}` : t('chat.createNewGroup')}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!groupName.trim()) return
            try {
              if (editingGroup) {
                await updateGroup.mutateAsync({
                  id: editingGroup.id,
                  data: { name: groupName.trim(), participants: groupMembers },
                })
                toast.success(`${t('chat.groupUpdated')}: "${groupName}"`)
                setEditingGroup(null)
              } else {
                const res = await createConversation.mutateAsync({
                  type: 'group',
                  name: groupName.trim(),
                  participants: groupMembers,
                })
                setSelectedConversation(res.id)
                toast.success(`${t('chat.groupCreated')}: "${groupName}"`)
                setShowCreateGroup(false)
              }
            } catch (err: any) {
              toast.error(err.message)
            }
          }}
          className="space-y-4"
        >
          <Input
            label={t('chat.groupName')}
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            required
            placeholder={t('chat.groupNamePlaceholder')}
          />
          <div>
            <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-2">
              {t('chat.members')}
            </label>
            <div className="max-h-48 overflow-y-auto space-y-1.5 border border-[var(--color-border)] rounded-lg p-3">
              {directory.map((person) => (
                <label key={person.id} className="flex items-center justify-between gap-2 text-sm py-1 cursor-pointer">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={groupMembers.includes(person.id)}
                      onChange={(e) =>
                        setGroupMembers((prev) =>
                          e.target.checked
                            ? [...prev, person.id]
                            : prev.filter((id) => id !== person.id),
                        )
                      }
                    />
                    {person.full_name}
                  </span>
                  <span className="text-xs text-[var(--color-text-tertiary)] capitalize">{person.role}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            {editingGroup && (
              <Button
                variant="danger"
                type="button"
                onClick={async () => {
                  try {
                    await deleteGroup.mutateAsync(editingGroup.id)
                    if (selectedConversation === editingGroup.id) setSelectedConversation(null)
                    setEditingGroup(null)
                    toast.success(t('chat.groupDeleted'))
                  } catch (err: any) {
                    toast.error(err.message)
                  }
                }}
              >
                {t('common.delete')}
              </Button>
            )}
            <Button variant="secondary" type="button" onClick={() => { setShowCreateGroup(false); setEditingGroup(null) }}>
              {t('common.cancel')}
            </Button>
            <Button type="submit">{editingGroup ? t('common.save') : t('common.create')}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
