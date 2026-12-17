"use client";

import { useEffect, useRef } from "react";
import { drawScene, duration } from "./demo-scene";

export function BoardDemo() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let elapsed = duration / 2;
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;

    const observer = new ResizeObserver(() => {
      const scale = Math.min(window.devicePixelRatio, 2);
      element.width = Math.round(element.clientWidth * scale);
      element.height = Math.round(element.width / 2);
      ctx.setTransform(element.width / 900, 0, 0, element.height / 450, 0, 0);
      drawScene(ctx, elapsed);
    });
    observer.observe(element);

    let frame = 0;
    let previous = performance.now();
    const animate = (now: number) => {
      elapsed += Math.min(64, now - previous);
      previous = now;
      drawScene(ctx, elapsed);
      frame = requestAnimationFrame(animate);
    };
    const syncMotion = () => {
      cancelAnimationFrame(frame);
      if (motion.matches) {
        elapsed = duration / 2;
        drawScene(ctx, elapsed);
      } else {
        previous = performance.now();
        frame = requestAnimationFrame(animate);
      }
    };
    syncMotion();
    motion.addEventListener("change", syncMotion);
    return () => {
      motion.removeEventListener("change", syncMotion);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <canvas
      ref={canvas}
      width={900}
      height={450}
      className="block aspect-[2/1] w-full"
      aria-label="A cursor arranges a Riviera poster and resizes a sailboat illustration alongside a color palette and campaign notes."
    />
  );
}
