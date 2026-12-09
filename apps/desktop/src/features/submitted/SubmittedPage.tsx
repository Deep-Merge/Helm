import { Send } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";

export function SubmittedPage() {
  return (
    <div className="mx-auto w-full max-w-[920px] px-10 pt-4">
      <EmptyState
        icon={Send}
        title="Submitted is being rebuilt"
        description="Your submitted bids will appear here after Find projects is done."
      />
    </div>
  );
}
