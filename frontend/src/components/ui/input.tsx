import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "w-full rounded-xl border border-[#d7e3ea] bg-white px-3 py-2.5 text-sm font-medium text-ink outline-none transition focus:border-aqua focus:ring-4 focus:ring-aqua/15 disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}
