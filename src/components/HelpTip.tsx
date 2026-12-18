"use client";
import { useEffect, useId, useRef, useState } from "react";

/** How long the text stays when the pointer crosses the gap between the icon and the text, so that the text can be read and selected. */
const GRACE = 150;

/** Whether the last thing the person did was press Tab: only then is a focus theirs, not the one a dialog gives its first control when it opens. */
let tabbing = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => { tabbing = e.key === "Tab"; }, true);
  window.addEventListener("pointerdown", () => { tabbing = false; }, true);
}

/**
 * A small info icon that tells more on hover, when Tab reaches it (not on the focus a click or a dialog gives) and on a tap, for what a label cannot say in a few words.
 * The icon is a button that the text describes (aria-describedby), and Escape takes the text away without closing a dialog around it.
 * Give it an id to let the field it is about point at the text too.
 */
export default function HelpTip({ label, id: given, children }: { label: string; id?: string; children: string }) {
  const own = useId();
  const id = given ?? own;
  const anchor = `--tip${own.replace(/[^a-z0-9]/gi, "")}`;
  const wrapper = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const timer = useRef<number>(undefined);
  const [open, setOpen] = useState(false);

  const show = () => {
    window.clearTimeout(timer.current);
    setOpen(true);
  };
  const hideSoon = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false), GRACE);
  };

  useEffect(() => {
    const el = tip.current;
    if (!el) return;
    if (open && !el.matches(":popover-open")) el.showPopover();
    if (!open && el.matches(":popover-open")) el.hidePopover();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    };
    const outside = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", escape, true);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", escape, true);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <span ref={wrapper} className="inline-flex align-middle" onMouseEnter={show} onMouseLeave={hideSoon}>
      <button
        type="button"
        className="tip-button"
        aria-label={label}
        aria-describedby={id}
        style={{ anchorName: anchor }}
        onFocus={() => tabbing && show()}
        onBlur={() => setOpen(false)}
        onClick={show}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <circle cx="8" cy="8" r="6.5" />
          <path d="M8 7.2v4M8 4.9v.01" />
        </svg>
      </button>
      <span ref={tip} id={id} role="tooltip" popover="manual" className="tip" style={{ positionAnchor: anchor }}>
        {children}
      </span>
    </span>
  );
}
