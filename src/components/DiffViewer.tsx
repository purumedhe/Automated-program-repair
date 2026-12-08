import React, { useMemo } from 'react';
import { diffLines } from 'diff';

interface DiffViewerProps {
  originalCode: string;
  repairedCode: string;
  originalLabel?: string;
  repairedLabel?: string;
}

export const DiffViewer: React.FC<DiffViewerProps> = ({
  originalCode,
  repairedCode,
  originalLabel = 'Original Buggy Code',
  repairedLabel = 'Candidate Patch',
}) => {
  const rows = useMemo(() => {
    const parts = diffLines(originalCode, repairedCode);
    const result: Array<{
      type: 'added' | 'removed' | 'context';
      oldLine: number | null;
      newLine: number | null;
      text: string;
    }> = [];

    let oldNo = 1;
    let newNo = 1;

    for (const part of parts) {
      const lines = part.value.split(/\r?\n/);
      // diffLines includes a trailing empty string if part.value ends with \n
      if (lines.length > 1 && lines[lines.length - 1] === '') {
        lines.pop();
      }
      for (const line of lines) {
        if (part.added) {
          result.push({ type: 'added', oldLine: null, newLine: newNo++, text: line });
        } else if (part.removed) {
          result.push({ type: 'removed', oldLine: oldNo++, newLine: null, text: line });
        } else {
          result.push({ type: 'context', oldLine: oldNo++, newLine: newNo++, text: line });
        }
      }
    }
    return result;
  }, [originalCode, repairedCode]);

  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const r of rows) {
      if (r.type === 'added') added++;
      if (r.type === 'removed') removed++;
    }
    return { added, removed };
  }, [rows]);

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
        <div className="flex items-center gap-3 font-medium text-slate-700">
          <span>{originalLabel}</span>
          <span className="text-slate-400">→</span>
          <span>{repairedLabel}</span>
        </div>
        <div className="flex items-center gap-2 font-mono">
          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
            +{stats.added}
          </span>
          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-800">
            -{stats.removed}
          </span>
        </div>
      </div>
      <div className="max-h-96 overflow-auto font-mono text-xs leading-5">
        <table className="w-full border-collapse">
          <tbody>
            {rows.map((row, idx) => {
              const bgClass =
                row.type === 'added'
                  ? 'bg-emerald-50/90 text-emerald-950'
                  : row.type === 'removed'
                    ? 'bg-rose-50/90 text-rose-950'
                    : 'bg-white text-slate-700';
              const prefix = row.type === 'added' ? '+' : row.type === 'removed' ? '-' : ' ';
              return (
                <tr key={idx} className={bgClass}>
                  <td className="w-10 select-none border-r border-slate-200 px-2 py-0.5 text-right text-slate-400">
                    {row.oldLine ?? ''}
                  </td>
                  <td className="w-10 select-none border-r border-slate-200 px-2 py-0.5 text-right text-slate-400">
                    {row.newLine ?? ''}
                  </td>
                  <td className="w-6 select-none px-1.5 py-0.5 text-center font-semibold">
                    {prefix}
                  </td>
                  <td className="whitespace-pre px-2 py-0.5">{row.text || ' '}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
