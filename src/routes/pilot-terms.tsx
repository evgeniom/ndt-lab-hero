import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, legalHead } from "@/components/legal-page";

export const Route = createFileRoute("/pilot-terms")({
  head: () => legalHead("pilot-terms"),
  component: () => <LegalPage slug="pilot-terms" />,
});
