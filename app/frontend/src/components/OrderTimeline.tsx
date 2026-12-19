import { Check } from "lucide-react";
import { STATUS_DETAILS, STATUS_LABELS, STATUS_STEPS } from "../lib/orderStatus";
import { formatDateTime } from "../lib/format";
import type { OrderHistoryEntry, OrderStatus } from "../types";

interface OrderTimelineProps {
  status: OrderStatus;
  history: OrderHistoryEntry[];
}

export function OrderTimeline({ status, history }: OrderTimelineProps) {
  if (status === "cancelled") {
    return (
      <p className="rounded-card border border-danger/30 bg-danger/5 p-4 text-body text-danger">
        {STATUS_DETAILS.cancelled}
      </p>
    );
  }

  const current = STATUS_STEPS.indexOf(status);
  return (
    <ol>
      {STATUS_STEPS.map((step, index) => {
        const reached = index <= current;
        const isLast = index === STATUS_STEPS.length - 1;
        const at = reached ? history.filter((entry) => entry.to_status === step).pop()?.at : undefined;
        return (
          <li key={step} className="flex gap-4" aria-current={index === current ? "step" : undefined}>
            <div className="flex flex-col items-center">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-meta font-semibold ${
                  reached ? "border-leaf bg-leaf text-white" : "border-line bg-white text-muted"
                }`}
              >
                {reached ? <Check size={16} strokeWidth={2.5} aria-hidden="true" /> : index + 1}
              </span>
              {!isLast && <span className={`w-0.5 flex-1 ${index < current ? "bg-leaf" : "bg-line"}`} />}
            </div>
            <div className={`min-w-0 pt-1 ${isLast ? "" : "pb-6"}`}>
              <p className={`text-body-lg ${index === current ? "font-semibold" : "font-medium"} ${reached ? "text-ink" : "text-muted"}`}>
                {STATUS_LABELS[step]}
              </p>
              {at && <p className="text-meta text-muted">{formatDateTime(at)}</p>}
              {index === current && <p className="mt-1 text-body text-muted">{STATUS_DETAILS[step]}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
