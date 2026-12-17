import {
  ArticleIcon,
  ChatCircleIcon,
  MagnifyingGlassIcon,
  PaletteIcon,
  PlugsIcon,
  SparkleIcon,
} from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { AppTopbar } from "@/components/app-topbar";
import { Button } from "@/components/ui/button";

import { BoardDemo } from "./board-demo";

export default function WelcomePage() {
  return (
    <div className="relative min-h-svh">
      <AppTopbar
        left={
          <span className="flex items-center gap-2 font-mono text-sm font-medium uppercase">
            <span className="size-3 rounded-full bg-primary" />
            oat.club
          </span>
        }
        right={
          <Button asChild variant="ghost">
            <Link href="/login">Log in</Link>
          </Button>
        }
      />
      <main className="mx-auto flex max-w-5xl flex-col items-center px-4 pt-24 pb-10 text-center sm:px-8 sm:pt-28">
        <h1 className="text-4xl font-medium tracking-tight text-balance sm:text-6xl">
          A moodboard for every idea.
        </h1>
        <p className="mt-4 text-sm text-balance text-muted-foreground sm:text-base">
          Gather images, links, PDFs and notes on one shared canvas.
        </p>
        <Button asChild size="lg" className="mt-6 h-10 px-5 text-sm">
          <Link href="/login">
            Get started <span aria-hidden="true">→</span>
          </Link>
        </Button>
        <figure className="mt-10 w-full overflow-hidden rounded-xl border bg-card shadow-lg">
          <div
            aria-hidden="true"
            className="grid h-10 grid-cols-3 items-center border-b px-4 text-xs font-medium sm:text-sm"
          >
            <span className="justify-self-start font-mono uppercase">
              oat.club ←
            </span>
            <span>Riviera</span>
            <div className="flex items-center justify-end gap-3">
              <MagnifyingGlassIcon size={16} />
              <span className="size-5 rounded-full bg-primary" />
            </div>
          </div>
          <div className="relative bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[20px_20px]">
            <div
              aria-hidden="true"
              className="absolute top-1/2 left-[3%] flex -translate-y-1/2 flex-col gap-2 rounded-lg border bg-card p-1.5 text-xs shadow-md sm:gap-4 sm:p-2 sm:text-lg"
            >
              <ArticleIcon />
              <ChatCircleIcon />
              <SparkleIcon />
              <PaletteIcon />
              <PlugsIcon />
            </div>
            <BoardDemo />
          </div>
        </figure>
      </main>
    </div>
  );
}
