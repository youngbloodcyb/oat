import Link from "next/link";
import { AppTopbar } from "@/components/app-topbar";
import { Button } from "@/components/ui/button";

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
      </main>
    </div>
  );
}
