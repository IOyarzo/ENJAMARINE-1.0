import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "../../lib/utils";

const badgeVariants = cva("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold", {
  variants: {
    tone: {
      neutral: "bg-foam text-sea",
      success: "bg-emerald-50 text-emerald-800",
      warning: "bg-amber-50 text-amber-800",
      danger: "bg-red-50 text-red-700",
      info: "bg-sky-50 text-sky-800",
    },
  },
  defaultVariants: { tone: "neutral" },
});

const TONES: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  active: "success",
  operational: "success",
  signed: "success",
  approved: "success",
  done: "success",
  received: "success",
  delivered: "success",
  closed: "success",
  pending: "warning",
  draft: "warning",
  review: "warning",
  assigned: "info",
  in_progress: "info",
  dispatched: "info",
  calculated: "info",
  leave: "warning",
  maintenance: "warning",
  observed: "warning",
  low: "warning",
  suspended: "danger",
  ended: "danger",
  expired: "danger",
  rejected: "danger",
  stopped: "danger",
  urgent: "danger",
  high: "danger",
};

export function statusTone(value: string) {
  return TONES[value] || "neutral";
}

export function Badge({ className, tone, ...props }: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
