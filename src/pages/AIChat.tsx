import { useState, useRef, useEffect } from 'react';
import { MessageSquare, Send, Sparkles, Bot, User, Trash2, Zap, Clock, AlertTriangle } from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

const WELCOME_MESSAGE =
  "Hi! I'm your AI assistant. Ask me anything — AI, science, math, coding, writing, history, everyday advice, or any question at all. I'll do my best to help!";

const SYSTEM_PROMPT =
  "You are a helpful, knowledgeable AI assistant on the AI Awareness Hub website. " +
  "You can answer ANY question on ANY topic — AI, science, math, coding, history, writing, general knowledge, everyday advice, and more. " +
  "Be friendly, accurate, and concise. Use Markdown (headings, bullet/numbered lists, **bold**, and code blocks) when it helps clarity. " +
  "If the user asks about AI, give detailed, educational responses. If you are unsure, say so honestly rather than inventing facts.";

const HISTORY_KEY = 'ai_chat_history_v2';
const MAX_HISTORY = 40;

function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function loadHistory(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m) => m && m.role && typeof m.content === 'string' && typeof m.timestamp === 'number',
    );
  } catch {
    return [];
  }
}

function saveHistory(msgs: ChatMessage[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(msgs.slice(-MAX_HISTORY)));
  } catch {
    /* ignore quota errors */
  }
}

async function callAIViaPost(messages: { role: string; content: string }[], signal?: AbortSignal): Promise<string> {
  const res = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model: 'openai',
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
      temperature: 0.7,
      stream: false,
      referrer: 'aiawarenesshub.com',
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`AI service error (${res.status}). ${text.slice(0, 120)}`);
  }

  const data = await res.json();
  const reply: string = data?.choices?.[0]?.message?.content ?? '';
  if (!reply) throw new Error('empty');
  return reply;
}

async function callAIViaGet(messages: { role: string; content: string }[], signal?: AbortSignal): Promise<string> {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  if (!lastUser) throw new Error('no user message');

  const promptParts = [
    SYSTEM_PROMPT,
    '',
    'Conversation so far:',
    ...messages.slice(0, -1).map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`),
    '',
    `User: ${lastUser.content}`,
    'Assistant:',
  ];
  const prompt = promptParts.join('\n');
  const url = `https://text.pollinations.ai/${encodeURIComponent(prompt).slice(0, 3500)}?model=openai&referrer=aiawarenesshub.com`;

  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`AI service error (${res.status})`);
  const text = await res.text();
  if (!text || text.startsWith('Free limit reached') || text.startsWith('Error')) {
    throw new Error(text.slice(0, 120) || 'empty');
  }
  return text.trim();
}

async function callAI(messages: { role: string; content: string }[], signal?: AbortSignal): Promise<string> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      if (attempt === 0) {
        return await callAIViaPost(messages, signal);
      }
      if (attempt === 1) {
        return await callAIViaGet(messages, signal);
      }
      await new Promise((r) => setTimeout(r, 1500));
      return await callAIViaPost(messages, signal);
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      lastError = err;
    }
  }

  throw new Error(
    lastError?.message?.includes('Free limit reached')
      ? 'The AI service is busy right now. Please wait a few seconds and try again.'
      : lastError?.message || 'Failed to reach the AI service. Please try again.',
  );
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderInline(text: string): (string | JSX.Element)[] {
  const parts = text.split(/\*\*(.*?)\*\*/);
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} className="text-white font-semibold">{part}</strong> : part,
  );
}

