'use client'
import { useState, useEffect, useRef } from 'react'
import { supabase, type DbChatMessage } from '@/lib/supabaseClient'
import { getOrCreateSession, type ChatCustomer, type ChatMessage } from '@/lib/chat-store'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any
export default function CustomerChat() {
  // ── Chat state ────────────────────────────────────────────────────────────
  const [mySession, setMySession] = useState<ChatCustomer | null>(null)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const chatRef = useRef<HTMLDivElement>(null)
  // ── Supabase: chat init + realtime subscription ───────────────────────────
  useEffect(() => {
    const session = getOrCreateSession()
    setMySession(session)

    // Register customer (upsert so page reloads don't create duplicates)
    db.from('chat_customers').upsert(
      { id: session.id, name: session.name, joined_at: session.joinedAt },
      { onConflict: 'id' },
    ).then()

    // Load existing messages
    supabase
      .from('chat_messages')
      .select('*')
      .eq('customer_id', session.id)
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        if (!data) return
        setChatMessages(data.map(row => ({
          id: row.id,
          customerId: row.customer_id,
          text: row.text,
          isAdmin: row.is_admin,
          ts: row.created_at,
        })))
      })

    // Subscribe to new messages for this customer
    const channel = supabase
      .channel(`chat-customer-${session.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `customer_id=eq.${session.id}`,
        },
        (payload) => {
          const row = payload.new as DbChatMessage
          const msg: ChatMessage = {
            id: row.id,
            customerId: row.customer_id,
            text: row.text,
            isAdmin: row.is_admin,
            ts: row.created_at,
          }
          // Deduplicate (customer's own optimistic messages already in state)
          setChatMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg])
        },
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])

  // ── Auto-scroll chat ──────────────────────────────────────────────────────
  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight
  }, [chatMessages.length])

  async function sendMessage() {
    const text = chatInput.trim()
    if (!text || !mySession) return
    const msg: ChatMessage = {
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      customerId: mySession.id,
      text,
      isAdmin: false,
      ts: new Date().toISOString(),
    }
    // Optimistic update
    setChatMessages(prev => [...prev, msg])
    setChatInput('')
    await db.from('chat_messages').insert({
      id: msg.id,
      customer_id: msg.customerId,
      text: msg.text,
      is_admin: false,
      created_at: msg.ts,
    })

    fetch('/api/notifications/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerId: mySession.id,
        customerName: mySession.name,
        text: msg.text,
      }),
    }).catch(error => console.error('chat notification request failed', error))
  }

  return (
        <section id="chat-section" className="flex flex-col flex-1 mt-2 border-t-8 border-gray-100">
          <div className="px-4 py-3 bg-white border-b border-gray-100 flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-gray-800">💬 관리자 1:1 상담</span>
              <span className="live-pulse text-[10px] bg-green-500 text-white px-2 py-0.5 rounded-full font-bold">
                온라인
              </span>
            </div>
            {mySession && (
              <span className="text-[11px] text-gray-400">{mySession.name}으로 참여 중</span>
            )}
          </div>

          <div
            ref={chatRef}
            className="no-scrollbar overflow-y-auto px-4 py-4 bg-gray-50 space-y-2"
            style={{ minHeight: '220px', maxHeight: '300px' }}
          >
            <div className="flex justify-center mb-3">
              <span className="text-[11px] text-gray-400 bg-gray-200 px-3 py-1 rounded-full">
                궁금한 점을 편하게 물어보세요 😊
              </span>
            </div>

            {chatMessages.length === 0 && (
              <div className="text-center py-6">
                <div className="text-4xl mb-2">💬</div>
                <p className="text-sm text-gray-400">첫 메시지를 보내보세요!</p>
                <p className="text-xs text-gray-300 mt-1">평균 응답 시간 1분 이내</p>
              </div>
            )}

            {chatMessages.map(msg => (
              <div key={msg.id} className={`flex animate-fade-in ${msg.isAdmin ? 'justify-start' : 'justify-end'}`}>
                {msg.isAdmin && (
                  <div className="w-8 h-8 rounded-full bg-gray-800 flex items-center justify-center text-white text-[11px] font-extrabold mr-2 mt-1 flex-shrink-0">관</div>
                )}
                <div className={`flex flex-col max-w-[72%] ${msg.isAdmin ? 'items-start' : 'items-end'}`}>
                  {msg.isAdmin && <p className="text-[11px] text-gray-400 mb-0.5 ml-1">관리자</p>}
                  <div
                    className={`px-3.5 py-2 text-sm leading-relaxed rounded-2xl break-words shadow-sm ${
                      msg.isAdmin ? 'bg-white text-gray-800 rounded-tl-sm border border-gray-100' : 'text-white rounded-tr-sm'
                    }`}
                    style={!msg.isAdmin ? { background: 'linear-gradient(135deg,#ff6a00,#e53935)' } : {}}
                  >
                    {msg.text}
                  </div>
                  <p className="text-[10px] text-gray-400 mt-0.5 mx-1">
                    {new Date(msg.ts).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="px-4 py-3 bg-white border-t border-gray-100 flex-shrink-0">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() } }}
                placeholder="관리자에게 문의하세요..."
                className="flex-1 bg-gray-100 rounded-2xl px-4 py-2.5 text-sm text-gray-800 placeholder-gray-400 outline-none focus:ring-2 focus:ring-orange-300 transition-all"
              />
              <button
                onClick={sendMessage}
                disabled={!chatInput.trim()}
                className="w-11 h-11 rounded-2xl flex items-center justify-center text-white text-lg font-black shadow-sm active:scale-90 transition-all disabled:opacity-40 flex-shrink-0"
                style={{ background: chatInput.trim() ? 'linear-gradient(135deg,#ff6a00,#e53935)' : '#d1d5db' }}
              >
                ↑
              </button>
            </div>
            <p className="text-[10px] text-gray-400 mt-1.5 text-center">
              관리자가 곧 답변드릴게요 &nbsp;•&nbsp; 평균 응답 1분
            </p>
          </div>
        </section>
  )
}
