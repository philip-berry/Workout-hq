"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Numeric input that keeps the raw text while typing (so "1." works) and
 * reports a parsed number (or null when empty). Uses the iOS numeric keypad.
 */
export function NumInput({
  value,
  onChange,
  integer,
  placeholder,
  className,
  ariaLabel,
  min = 0,
}: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  integer?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  min?: number;
}) {
  const fmt = (v: number | null | undefined) => (v == null ? "" : String(v));
  const [text, setText] = useState(fmt(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync external value when not editing
    if (!focused) setText(fmt(value));
  }, [value, focused]);
  return (
    <input
      type="text"
      inputMode={integer ? "numeric" : "decimal"}
      pattern={integer ? "[0-9]*" : "[0-9]*[.,]?[0-9]*"}
      enterKeyHint="next"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={text}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onBlur={() => setFocused(false)}
      onChange={(e) => {
        const t = e.target.value.replace(",", ".");
        if (t !== "" && !(integer ? /^\d*$/ : /^\d*\.?\d*$/).test(t)) return;
        setText(t);
        if (t === "" || t === ".") return onChange(null);
        const n = Number(t);
        if (Number.isFinite(n) && n >= min) onChange(n);
      }}
      className={cn(
        "h-11 w-full min-w-0 rounded-xl border border-input bg-transparent px-2 text-center text-base font-semibold tabular outline-none placeholder:text-muted-foreground/50 focus:border-ring focus:ring-2 focus:ring-ring/40",
        className,
      )}
    />
  );
}

/** Duration input accepting m:ss / h:mm:ss / seconds. */
export function DurationInput({
  value,
  onChange,
  placeholder = "m:ss",
  className,
  ariaLabel,
}: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const fmt = (v: number | null | undefined) => {
    if (v == null) return "";
    const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), s = Math.round(v % 60);
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  };
  const [text, setText] = useState(fmt(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync external value when not editing
    if (!focused) setText(fmt(value));
  }, [value, focused]);
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={text}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setText(fmt(value));
      }}
      onChange={(e) => {
        const t = e.target.value.replace(/[.,]/g, ":");
        if (!/^[\d:]*$/.test(t)) return;
        setText(t);
        if (!t) return onChange(null);
        const parts = t.split(":").filter((p) => p !== "");
        if (!parts.length || parts.length > 3) return;
        onChange(parts.reduce((a, p) => a * 60 + Number(p), 0));
      }}
      className={cn(
        "h-11 w-full min-w-0 rounded-xl border border-input bg-transparent px-2 text-center text-base font-semibold tabular outline-none placeholder:text-muted-foreground/50 focus:border-ring focus:ring-2 focus:ring-ring/40",
        className,
      )}
    />
  );
}
