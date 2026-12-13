import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';

export function PaymentStatusLabel({
  status,
}: {
  status: 'Unpaid' | 'Partially Paid' | 'Fully Paid' | string;
}) {
  if (status === 'Fully Paid') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Fully Paid</span>
      </span>
    );
  }
  if (status === 'Partially Paid') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>Partially Paid</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
      <span>Unpaid</span>
    </span>
  );
}
