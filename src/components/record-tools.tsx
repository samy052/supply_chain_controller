'use client';
import Link from 'next/link';
import { File, Paperclip, Send } from 'lucide-react';
import { useState } from 'react';
import { canAct } from '@/lib/commands';
import type { Data, DocumentFile, Session } from '@/lib/model';
import { canRead } from '@/lib/navigation';
import { act, dateLabel, files, Panel } from './common';
import { Dialog } from './ui/dialog';

export interface WorkspaceProps {
  page: string;
  data: Data;
  session: Session;
  query: URLSearchParams;
  open: (id: string) => void;
  close: () => void;
}
export function RecordDialog({
  title,
  close,
  children,
  description,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
  description?: string;
}) {
  return (
    <Dialog title={title} description={description} onClose={close} wide>
      {children}
    </Dialog>
  );
}
export function Documents({
  documents,
  change,
  label = 'Attach documents',
}: {
  documents: DocumentFile[];
  change?: (docs: DocumentFile[]) => void;
  label?: string;
}) {
  return (
    <div className="documents">
      {documents.map((doc, i) => (
        <div className="document-row" key={doc.name + i}>
          <File size={16} />
          <strong>{doc.name}</strong>
          <small>
            {Math.ceil(doc.size / 1024)} KB · {doc.type || 'File'}
          </small>
        </div>
      ))}
      {change && (
        <label className="button file-button">
          <Paperclip size={16} /> {label}
          <input
            className="sr-only"
            type="file"
            multiple
            onChange={(e) => {
              change(files(e.target.files));
              e.target.value = '';
            }}
          />
        </label>
      )}
      {!documents.length && !change && (
        <p className="muted">No documents attached.</p>
      )}
    </div>
  );
}
export function Thread({
  data,
  session,
  entity,
  id,
}: {
  data: Data;
  session: Session;
  entity: string;
  id: string;
}) {
  const [text, setText] = useState('');
  return (
    <Panel title="Collaboration">
      <div className="padded">
        <ol className="timeline">
          {data.comments
            .filter((c) => c.entity === entity && c.entityId === id)
            .map((c) => (
              <li key={c.id}>
                <div>
                  <strong>
                    {data.users.find((u) => u.id === c.user)?.name ??
                      'Demo user'}
                  </strong>
                  <small>{dateLabel(c.date)}</small>
                </div>
                <p>{c.text}</p>
              </li>
            ))}
        </ol>
        {canAct(session, 'comment') && (
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (act({ type: 'comment', entity, id, text }, 'Comment added'))
                setText('');
            }}
          >
            <input
              aria-label="Comment"
              required
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Add a comment or clarification…"
            />
            <button type="submit" className="button">
              <Send size={15} /> Post
            </button>
          </form>
        )}
      </div>
    </Panel>
  );
}
export function History({
  data,
  entity,
  id,
}: {
  data: Data;
  entity: string;
  id: string;
}) {
  const entries = data.audit.filter(
    (a) => a.entity === entity && a.entityId === id,
  );
  return (
    <ol className="timeline">
      {entries.map((a) => (
        <li key={a.id}>
          <div>
            <strong>{a.action}</strong>
            <small>{dateLabel(a.date)}</small>
          </div>
          <p>
            {a.description} ·{' '}
            {data.users.find((u) => u.id === a.user)?.name ?? 'Demo workspace'}
          </p>
        </li>
      ))}
      {!entries.length && <li>No further changes recorded.</li>}
    </ol>
  );
}
export function RecordLink({
  page,
  id,
  children,
}: {
  page: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      className="text-link"
      href={'/' + page + '/?record=' + encodeURIComponent(id)}
    >
      {children}
    </Link>
  );
}
export function RelatedRecords({
  session,
  records,
}: {
  session: Session;
  records: { page: string; id: string; label: string }[];
}) {
  const visible = new Map(
    records
      .filter(({ page }) => canRead(session.role, page))
      .map((record) => [record.page + '/' + record.id, record]),
  );
  if (!visible.size) return null;
  return (
    <Panel title="Related records">
      <div className="record-actions">
        {[...visible].map(([key, { page, id, label }]) => (
          <RecordLink key={key} page={page} id={id}>
            {label}
          </RecordLink>
        ))}
      </div>
    </Panel>
  );
}
export function TabBar({
  tabs,
  value,
  onChange,
}: {
  tabs: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          role="tab"
          aria-selected={value === tab}
          key={tab}
          onClick={() => onChange(tab)}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}
export const nextCode = (
  prefix: string,
  records: { number: string }[],
  minimum: number,
) =>
  prefix +
  (Math.max(
    minimum - 1,
    ...records.map((x) =>
      x.number.startsWith(prefix)
        ? Number(x.number.slice(prefix.length)) || 0
        : 0,
    ),
  ) +
    1);
