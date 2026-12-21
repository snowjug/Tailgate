import { useView } from "../../copy/view";
import type { CaseReport } from "../../lib/caseReport";
import { CaseReportPlain } from "./CaseReportPlain";
import { CaseReportTechnical } from "./CaseReportTechnical";

// The report as the sheet draws it, in the words of the current view. Both say the same things
// from the same data: Technical in the builders' names, Plain in everyday words.
export function CaseReportBody({ report }: { report: CaseReport }) {
  return useView() === "plain" ? (
    <CaseReportPlain report={report} />
  ) : (
    <CaseReportTechnical report={report} />
  );
}
