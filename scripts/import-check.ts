/**
 * Dry-run validation of a historical workout CSV. Reads the file locally and
 * prints a reconciliation report. Sends nothing anywhere.
 *
 *   npm run import:check -- path/to/history.csv [--tz America/New_York] [--json]
 */
import { readFileSync } from "node:fs";
import { parseHistoryCsv } from "../src/lib/import/history";
import { normalizeHistory } from "../src/lib/import/normalize";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const tzIdx = args.indexOf("--tz");
const tz = tzIdx >= 0 ? args[tzIdx + 1] : undefined;
if (!file) {
  console.error("usage: npm run import:check -- <file.csv> [--tz <IANA zone>] [--json]");
  process.exit(2);
}

const { rows, report } = parseHistoryCsv(readFileSync(file, "utf8"), { fallbackTimeZone: tz });
const norm = await normalizeHistory(rows, { userId: "dry-run", source: file.split("/").pop()! });
const out = {
  ...report,
  issues: undefined,
  issue_counts: report.issues.reduce<Record<string, number>>((a, i) => ((a[`${i.level}:${i.code}`] = (a[`${i.level}:${i.code}`] ?? 0) + 1), a), {}),
  first_issues: report.issues.slice(0, 25),
  normalization: {
    activities: norm.activities.length,
    sets: norm.sets.length,
    skipped_rows: norm.skipped.length,
    by_category: norm.categoryCounts,
    unclassified_exercises: norm.unclassifiedExercises,
  },
};
if (args.includes("--json")) console.log(JSON.stringify(out, null, 2));
else {
  console.log(`Rows: ${report.totalRows}  valid: ${report.validRows}  rejected: ${report.rejectedRows}`);
  console.log(`Distinct timestamps: ${report.distinctTimestamps}  exercises: ${report.distinctExercises}  warm-ups: ${report.warmupRows}`);
  console.log(`Range: ${report.firstDate ?? "?"} → ${report.lastDate ?? "?"}`);
  console.log(`Issues:`, out.issue_counts);
  console.log(`Normalization: ${norm.activities.length} activities, ${norm.sets.length} sets, ${norm.skipped.length} raw-only`, norm.categoryCounts);
  if (norm.unclassifiedExercises.length) console.log(`Needs review: ${norm.unclassifiedExercises.join(", ")}`);
}