function renderMarkdown(text: string): JSX.Element {
  const lines = text.split('\n');
  const elements: JSX.Element[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith('### ')) {
      elements.push(<h3 key={i} className="text-sm font-bold text-blue-400 mt-3 mb-1">{renderInline(line.slice(4))}</h3>);
    } else if (line.startsWith('## ')) {
      elements.push(<h2 key={i} className="text-base font-bold text-blue-300 mt-4 mb-2">{renderInline(line.slice(3))}</h2>);
    } else if (line.startsWith('# ')) {
      elements.push(<h1 key={i} className="text-lg font-bold text-blue-200 mt-5 mb-2">{renderInline(line.slice(2))}</h1>);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      const items: string[] = [];
      while (i < lines.length && (lines[i].startsWith('- ') || lines[i].startsWith('* '))) {
        items.push(lines[i].slice(2));
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="list-disc list-inside space-y-1 ml-1 my-2">
          {items.map((item, idx) => (
            <li key={idx} className="text-slate-300">{renderInline(item)}</li>
          ))}
        </ul>,
      );
      i--;
    } else if (/^\d+\.\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s/, ''));
        i++;
      }
      elements.push(
        <ol key={`ol-${i}`} className="list-decimal list-inside space-y-1 ml-1 my-2">
          {items.map((item, idx) => (
            <li key={idx} className="text-slate-300">{renderInline(item)}</li>
          ))}
        </ol>,
      );
      i--;
    } else if (line.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      elements.push(
        <pre key={`code-${i}`} className="bg-slate-950 border border-slate-800 rounded-lg p-3 my-2 overflow-x-auto text-xs font-mono text-emerald-300">
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
    } else if (line.startsWith('> ')) {
      elements.push(
        <blockquote key={i} className="border-l-2 border-blue-500 pl-3 my-2 text-slate-400 italic">
          {renderInline(line.slice(2))}
        </blockquote>,
      );
    } else if (line.trim() === '') {
      elements.push(<div key={i} className="h-2" />);
    } else {
      elements.push(<p key={i} className="my-1">{renderInline(line)}</p>);
    }
    i++;
  }
  return <>{elements}</>;
}

const suggestedQuestions = [
  'What is AI?',
  'Explain quantum computing simply',
  'Write a haiku about the ocean',
  'How do I start learning AI?',
  'What are the best free AI tools for students?',
  'How is AI used in healthcare?',
  'Help me debug a Python error',
  'What is the meaning of life?',
];

