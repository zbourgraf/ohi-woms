"use client";

import { useLayoutEffect, useRef } from "react";

/** The scrolling box around the hour grid. Opens at the start of the work day, like Outlook. */
export function TimeGridScroller({
  scrollTo,
  className,
  children,
}: {
  /** Pixels from the top of the grid to show first. */
  scrollTo: number;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = scrollTo;
  }, [scrollTo]);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
