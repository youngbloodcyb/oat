"use client";

import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

/** Topbar search trigger, hinting at the ⌘K shortcut that also opens it. */
export function SearchButton(props: ComponentProps<"button">) {
  return (
    <Button variant="outline" size="sm" {...props}>
      <MagnifyingGlassIcon />
      Search
      <kbd className="ml-1 font-sans text-[0.625rem] tracking-widest text-muted-foreground">
        ⌘K
      </kbd>
    </Button>
  );
}
