"use client";

import { useEffect, useRef } from "react";
import { createSceneRenderer } from "./demo-scene";
import { compactWidth, stillFrame } from "./demo-timeline";

export function BoardDemo() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let elapsed = 0;
    let width = 900;
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;

    const renderer = () => createSceneRenderer(ctx, getComputedStyle(element));
    let drawScene = renderer();
    const themeObserver = new MutationObserver(() => {
      drawScene = renderer();
      drawScene(elapsed, width);
    });
    themeObserver.observe(document.documentElement, {
      attributeFilter: ["class"],
    });

    const observer = new ResizeObserver(() => {
      const scale = Math.min(window.devicePixelRatio, 2);
      element.width = Math.round(element.clientWidth * scale);
      width = element.clientWidth < 600 ? compactWidth : 900;
      element.height = Math.round((element.width * 450) / width);
      ctx.setTransform(element.width / width, 0, 0, element.height / 450, 0, 0);
      drawScene(elapsed, width);
    });
    observer.observe(element);

    let frame = 0;
    let previous = performance.now();
    const animate = (now: number) => {
      elapsed += Math.min(64, now - previous);
      previous = now;
      drawScene(elapsed, width);
      frame = requestAnimationFrame(animate);
    };
    const syncMotion = () => {
      cancelAnimationFrame(frame);
      if (motion.matches) {
        elapsed = stillFrame;
        drawScene(elapsed, width);
      } else {
        previous = performance.now();
        frame = requestAnimationFrame(animate);
      }
    };
    syncMotion();
    motion.addEventListener("change", syncMotion);
    return () => {
      motion.removeEventListener("change", syncMotion);
      themeObserver.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <canvas
      ref={canvas}
      width={900}
      height={450}
      className="relative block aspect-[64/45] w-full min-[666px]:aspect-[2/1]"
      aria-label="A cursor adds a coastal illustration, reveals its brand colors in Palette, asks chat for a vintage travel font and adds the suggested link beside a Riviera poster."
    />
  );
}
