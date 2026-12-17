import { Plus } from "lucide-react";
import { countermeasureLabel, failureClassLabel } from "../../lib/labels";
import { classOfTest, glyphIconOf } from "../../lib/scene";
import { GLYPH_ICON, countermeasureIcon } from "../hero/glyphs";

export function ProtectionChip({
  id,
  added = false,
}: {
  id: string;
  added?: boolean;
}) {
  const Icon = countermeasureIcon(id);
  return (
    <span
      className="chip protection"
      data-added={added}
      title={added ? "Added in this revision" : undefined}
    >
      {added ? (
        <Plus size={14} aria-hidden="true" />
      ) : (
        <Icon size={14} aria-hidden="true" />
      )}
      {countermeasureLabel(id)}
    </span>
  );
}

// An attack: the icon of the failure class it belongs to, then the test id.
export function AttackChip({ testId }: { testId: string }) {
  const failureClass = classOfTest(testId);
  const Icon = GLYPH_ICON[glyphIconOf(failureClass)];
  return (
    <span
      className="chip attack"
      title={failureClass ? failureClassLabel(failureClass) : undefined}
    >
      <Icon size={14} aria-hidden="true" />
      <span className="mono">{testId}</span>
    </span>
  );
}
