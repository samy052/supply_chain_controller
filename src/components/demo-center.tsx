'use client';
import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Circle,
  FlaskConical,
  Play,
  RefreshCw,
  ScanLine,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { canAct } from '@/lib/commands';
import { assemblyReadiness } from '@/lib/assembly-readiness';
import { demoRecord, guided, runGuided } from '@/lib/demo';
import { exceptions, fulfillment } from '@/lib/calculations';
import { canRead } from '@/lib/navigation';
import { scenarios } from '@/lib/seed';
import { useTower } from '@/lib/store';
import {
  act,
  dateLabel,
  field,
  Form,
  option,
  PageTitle,
  Panel,
  selectField,
  Status,
  useEditor,
} from './common';
import type { WorkspaceProps } from './record-tools';

const descriptions = [
  'Restore standard operations and timely updates.',
  'Expose an overdue steering batch and assembly risk.',
  'Hold defective units after an unsuccessful inspection.',
  'Push an inbound brake shipment beyond the need-by date.',
  'Post a short delivery with damaged and accepted units.',
  'Expose an engine shortage on the Pune assembly line.',
  'Move supplier update timestamps beyond the threshold.',
  'Show an elevated defect rate and blocked dispatch release.',
];
export function DemoCenter({ data: d, session: s }: WorkspaceProps) {
  const raw = useTower((x) => x.data);
  const [started, setStarted] = useState(raw.demoStep > 0);
  const editor = useEditor();
  const next = guided[raw.demoStep];
  const controllable = canAct(s, 'date');
  const tracking = d.shipments.filter(
    (h) => !['Delivered', 'Cancelled'].includes(h.status),
  );
  const order = raw.orders.find((p) => p.id === 'guided-po');
  const a = raw.assemblies.find((a) => a.id === 'asm0');
  const f = order ? fulfillment(raw, order) : null;
  const ready = a
    ? assemblyReadiness(raw).find((row) => row.order.id === a.id)
    : undefined;
  const confirm = (title: string, text: string, action: () => boolean) =>
    editor.show(title, (end) => (
      <>
        <p className="muted">{text}</p>
        <div className="form-actions">
          <button className="button" onClick={end}>
            Cancel
          </button>
          <button
            className="button danger"
            onClick={() => {
              if (action()) {
                setStarted(false);
                end();
              }
            }}
          >
            Confirm
          </button>
        </div>
      </>
    ));
  const advance = () => {
    try {
      const result = runGuided(useTower.getState().data);
      useTower.getState().replaceDemo(result.data, result.session);
      toast.success(guided[result.data.demoStep - 1].title + ' completed');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <>
      <PageTitle
        title="Demo Center"
        description="Run the 100-vehicle walkthrough and explore supply chain exception scenarios."
      />
      <div className="demo-hero panel">
        <span className="metric-icon blue">
          <FlaskConical size={21} />
        </span>
        <div>
          <h2>100-vehicle assembly recovery</h2>
          <p>
            Follow customer demand through sourcing, incoming material
            inspection, production, and partial receipt.
          </p>
          <div className="demo-progress">
            <i style={{ width: (raw.demoStep / guided.length) * 100 + '%' }} />
          </div>
          <small>
            {raw.demoStep} of {guided.length} steps complete
          </small>
        </div>
        <div className="record-actions">
          {!started && next && (
            <button className="button primary" onClick={() => setStarted(true)}>
              <Play size={16} /> Start guided demo
            </button>
          )}
          {started && next && (
            <button className="button primary" onClick={advance}>
              <Play size={16} /> Run step {raw.demoStep + 1}
            </button>
          )}
          {!next && (
            <Link className="button primary" href="/dashboard/">
              Review dashboard <ArrowRight size={16} />
            </Link>
          )}
        </div>
      </div>
      <div className="summary-strip">
        <div>
          <span>Demo date</span>
          <strong>{dateLabel(d.day, 'dd MMM')}</strong>
        </div>
        <div>
          <span>Guided PO accepted</span>
          <strong>{f?.received ?? 0}</strong>
        </div>
        <div>
          <span>Guided PO outstanding</span>
          <strong>{f?.outstanding ?? '—'}</strong>
        </div>
        <div>
          <span>Pune vehicles buildable</span>
          <strong>{ready?.current ?? 0} / 100</strong>
        </div>
      </div>
      <div className="dashboard-main">
        <Panel
          title="Guided workflow"
          description="Each step uses the matching demo role and posts changes to the same shared records."
        >
          <ol className="guide-list">
            {guided.map((step, index) => {
              const completed = index < raw.demoStep;
              const record = demoRecord(raw, step.page);
              const available = canRead(s.role, step.page);
              return (
                <li
                  className={index === raw.demoStep ? 'current' : ''}
                  key={step.title}
                >
                  <span
                    className={'guide-step ' + (completed ? 'complete' : '')}
                  >
                    {completed ? <Check size={16} /> : index + 1}
                  </span>
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.description}</p>
                    <small>{step.role}</small>
                  </div>
                  {completed && available && (
                    <Link
                      href={
                        '/' +
                        step.page +
                        '/' +
                        (record ? '?record=' + encodeURIComponent(record) : '')
                      }
                      aria-label={'Open ' + step.page}
                    >
                      <ArrowRight size={16} />
                    </Link>
                  )}
                  {index === raw.demoStep && <Status value="Up next" />}
                </li>
              );
            })}
          </ol>
        </Panel>
        <div className="stack">
          <Panel
            title="Simulation controls"
            description={'Active dataset · ' + raw.scenario}
          >
            <div className="control-list">
              <button
                disabled={!controllable}
                onClick={() =>
                  editor.show('Advance demo date', (end) => (
                    <Form
                      fields={[field('days', 'Days to advance', 'number')]}
                      initial={{ days: 1 }}
                      onClose={end}
                      onSave={(f) =>
                        act(
                          { type: 'date', days: Number(f.days) },
                          'Demo date advanced',
                        )
                      }
                    />
                  ))
                }
              >
                <CalendarDays size={17} /> Advance demo date
              </button>
              <button
                disabled={
                  s.role !== 'Manufacturer Administrator' &&
                  s.role !== 'Logistics / Transporter User'
                }
                onClick={() =>
                  editor.show('Simulate tracking event', (end) => (
                    <Form
                      fields={[
                        selectField(
                          'shipment',
                          'Active shipment',
                          tracking.map((h) =>
                            option(h.id, h.number + ' · ' + h.status),
                          ),
                        ),
                      ]}
                      onClose={end}
                      onSave={(f) =>
                        act(
                          { type: 'track', id: f.shipment, action: 'next' },
                          'Tracking event simulated',
                        )
                      }
                    />
                  ))
                }
              >
                <Truck size={17} /> Simulate tracking event
              </button>
              <button
                disabled={!canAct(s, 'risk')}
                onClick={() =>
                  act(
                    { type: 'risk' },
                    exceptions(raw).filter((e) => e.active).length +
                      ' current risks checked',
                  )
                }
              >
                <ScanLine size={17} /> Run risk check
              </button>
              <button
                disabled={!canAct(s, 'reset')}
                onClick={() =>
                  confirm(
                    'Reset demo data',
                    'Restore the baseline dataset and remove local changes, including guided progress.',
                    () => act({ type: 'reset' }, 'Baseline dataset restored'),
                  )
                }
              >
                <RefreshCw size={17} /> Reset demo data
              </button>
            </div>
          </Panel>
          <Panel
            title="Load demo scenario"
            description="Scenario loaders replace the current browser-local dataset."
          >
            <div className="scenario-list">
              {scenarios.map((name, i) => (
                <button
                  disabled={!canAct(s, 'scenario')}
                  key={name}
                  onClick={() =>
                    confirm(
                      'Load ' + name,
                      'This action replaces the current dataset with the selected scenario.',
                      () =>
                        act({ type: 'scenario', index: i }, name + ' loaded'),
                    )
                  }
                >
                  <span>
                    <strong>{name}</strong>
                    <small>{descriptions[i]}</small>
                  </span>
                  {raw.scenario === name ? (
                    <Check size={17} />
                  ) : (
                    <Circle size={13} />
                  )}
                </button>
              ))}
            </div>
          </Panel>
        </div>
      </div>
      {editor.dialog}
    </>
  );
}