export default function AIChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const history = loadHistory();
    if (history.length > 0) {
      setMessages(history);
      setShowSuggestions(false);
    } else {
      setMessages([{ id: uid(), role: 'assistant', content: WELCOME_MESSAGE, timestamp: Date.now() }]);
    }
    setIsLoading(false);
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const persist = (msgs: ChatMessage[]) => {
    const toSave = msgs.filter((m) => m.content !== WELCOME_MESSAGE);
    saveHistory(toSave);
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isTyping) return;

    const userMsg: ChatMessage = { id: uid(), role: 'user', content: trimmed, timestamp: Date.now() };
    setMessages((prev) => {
      const next = [...prev, userMsg];
      persist(next);
      return next;
    });
    setInput('');
    setIsTyping(true);
    setShowSuggestions(false);
    setError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const apiMessages = messages
        .filter((m) => m.content !== WELCOME_MESSAGE)
        .slice(-10)
        .concat(userMsg)
        .map((m) => ({ role: m.role, content: m.content }));

      const reply = await callAI(apiMessages, controller.signal);
      const assistantMsg: ChatMessage = { id: uid(), role: 'assistant', content: reply, timestamp: Date.now() };
      setMessages((prev) => {
        const next = [...prev, assistantMsg];
        persist(next);
        return next;
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      console.warn('AI chat error:', err);
      setError(err.message || 'Failed to connect. Please check your connection and try again.');
    } finally {
      setIsTyping(false);
      abortRef.current = null;
    }
  };

  const clearChat = () => {
    abortRef.current?.abort();
    localStorage.removeItem(HISTORY_KEY);
    setMessages([{ id: uid(), role: 'assistant', content: "Chat cleared! I'm your AI assistant. Ask me anything.", timestamp: Date.now() }]);
    setShowSuggestions(true);
    setError(null);
    setIsTyping(false);
    inputRef.current?.focus();
  };

  return (
    <div className="pt-16 min-h-screen flex flex-col">
      {/* Header */}
      <div className="border-b border-blue-900/30 bg-navy-900/50 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-4 py-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-blue-600/20">
            <MessageSquare size={22} className="text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white font-display">AI Chat</h1>
            <p className="text-xs text-slate-400">Ask me anything — powered by AI</p>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 bg-slate-800/60 border border-slate-700/50 px-2.5 py-1 rounded-full">
              <Zap size={10} className="text-yellow-400" /> Live AI
            </span>
            <button
              onClick={clearChat}
              className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
              title="Clear chat"
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 py-6 space-y-5">
          {isLoading && (
            <div className="flex items-center justify-center py-12 text-slate-500 text-sm">
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-2 h-2 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                <span className="ml-2">Loading your chat history...</span>
              </span>
            </div>
          )}
          {!isLoading && messages.map((msg) => (
            <div key={msg.id} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
              <div className={`flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${
                msg.role === 'user'
                  ? 'bg-gradient-to-br from-blue-500 to-cyan-400'
                  : 'bg-gradient-to-br from-emerald-500 to-blue-500'
              }`}>
                {msg.role === 'user' ? <User size={14} className="text-white" /> : <Bot size={14} className="text-white" />}
              </div>
              <div className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-5 py-3.5 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-gradient-to-br from-blue-600 to-blue-500 text-white rounded-br-md'
                  : 'glass border border-blue-500/10 text-slate-200 rounded-bl-md'
              }`}>
                {msg.role === 'assistant' ? renderMarkdown(msg.content) : msg.content}
                <div className={`text-[10px] mt-1.5 ${msg.role === 'user' ? 'text-blue-200/60' : 'text-slate-500'}`}>
                  {formatTime(msg.timestamp)}
                </div>
              </div>
            </div>
          ))}

          {isTyping && (
            <div className="flex gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-blue-500 flex items-center justify-center">
                <Bot size={14} className="text-white" />
              </div>
              <div className="glass border border-blue-500/10 rounded-2xl rounded-bl-md px-5 py-3.5 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-2 h-2 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                <span className="text-xs text-slate-500 ml-2">Thinking...</span>
              </div>
            </div>
          )}

          <div ref={scrollRef} />
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="max-w-4xl mx-auto px-4 pb-2">
          <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 text-xs text-red-300">
            <AlertTriangle size={14} />
            <span>{error}</span>
            <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-200">Dismiss</button>
          </div>
        </div>
      )}

      {/* Suggested questions */}
      {showSuggestions && !isTyping && (
        <div className="max-w-4xl mx-auto px-4 pb-3">
          <div className="flex items-center gap-2 mb-2 text-xs text-slate-500">
            <Sparkles size={12} className="text-yellow-400" />
            <span>Suggested questions</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {suggestedQuestions.map((q) => (
              <button
                key={q}
                onClick={() => sendMessage(q)}
                className="text-xs px-3 py-1.5 rounded-full bg-slate-800/60 border border-slate-700/50 text-slate-300 hover:text-white hover:border-blue-500/30 hover:bg-blue-600/10 transition-all"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input */}
      <div className="border-t border-blue-900/30 bg-navy-900/50 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <div className="flex items-end gap-3">
            <div className="flex-1 relative">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage(input);
                  }
                }}
                placeholder="Ask me anything..."
                rows={1}
                className="w-full bg-slate-800/60 border border-slate-700/50 rounded-2xl px-4 py-3 pr-12 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/30 resize-none max-h-32"
                style={{ minHeight: 44 }}
              />
              <button
                onClick={() => sendMessage(input)}
                disabled={!input.trim() || isTyping}
                className="absolute right-2 bottom-2 p-2 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white hover:opacity-90 transition-opacity disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <Send size={16} />
              </button>
            </div>
          </div>
          <div className="flex items-center gap-3 mt-2 text-[10px] text-slate-600">
            <span className="flex items-center gap-1">
              <Zap size={10} className="text-yellow-400" /> Powered by Pollinations AI
            </span>
            <span className="flex items-center gap-1">
              <Clock size={10} /> Responses may take a few seconds
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
