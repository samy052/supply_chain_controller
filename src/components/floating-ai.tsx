'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Send, Sparkles, X } from 'lucide-react';
import type { Data } from '@/lib/model';
import { querySupplyChainRag, type RagAnswer } from '@/lib/rag';

interface MiniMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  rag?: RagAnswer;
}

const quickChips = [
  'Delayed shipments?',
  'Raw material shortages?',
  'Critical risks?',
  'Assembly readiness?',
];

export function FloatingAskAi({ data }: { data: Data }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [msgs, setMsgs] = useState<MiniMsg[]>([
    {
      id: 'init',
      role: 'assistant',
      text: 'Ask anything about your live orders, raw materials, shipments, or risks.',
    },
  ]);

  const ask = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const res = querySupplyChainRag(data, trimmed);
    setMsgs((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: trimmed },
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: res.answer,
        rag: res,
      },
    ]);
    setInput('');
  };

  return (
    <div className="floating-ai-anchor">
      {open ? (
        <div
          className="floating-ai-modal"
          role="dialog"
          aria-label="Ask anything AI assistant"
        >
          <div className="floating-ai-head">
            <div className="floating-ai-title">
              <Sparkles size={15} />
              <span>Ask anything</span>
            </div>
            <div className="floating-ai-actions">
              <Link
                href="/ask-ai/"
                className="floating-ai-expand"
                onClick={() => setOpen(false)}
              >
                Full view <ArrowUpRight size={13} />
              </Link>
              <button
                type="button"
                className="floating-ai-close"
                aria-label="Close Ask anything"
                onClick={() => setOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <div className="floating-ai-chips">
            {quickChips.map((chip) => (
              <button key={chip} type="button" onClick={() => ask(chip)}>
                {chip}
              </button>
            ))}
          </div>

          <div className="floating-ai-body">
            {msgs.map((m) => (
              <div key={m.id} className={`rag-msg ${m.role}`}>
                <div className="rag-bubble">
                  <p>{m.text}</p>
                  {m.rag && m.rag.bullets.length > 0 && (
                    <ul className="rag-bullets">
                      {m.rag.bullets.slice(0, 2).map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}
                  {m.rag && m.rag.sources.length > 0 && (
                    <div className="rag-sources">
                      {m.rag.sources.slice(0, 2).map((src, i) => (
                        <Link
                          key={`${src.href}-${i}`}
                          href={src.href}
                          className="rag-source-chip"
                          onClick={() => setOpen(false)}
                        >
                          {src.title}
                          <ArrowUpRight size={11} />
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form
            className="floating-ai-form"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <input
              type="text"
              placeholder="Ask anything..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" disabled={!input.trim()} aria-label="Send">
              <Send size={14} />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          className="floating-ai-fab"
          onClick={() => setOpen(true)}
        >
          <Sparkles size={15} />
          <span>Ask anything</span>
        </button>
      )}
    </div>
  );
}
