import * as DialogPrimitive from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-navy/45 backdrop-blur-[2px]" />
        <DialogPrimitive.Content className="fixed inset-0 z-50 grid place-items-center p-4 outline-none">
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className={cn("max-h-[90vh] w-full max-w-2xl overflow-auto rounded-3xl border border-[#d7e3ea] bg-white p-6 shadow-[0_24px_60px_rgba(8,38,61,.18)]", className)}
          >
            <DialogPrimitive.Title className="text-xl font-bold text-navy">{title}</DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="mt-1 text-sm text-[#5b717a]">{description}</DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
            )}
            {children}
          </motion.div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
