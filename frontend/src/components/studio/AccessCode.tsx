import { useId, useState } from "react";
import { SHEET } from "../../copy/home";
import { useView } from "../../copy/view";
import { accessCode, saveAccessCode } from "../../lib/access";

interface Props {
  // The server's verdict on the code this browser sends (GET /api/health `access.valid`).
  valid: boolean;
  // Called after the code was saved or cleared, so the page asks the server again.
  onChanged: () => void;
}

// The owner's access code: a field in Customize, kept in this browser only. It lifts the
// per-visitor limits and allows what a visitor may not do; it is never shown back.
export function AccessCode({ valid, onChanged }: Props) {
  const id = useId();
  const plain = useView() === "plain";
  const words = SHEET.access;
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState(() => accessCode() !== "");
  const save = () => {
    saveAccessCode(value);
    setSaved(value.trim() !== "");
    setValue("");
    onChanged();
  };
  const clear = value.trim() === "" && saved;
  return (
    <>
      <label className="sheet-field" htmlFor={id}>
        {plain ? words.label : "Have an access code?"}
      </label>
      <div className="sheet-row access-row">
        <input
          id={id}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={value}
          placeholder={
            saved
              ? plain
                ? words.saved
                : "Saved in this browser"
              : plain
                ? words.placeholder
                : "Optional"
          }
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="button" className="compact" onClick={save}>
          {plain
            ? clear
              ? words.clear
              : words.save
            : clear
              ? "Clear"
              : "Save"}
        </button>
      </div>
      <p className="sheet-note" role="status">
        {saved
          ? valid
            ? plain
              ? words.accepted
              : "Accepted. Your runs are not limited per visitor."
            : plain
              ? words.mismatch
              : "That code did not match this server's."
          : plain
            ? words.owner
            : "Only the site's owner has one."}
      </p>
    </>
  );
}
