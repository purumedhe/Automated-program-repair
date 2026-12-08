import React from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Clock } from 'lucide-react';

interface StatusBadgeProps {
  variant: 'success' | 'error' | 'warning' | 'neutral' | 'info';
  children: React.ReactNode;
}

const STYLES: Record<StatusBadgeProps['variant'], string> = {
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  error: 'bg-rose-50 text-rose-700 border-rose-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  info: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ variant, children }) => {
  const Icon =
    variant === 'success'
      ? CheckCircle2
      : variant === 'error'
        ? XCircle
        : variant === 'warning'
          ? AlertTriangle
          : variant === 'info'
            ? Clock
            : null;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STYLES[variant]}`}
    >
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
      {children}
    </span>
  );
};
