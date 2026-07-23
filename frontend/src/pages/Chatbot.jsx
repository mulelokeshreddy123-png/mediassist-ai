import { useEffect, useRef, useState } from 'react';
import api from '../services/api';

// The chat UI for the RAG chatbot. Every assistant bubble shows:
//  - the answer text (with inline [source: ..., page ..] tags left as-is —
//    they're informative, not noise, and match the "Sources" panel below)
//  - a "Sources" strip built from message.retrievedChunks, so the user can
//    see exactly which passages were retrieved even if the model didn't cite
//    every single one.
export default function Chatbot() {
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [scopePolicyIds, setScopePolicyIds] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    api.get('/chat/conversations').then((res) => setConversations(res.data.conversations));
    api.get('/insurance/policies').then((res) => setPolicies(res.data.policies));
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function openConversation(id) {
    setActiveId(id);
    const res = await api.get(`/chat/conversations/${id}/messages`);
    setMessages(res.data.messages);
  }

  async function startNewConversation() {
    const res = await api.post('/chat/conversations', { scopePolicyIds });
    setConversations((prev) => [res.data.conversation, ...prev]);
    setActiveId(res.data.conversation._id);
    setMessages([]);
  }

  async function send() {
    if (!input.trim()) return;
    let conversationId = activeId;
    if (!conversationId) {
      const res = await api.post('/chat/conversations', { scopePolicyIds });
      setConversations((prev) => [res.data.conversation, ...prev]);
      conversationId = res.data.conversation._id;
      setActiveId(conversationId);
    }

    const text = input.trim();
    setInput('');
    setSending(true);
    setMessages((prev) => [...prev, { _id: `tmp-${Date.now()}`, role: 'user', content: text }]);

    try {
      const res = await api.post(`/chat/conversations/${conversationId}/messages`, { message: text });
      setMessages((prev) => [...prev.filter((m) => !String(m._id).startsWith('tmp-')), res.data.userMessage, res.data.assistantMessage]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { _id: `err-${Date.now()}`, role: 'assistant', content: 'Something went wrong reaching the chatbot. Please try again.' }
      ]);
    } finally {
      setSending(false);
    }
  }

  function togglePolicyScope(id) {
    setScopePolicyIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Ask MediAssist</h1>
        <p className="text-slate-400 text-sm mt-1">
          A retrieval-augmented chatbot — every answer is grounded in passages retrieved from your uploaded
          policies (or general insurance FAQs), each cited with a source and page number.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {/* Sidebar: conversations + policy scoping */}
        <div className="md:col-span-1 space-y-4">
          <div className="card">
            <button className="btn-primary w-full text-sm" onClick={startNewConversation}>+ New chat</button>
            <div className="mt-3 space-y-1 max-h-60 overflow-y-auto">
              {conversations.map((c) => (
                <button
                  key={c._id}
                  onClick={() => openConversation(c._id)}
                  className={`w-full text-left text-xs px-2 py-2 rounded-lg truncate ${activeId === c._id ? 'bg-white/10' : 'hover:bg-white/5 text-slate-400'}`}
                >
                  {c.title}
                </button>
              ))}
              {conversations.length === 0 && <p className="text-xs text-slate-500 px-2">No conversations yet.</p>}
            </div>
          </div>

          <div className="card">
            <h3 className="font-semibold text-sm mb-2">Scope this chat to</h3>
            <p className="text-xs text-slate-500 mb-2">Applies to new chats. Leave empty to search all your policies + general FAQs.</p>
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {policies.map((p) => (
                <label key={p._id} className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={scopePolicyIds.includes(p._id)}
                    onChange={() => togglePolicyScope(p._id)}
                  />
                  {p.policyName || p.insurerName || p.sourceDocument?.originalFilename || p.policyType}
                  {p.extractionStatus !== 'completed' && <span className="badge bg-white/10">{p.extractionStatus}</span>}
                </label>
              ))}
              {policies.length === 0 && <p className="text-xs text-slate-500">No policies uploaded yet — the chatbot can still answer general questions.</p>}
            </div>
          </div>
        </div>

        {/* Chat window */}
        <div className="md:col-span-3 card flex flex-col h-[65vh]">
          <div className="flex-1 overflow-y-auto space-y-4 pr-1">
            {messages.length === 0 && (
              <div className="text-sm text-slate-500 h-full flex items-center justify-center text-center px-6">
                Ask something like "What's my room rent limit?" or "What is co-pay?" — answers are grounded in
                retrieved passages, never made up.
              </div>
            )}
            {messages.map((m) => (
              <ChatBubble key={m._id} message={m} />
            ))}
            <div ref={bottomRef} />
          </div>

          <div className="mt-4 flex gap-2">
            <input
              className="input flex-1"
              placeholder="Ask about your policy…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !sending && send()}
              disabled={sending}
            />
            <button className="btn-primary" onClick={send} disabled={sending}>
              {sending ? '…' : 'Send'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ChatBubble({ message }) {
  const isUser = message.role === 'user';
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${isUser ? 'bg-brand-500 text-ink-900 font-medium' : 'bg-white/5 text-slate-100'}`}>
        {message.content}

        {!isUser && message.retrievedChunks?.length > 0 && (
          <div className="mt-3 pt-3 border-t border-white/10 space-y-1">
            <div className="text-xs text-slate-400 font-semibold">Sources</div>
            {message.retrievedChunks.map((c, i) => (
              <div key={i} className="text-xs text-slate-400 flex items-center gap-1.5">
                <span className="badge bg-white/10 text-slate-300">{Math.round((c.score || 0) * 100)}%</span>
                <span>{c.sourceLabel || 'Unknown source'}{c.page ? ` · page ${c.page}` : ''}{c.section ? ` · ${c.section}` : ''}</span>
              </div>
            ))}
          </div>
        )}

        {!isUser && message.groundedness === 'no_relevant_context' && (
          <div className="mt-2 text-xs text-amber-400/80">No matching passages found — nothing was retrieved for this question.</div>
        )}
      </div>
    </div>
  );
}
