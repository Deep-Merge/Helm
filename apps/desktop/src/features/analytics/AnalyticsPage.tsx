import { BarChart3 } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";

export function AnalyticsPage() {
  return (
    <EmptyState
      icon={BarChart3}
      title="Analytics is being rebuilt"
      description="Bids per month, win rate and top skills will appear here in a later step."
    />
  );
}
