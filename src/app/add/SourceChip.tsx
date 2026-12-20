import { Play } from "lucide-react";
import type { ClipSource } from "@/lib/schema";

/** Where the clip came from, as a small chip under the page heading. "Example" for the bundled workout; nothing for pasted text. */
export default function SourceChip({ source, example = false }: { source: ClipSource | null; example?: boolean }) {
  if (example) return <p className="chip">Example</p>;
  if (!source) return null;
  return (
    <p className="chip">
      <Play size={14} aria-hidden="true" />
      {`@${source.handle} on TikTok`}
    </p>
  );
}
