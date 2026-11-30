"use client";

import Lenis from "lenis";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

/** Global motion setup: lazy feature bundle, user-respecting reduced motion, Lenis (G1). */
export function MotionProvider({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const pathname = usePathname();
  const lenisRef = useRef<Lenis | null>(null);
  const lastPath = useRef(pathname);
  const poppedTo = useRef<string | null>(null);

  useEffect(() => {
    if (reduce) return;
    const lenis = new Lenis({ lerp: 0.1, anchors: true });
    lenisRef.current = lenis;
    let frame = requestAnimationFrame(function raf(time) {
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    });
    return () => {
      cancelAnimationFrame(frame);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [reduce]);

  // Back/forward keeps the position the browser restores; every other page change starts at the top.
  useEffect(() => {
    const mark = () => {
      poppedTo.current = window.location.pathname;
    };
    window.addEventListener("popstate", mark);
    return () => window.removeEventListener("popstate", mark);
  }, []);

  // A scroll still easing when the page changes would carry on to its old target and drop the
  // visitor at the bottom of the new page, so the animation is ended here as well. Layout effect:
  // it has to run before Lenis's next frame, which would undo the position Next.js just set.
  useLayoutEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    const keep = poppedTo.current === window.location.pathname || window.location.hash !== "";
    poppedTo.current = null;
    const lenis = lenisRef.current;
    if (!lenis) {
      if (!keep) window.scrollTo({ top: 0, behavior: "instant" });
    } else if (keep) {
      // Ends the easing where the browser has put the page. Not scrollTo: Lenis would clamp
      // the position to the previous page's height until it has measured the new one.
      lenis.stop();
      lenis.start();
    } else {
      lenis.scrollTo(0, { immediate: true, force: true });
    }
  }, [pathname]);

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion={reduce ? "always" : "never"}>{children}</MotionConfig>
    </LazyMotion>
  );
}
