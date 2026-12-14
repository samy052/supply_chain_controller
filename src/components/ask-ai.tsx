'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Database,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react';
import { exceptions } from '@/lib/calculations';
import {
  indexWorkspaceDocs,
  querySupplyChainRag,
  type RagAnswer,
} from '@/lib/rag';
import { PageTitle, Panel } from './common';
import type { WorkspaceProps } from './record-tools';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  rag?: RagAnswer;
}

const suggestedPrompts = [
  'Which shipments are delayed or at risk right now?',
  'Summarize critical exceptions and recommended actions',
  'Check raw material shortages & QC failures',
  'What is our assembly readiness & order shortfall?',
  'Compare vendor performance scores',
];

export function AskAiPage({ data: d }: WorkspaceProps) {
  const indexedCount = useMemo(() => indexWorkspaceDocs(d).length, [d]);
  const initialAnswer = useMemo(
    () =>
      querySupplyChainRag(
        d,
        'Summarize critical exceptions and recommended actions',
      ),
    [d],
  );
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'I am connected to your live Supply Chain Control Tower data. Ask anything about orders, raw material batches, production delays, shipments, or vendor performance.',
      rag: initialAnswer,
    },
  ]);
  const [input, setInput] = useState('');

  const sendPrompt = (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    const result = querySupplyChainRag(d, trimmed);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: trimmed },
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: result.answer,
        rag: result,
      },
    ]);
    setInput('');
  };

  const activeExceptions = useMemo(
    () => exceptions(d).filter((e) => e.active).length,
    [d],
  );

  return (
    <>
      <PageTitle
        eyebrow="SUPPLY CHAIN RAG COPILOT"
        title="Ask AI"
        description="Retrieval-augmented assistant grounded in live orders, raw materials, production, shipments, and exceptions."
      >
        <span className="live-pill">
          <i /> {indexedCount} records indexed
        </span>
        <button
          type="button"
          className="button"
          onClick={() =>
            setMessages([
              {
                id: 'reset',
                role: 'assistant',
                text: 'Chat cleared. Ask a question about your live supply chain workspace.',
              },
            ])
          }
        >
          <RotateCcw size={15} /> Clear chat
        </button>
      </PageTitle>

      <div className="rag-page-grid">
        <Panel
          title="Supply Chain Assistant"
          description="Answers are retrieved directly from current workspace records with clickable citations"
        >
          <div className="rag-prompts">
            {suggestedPrompts.map((p) => (
              <button
                key={p}
                type="button"
                className="rag-prompt-chip"
                onClick={() => sendPrompt(p)}
              >
                <Sparkles size={12} /> {p}
              </button>
            ))}
          </div>

          <div className="rag-thread">
            {messages.map((msg) => (
              <div key={msg.id} className={`rag-msg ${msg.role}`}>
                <div className="rag-bubble">
                  <p>{msg.text}</p>
                  {msg.rag && msg.rag.bullets.length > 0 && (
                    <ul className="rag-bullets">
                      {msg.rag.bullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}
                  {msg.rag && msg.rag.sources.length > 0 && (
                    <div className="rag-sources">
                      <span>Sources:</span>
                      {msg.rag.sources.map((src, i) => (
                        <Link
                          key={`${src.href}-${i}`}
                          href={src.href}
                          className="rag-source-chip"
                        >
                          <strong>{src.module}</strong> · {src.title}
                          <ArrowUpRight size={12} />
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form
            className="rag-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt(input);
            }}
          >
            <input
              type="text"
              placeholder="Ask about delayed shipments, raw material shortages, BOM readiness, or vendor scores..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button
              type="submit"
              className="button primary"
              disabled={!input.trim()}
            >
              <Send size={15} /> Ask
            </button>
          </form>
        </Panel>

        <Panel
          title="RAG Knowledge Index"
          description="Live workspace entities available for retrieval"
          tools={<Database size={16} color="var(--blue)" />}
        >
          <div className="operational-metrics">
            {[
              ['Demand orders', String(d.customerOrders?.length ?? 0)],
              ['Raw material batches', String(d.rawMaterials?.length ?? 0)],
              ['Purchase orders', String(d.orders.length)],
              ['Production batches', String(d.batches.length)],
              ['Shipments tracked', String(d.shipments.length)],
              ['Assembly orders', String(d.assemblies.length)],
              ['Active exceptions', String(activeExceptions)],
              ['Approved vendors', String(d.vendors.length)],
            ].map(([label, count]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{count}</strong>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}
