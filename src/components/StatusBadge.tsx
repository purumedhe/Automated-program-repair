import React from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Clock } from 'lucide-react';

interface StatusBadgeProps {
  variant: 'success' | 'error' | 'warning' | 'neutral' | 'info';
  children: React.ReactNode;
}

const STYLES: Record<StatusBadgeProps['variant'], string> = {
  success: 'bg-teal-50 text-teal-800 border-teal-200',
  error: 'bg-rose-50 text-rose-800 border-rose-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  neutral: 'bg-stone-100 text-stone-700 border-stone-200',
  info: 'bg-blue-50 text-blue-800 border-blue-200',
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
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-tight ${STYLES[variant]}`}
    >
      {Icon && <Icon className="h-3 w-3 shrink-0" />}
      {children}
    </span>
  );
};
