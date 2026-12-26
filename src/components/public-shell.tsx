import { Link } from "@tanstack/react-router";
import { FlaskConical } from "lucide-react";
import type { ReactNode } from "react";

export function BrandMark() {
  return (
    <Link to="/" className="flex items-center gap-3">
      <span className="grid size-9 place-items-center rounded-sm bg-primary text-primary-foreground"><FlaskConical className="size-5" /></span>
      <span className="font-bold tracking-[0.18em]">LAB MASTER</span>
    </Link>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-5 py-6 text-xs text-muted-foreground">
        <span>Lab Master · for non-destructive testing laboratories</span>
        <nav className="ml-auto flex flex-wrap gap-x-5 gap-y-2">
          <Link to="/pilot-terms" className="hover:text-foreground">Pilot terms (draft)</Link>
          <Link to="/privacy" className="hover:text-foreground">Privacy (draft)</Link>
          <Link to="/dpa" className="hover:text-foreground">DPA (draft)</Link>
          <Link to="/status" className="hover:text-foreground">Status</Link>
          <Link to="/changelog" className="hover:text-foreground">Changelog</Link>
        </nav>
      </div>
    </footer>
  );
}

/** Frame of the public pages other than the landing: brand, a way back, a sign-in link and the common footer. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground" lang="en">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5">
          <BrandMark />
          <div className="ml-auto flex items-center gap-2">
            <Link to="/" className="rounded-sm px-3 py-2 text-sm text-muted-foreground hover:text-foreground">Home</Link>
            <Link to="/app" className="rounded-sm border px-3 py-2 text-sm font-medium hover:bg-accent">Sign in</Link>
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}
