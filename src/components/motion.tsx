"use client";

import { animate, splitText, stagger, utils } from "animejs";
import { useEffect, useRef } from "react";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs `start` once, the first time the element scrolls into view. */
function whenVisible(el: Element, start: () => void, rootMargin = "0px 0px -12% 0px"): () => void {
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      start();
    },
    { rootMargin },
  );
  io.observe(el);
  return () => io.disconnect();
}

/** Headline whose words slide up out of a clipped line, one after another. */
export function SplitHeadline({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced()) return;
    const split = splitText(el, { words: { wrap: "clip" } });
    utils.set(split.words, { y: "105%" });
    el.style.visibility = "visible";
    const anim = animate(split.words, {
      y: "0%",
      duration: 900,
      delay: stagger(45, { start: 80 }),
      ease: "out(4)",
    });
    return () => {
      anim.revert();
      split.revert();
    };
  }, []);
  return (
    <h1 ref={ref} className={`gg-split ${className}`}>
      {children}
    </h1>
  );
}

/** Children marked `data-reveal` rise into place in order when the container scrolls into view. */
export function Reveal({ children, className = "", as: Tag = "div" }: { children: React.ReactNode; className?: string; as?: "div" | "section" | "ol" }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const items = el.querySelectorAll<HTMLElement>("[data-reveal]");
    if (reduced() || items.length === 0) return;
    const hidden = Array.from(items).filter((item) => {
      const r = item.getBoundingClientRect();
      return r.top >= window.innerHeight || r.bottom <= 0;
    });
    if (hidden.length === 0) return;
    utils.set(hidden, { opacity: 0, y: 18 });
    let anim: ReturnType<typeof animate> | undefined;
    const trigger = hidden.length === items.length ? el : hidden[0];
    const stop = whenVisible(trigger, () => {
      anim = animate(hidden, { opacity: 1, y: 0, duration: 800, delay: stagger(70), ease: "out(3)" });
    });
    return () => {
      stop();
      anim?.revert();
      utils.set(hidden, { opacity: 1, y: 0 });
    };
  }, []);
  return (
    <Tag ref={ref as React.Ref<never>} className={className}>
      {children}
    </Tag>
  );
}

/** A signed percentage that counts up from zero once visible. */
export function CountUp({ value, decimals = 1, suffix = "%", className = "" }: { value: number; decimals?: number; suffix?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const text = (v: number) => {
    const s = Math.abs(v).toFixed(decimals);
    if (Number(s) === 0) return `${s}${suffix}`;
    return `${v < 0 ? "-" : "+"}${s}${suffix}`;
  };
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced()) return;
    const state = { v: 0 };
    el.textContent = text(0);
    let anim: ReturnType<typeof animate> | undefined;
    const stop = whenVisible(el, () => {
      anim = animate(state, {
        v: value,
        duration: 700,
        ease: "out(4)",
        onUpdate: () => {
          el.textContent = text(state.v);
        },
      });
    });
    return () => {
      stop();
      anim?.pause();
      el.textContent = text(value);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, decimals, suffix]);
  return (
    <span ref={ref} className={className}>
      {text(value)}
    </span>
  );
}
