import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Send, Sparkles, Trash2, Loader2, MapPin } from 'lucide-react';
import type { ChatMessage, LocationInfo } from '../types/airwise';

interface AssistantSectionProps {
  location: LocationInfo;
  currentAqi: number | null;
  messages: ChatMessage[];
  isSending: boolean;
  onSendMessage: (text: string) => void;
  onClearChat: () => void;
}

const SUGGESTED_QUESTIONS = [
  'Is it safe to go outside today?',
  'Can I go jogging now?',
  'Is the air quality safe for children?',
  'Should I wear an N95 mask?',
  'Which areas nearby have cleaner air?',
  'What is causing pollution in my area?',
  'Will pollution increase today?',
  'Which route should I take to college?',
  'What precautions should I follow?',
];

export const AssistantSection: React.FC<AssistantSectionProps> = ({
  location,
  currentAqi,
  messages,
  isSending,
  onSendMessage,
  onClearChat,
}) => {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput('');
    onSendMessage(trimmed);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Suggested Questions & Context */}
      <aside className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-5 space-y-5">
        <div>
          <h1 className="text-lg font-bold text-[#0B1F3A]">
            AIRWISE AI ASSISTANT
          </h1>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Ask practical questions about outdoor exercise, masks, children’s safety, nearby cleaner zones, and today’s forecast.
          </p>
        </div>

        <div className="py-3 border-y border-slate-100 text-xs text-slate-600 space-y-1">
          <div className="flex items-center gap-1.5 font-medium text-[#0B1F3A]">
            <MapPin className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
            <span className="truncate">{location.name}</span>
          </div>
          <div className="font-mono tabular-nums text-slate-500">
            Live context: {currentAqi !== null ? `AQI ${currentAqi}` : 'Loading AQI...'}
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold text-slate-500 mb-2.5">
            Suggested Questions
          </div>
          <div className="flex flex-col gap-1.5">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={isSending}
                onClick={() => onSendMessage(q)}
                className="text-left text-xs font-medium text-[#0B1F3A] bg-sky-50/70 hover:bg-sky-100/80 border border-sky-100 rounded-xl px-3 py-2 transition-colors disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Right: Interactive Chat Thread */}
      <section className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl flex flex-col h-[620px]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-cyan-600 shrink-0" />
            <span className="text-sm font-semibold text-[#0B1F3A] truncate">
              Personal Air Quality Advisor
            </span>
          </div>
          <button
            type="button"
            onClick={onClearChat}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Chat</span>
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto airwise-scroll p-5 space-y-4">
          {messages.map((msg) => (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[#0B1F3A] text-white'
                    : 'bg-sky-50/70 border border-sky-100 text-[#0B1F3A]'
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>
                <div
                  className={`mt-1.5 text-[11px] ${
                    msg.role === 'user' ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {msg.timestamp}
                  {msg.role === 'assistant' && msg.provider === 'rule-based-fallback'
                    ? ' · Offline rule-based guidance'
                    : ''}
                </div>
              </div>
            </motion.div>
          ))}

          {isSending && (
            <div className="flex justify-start">
              <div className="bg-sky-50/70 border border-sky-100 rounded-2xl px-4 py-3 text-sm text-slate-600 inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-600" />
                <span>Analyzing live air quality for {location.name}...</span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-slate-100 flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask about air quality in ${location.city || 'your area'}...`}
            aria-label="Ask AIRWISE AI Assistant"
            className="flex-1 h-11 px-4 text-sm bg-slate-50 border border-slate-200 rounded-xl text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-600"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSending}
            className="h-11 px-4 inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-white bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>Send</span>
          </button>
        </form>
      </section>
    </div>
  );
};
