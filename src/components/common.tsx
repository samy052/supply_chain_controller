'use client';
import { useMemo, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Inbox,
  Printer,
  Search,
} from 'lucide-react';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import { format, parseISO } from 'date-fns';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { type Command } from '@/lib/commands';
import type { materialBalances } from '@/lib/calculations';
import { useTower } from '@/lib/store';
import type { DocumentFile } from '@/lib/model';
import { Dialog } from './ui/dialog';

export const number = (v: number) => v.toLocaleString('en-IN');
export const money = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
});
export function materialAmounts(
  totals: ReturnType<typeof materialBalances>,
  field: 'available' | 'held' | 'consumed',
) {
  return totals
    .filter((row) => row[field] > 0 || totals.length === 1)
    .map((row) => `${number(row[field])} ${row.unit}`)
    .join(' · ') || '0';
}
export const dateLabel = (value?: string, pattern = 'dd MMM yyyy') =>
  value ? format(parseISO(value), pattern) : '—';
export function useQuery() {
  const pathname = usePathname();
  const router = useRouter();
  const update = (key: string, value: string) => {
    const p = new URLSearchParams(window.location.search);
    if (value) p.set(key, value);
    else p.delete(key);
    router.replace(pathname + (p.size ? '?' + p.toString() : ''), {
      scroll: false,
    });
  };
  return { update };
}
export function act(command: Command, message = 'Changes saved') {
  try {
    useTower.getState().run(command);
    toast.success(message);
    return true;
  } catch (error) {
    toast.error(
      error instanceof Error ? error.message : 'Unable to save changes.',
    );
    return false;
  }
}
export function files(list: FileList | null): DocumentFile[] {
  return Array.from(list ?? []).map(({ name, type, size }) => ({
    name,
    type,
    size,
  }));
}
export function saveCsv(
  filename: string,
  columns: string[],
  rows: unknown[][],
) {
  const escape = (value: unknown) => {
    const valueString = String(value ?? '');
    const safe =
      /^[=+@\-\t\r]/.test(valueString) && typeof value !== 'number'
        ? "'" + valueString
        : valueString;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const contents = [columns, ...rows]
    .map((r) => r.map(escape).join(','))
    .join('\r\n');
  const url = URL.createObjectURL(
    new Blob(['\ufeff', contents], { type: 'text/csv;charset=utf-8' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = filename + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Status({ value }: { value: string }) {
  const style =
    /critical|failed|blocked|cancelled|suspended|overdue|exception|delayed/i.test(
      value,
    )
      ? 'red'
      : /approved|delivered|passed|active|fulfilled|ready$|resolved|completed|on track|connected/i.test(
            value,
          ) && !/not ready|partially|inactive/i.test(value)
        ? 'green'
        : /warning|pending|shortage|risk|hold|partial|high|review/i.test(value)
          ? 'amber'
          : /in progress|transit|issued|acknowledged|production|requested|released|confirmed|in fulfillment|in assembly|dispatched|out for delivery/i.test(
                value,
              )
            ? 'blue'
            : 'gray';
  return (
    <span className={'status ' + style}>
      <i />
      {value}
    </span>
  );
}
export function Empty({
  title = 'No matching records',
  text = 'Adjust your filters or search to see more records.',
}: {
  title?: string;
  text?: string;
}) {
  return (
    <div className="empty">
      <Inbox size={26} />
      <strong>{title}</strong>
      <span>{text}</span>
    </div>
  );
}
export function PageTitle({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </div>
  );
}
export function Panel({
  title,
  description,
  tools,
  children,
  className = '',
}: {
  title: string;
  description?: string;
  tools?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={'panel ' + className}>
      <header className="panel-heading">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {tools}
      </header>
      {children}
    </section>
  );
}
export function Select({
  label,
  value,
  onChange,
  options,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  return (
    <label className="filter-label">
      <span>{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
export type Column<T> = {
  title: string;
  value: (row: T) => string | number;
  render?: (row: T) => ReactNode;
};
export function Table<T>({
  rows,
  columns,
  open,
  filename = 'control-tower',
  controls,
  initialSearch = '',
  pageSize = 8,
  exportable = true,
}: {
  rows: T[];
  columns: Column<T>[];
  open?: (row: T) => void;
  filename?: string;
  controls?: ReactNode;
  initialSearch?: string;
  pageSize?: number;
  exportable?: boolean;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [sort, setSort] = useState<SortingState>([]);
  const defs = useMemo<ColumnDef<T>[]>(
    () =>
      columns.map((c) => ({
        id: c.title,
        header: c.title,
        accessorFn: c.value,
        cell: (ctx) =>
          c.render ? c.render(ctx.row.original) : (ctx.getValue() as ReactNode),
      })),
    [columns],
  );
  const table = useReactTable({
    data: rows,
    columns: defs,
    state: { globalFilter: search, sorting: sort },
    onSortingChange: setSort,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageIndex: 0, pageSize } },
  });
  const display = table.getRowModel().rows;
  const total = table.getFilteredRowModel().rows.length;
  return (
    <div className="panel table-panel">
      <div className="table-toolbar">
        <label className="search-field">
          <Search size={16} />
          <input
            aria-label="Search records"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search records…"
          />
        </label>
        <div className="toolbar-actions">
          {controls}
          {exportable && (
            <button
              className="button"
              onClick={() =>
                saveCsv(
                  filename,
                  columns.map((c) => c.title),
                  table
                    .getSortedRowModel()
                    .rows.map((r) => columns.map((c) => c.value(r.original))),
                )
              }
            >
              <Download size={15} /> Export CSV
            </button>
          )}
        </div>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            {table.getHeaderGroups().map((h) => (
              <tr key={h.id}>
                {h.headers.map((h) => (
                  <th key={h.id}>
                    <button
                      onClick={h.column.getToggleSortingHandler()}
                      aria-label={'Sort ' + h.column.id}
                    >
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      <ArrowDownUp size={12} />
                    </button>
                  </th>
                ))}
                {open && (
                  <th>
                    <span className="sr-only">Open record</span>
                  </th>
                )}
              </tr>
            ))}
          </thead>
          <tbody className="screen-table">
            {display.map((r) => (
              <tr key={r.id}>
                {r.getVisibleCells().map((c, i) => (
                  <td key={c.id}>
                    {i === 0 && open ? (
                      <button
                        className="text-link"
                        onClick={() => open(r.original)}
                      >
                        {flexRender(c.column.columnDef.cell, c.getContext())}
                      </button>
                    ) : (
                      flexRender(c.column.columnDef.cell, c.getContext())
                    )}
                  </td>
                ))}
                {open && (
                  <td>
                    <button
                      className="icon-button"
                      onClick={() => open(r.original)}
                      aria-label="View details"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tbody className="print-table">
            {table.getSortedRowModel().rows.map((r) => (
              <tr key={r.id}>
                {r.getVisibleCells().map((c) => (
                  <td key={c.id}>
                    {flexRender(c.column.columnDef.cell, c.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!display.length && <Empty />}
      <div className="table-footer">
        <span>
          {total ? number(total) + ' records' : '0 records'} ·{' '}
          {number(rows.length)} total
        </span>
        <div>
          <button
            className="icon-button"
            aria-label="Previous page"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            {total ? table.getState().pagination.pageIndex + 1 : 0} /{' '}
            {table.getPageCount()}
          </span>
          <button
            className="icon-button"
            aria-label="Next page"
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
export type Field = {
  key: string;
  label: string;
  type?:
    | 'text'
    | 'number'
    | 'date'
    | 'textarea'
    | 'select'
    | 'checkbox'
    | 'email';
  required?: boolean;
  options?: { value: string; label: string }[];
  hint?: string;
  min?: number | string;
  step?: number | 'any';
};
export function Form({
  fields,
  initial = {},
  onSave,
  onClose,
  onSelect,
  label = 'Save changes',
  children,
}: {
  fields: Field[];
  initial?: Record<string, unknown>;
  onSave: (record: Record<string, string>) => boolean | void;
  onClose: () => void;
  onSelect?: (key: string, value: string) => void;
  label?: string;
  children?: ReactNode;
}) {
  const shape = Object.fromEntries(
    fields.map((f) => [
      f.key,
      f.required
        ? z
            .string()
            .trim()
            .min(1, f.label + ' is required.')
        : z.string(),
    ]),
  );
  const schema = z.object(shape);
  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
  } = useForm<Record<string, string>>({
    resolver: zodResolver(schema),
    defaultValues: Object.fromEntries(
      fields.map((f) => [f.key, String(initial[f.key] ?? '')]),
    ),
  });
  return (
    <form
      onSubmit={handleSubmit((record) => {
        try {
          if (onSave(record) !== false) onClose();
        } catch (error) {
          setError('root', {
            message: error instanceof Error ? error.message : 'Unable to save.',
          });
        }
      })}
    >
      <div className="form-grid">
        {fields.map((f) => (
          <label
            className={'form-field ' + (f.type === 'textarea' ? 'span-2' : '')}
            key={f.key}
          >
            <span>
              {f.label}
              {f.required && <b> *</b>}
            </span>
            {f.type === 'select' ? (
              <select
                {...register(f.key, {
                  onChange: (e) => onSelect?.(f.key, e.target.value),
                })}
              >
                <option value="">Select {f.label.toLowerCase()}</option>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === 'textarea' ? (
              <textarea rows={3} {...register(f.key)} />
            ) : (
              <input
                type={f.type ?? 'text'}
                min={f.min ?? (f.type === 'number' ? 0 : undefined)}
                step={f.step}
                {...register(f.key)}
              />
            )}
            {f.hint && <small>{f.hint}</small>}
            {errors[f.key] && (
              <small className="error">{errors[f.key]?.message}</small>
            )}
          </label>
        ))}
      </div>
      {children}
      {errors.root && (
        <p className="error" role="alert">
          {errors.root.message}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button className="button primary" type="submit">
          {label}
        </button>
      </div>
    </form>
  );
}
export function useEditor() {
  const [content, setContent] = useState<{
    title: string;
    body: (close: () => void) => ReactNode;
    wide?: boolean;
  } | null>(null);
  return {
    show: (
      title: string,
      body: (close: () => void) => ReactNode,
      wide = false,
    ) => setContent({ title, body, wide }),
    dialog: content ? (
      <Dialog
        title={content.title}
        wide={content.wide}
        onClose={() => setContent(null)}
      >
        {content.body(() => setContent(null))}
      </Dialog>
    ) : null,
  };
}
export const option = (value: string, label = value) => ({ value, label });
export const options = (values: readonly string[]) =>
  values.map((v) => option(v));
export const entities = (values: { id: string; name: string }[]) =>
  values.map((v) => option(v.id, v.name));
export const field = (
  key: string,
  label: string,
  type: Field['type'] = 'text',
  required = true,
): Field => ({ key, label, type, required });
export const selectField = (
  key: string,
  label: string,
  options: Field['options'],
  required = true,
): Field => ({ key, label, type: 'select', options, required });
export const yesNo = options(['Yes', 'No']);
export function PrintButton() {
  return (
    <button className="button" onClick={() => window.print()}>
      <Printer size={16} /> Print
    </button>
  );
}
export function Details({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="details-grid">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
