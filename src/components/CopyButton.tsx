"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopyButtonProps {
  value: string;
  label?: string;
  className?: string;
  iconClassName?: string;
  title?: string;
}

export default function CopyButton({
  value,
  label,
  className = "",
  iconClassName = "h-3.5 w-3.5",
  title = "Copy to clipboard",
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy(e: React.MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API may be unavailable in non-secure contexts
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? "Copied!" : title}
      aria-label={copied ? "Copied" : title}
      className={`inline-flex items-center gap-1 rounded-md transition focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-500 ${
        copied
          ? "text-emerald-600 dark:text-emerald-300"
          : "text-slate-400 hover:text-slate-800 dark:text-slate-500 dark:hover:text-slate-200"
      } ${className}`}
    >
      {copied ? (
        <Check className={iconClassName} />
      ) : (
        <Copy className={iconClassName} />
      )}
      {label && <span>{copied ? "Copied" : label}</span>}
    </button>
  );
}
