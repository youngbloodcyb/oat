"use client";

import { PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { drawScene } from "./demo-scene";

export function BoardDemo() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(5800);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function syncMotion() {
      setPlaying(!motion.matches);
    }
    syncMotion();
    motion.addEventListener("change", syncMotion);
    return () => motion.removeEventListener("change", syncMotion);
  }, []);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;

    const observer = new ResizeObserver(() => {
      const scale = Math.min(window.devicePixelRatio, 2);
      element.width = Math.round(element.clientWidth * scale);
      element.height = Math.round(element.width / 2);
      ctx.setTransform(element.width / 900, 0, 0, element.height / 450, 0, 0);
      drawScene(ctx, elapsed.current);
    });
    observer.observe(element);

    let frame = 0;
    let previous = performance.now();
    const animate = (now: number) => {
      elapsed.current += Math.min(64, now - previous);
      previous = now;
      drawScene(ctx, elapsed.current);
      frame = requestAnimationFrame(animate);
    };
    if (playing) frame = requestAnimationFrame(animate);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [playing]);

  return (
    <>
      <canvas
        ref={canvas}
        width={900}
        height={450}
        className="block aspect-[2/1] w-full"
        aria-label="A cursor arranges a Riviera poster and resizes a sailboat illustration alongside a color palette and campaign notes."
      />
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        className="absolute right-2 bottom-2 bg-card"
        aria-label={playing ? "Pause demo" : "Play demo"}
        onClick={() => setPlaying(!playing)}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </Button>
    </>
  );
}
