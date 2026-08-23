import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import {
  BarChart2,
  Download,
  FileSpreadsheet,
  Filter,
  Moon,
  RotateCcw,
  Search,
  Sun,
  Upload,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

import { Toaster } from "@/components/ui/sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  cleanStudents,
  toCsv,
  toCsvWithStatus,
  type CleanReport,
  type Student,
} from "@/lib/clean-students";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Student Shortlist Studio — Clean, Filter & Export Marks" },
      {
        name: "description",
        content:
          "Upload a raw student CSV, auto-clean duplicates and typos, filter by minimum total score, debar students live, and export the shortlist.",
      },
      { property: "og:title", content: "Student Shortlist Studio" },
      {
        property: "og:description",
        content:
          "Auto-cleaning student data pipeline with live minimum-score filtering, debar toggles and CSV export.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

// ─── Stat Card ───────────────────────────────────────────────────────────────
function Stat({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: "success" | "destructive" | "primary";
}) {
  const colorMap = {
    success: "text-success",
    destructive: "text-destructive",
    primary: "text-primary",
  };
  return (
    <div className="panel p-4 transition-all hover:shadow-md">
      <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
        {label}
      </p>
      <p
        className={`mt-1 font-display text-3xl font-semibold ${accent ? colorMap[accent] : "text-foreground"}`}
      >
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

// ─── Score Band Chart ─────────────────────────────────────────────────────────
const BANDS = [
  { label: "0–59", min: 0, max: 59 },
  { label: "60–119", min: 60, max: 119 },
  { label: "120–179", min: 120, max: 179 },
  { label: "180–239", min: 180, max: 239 },
  { label: "240–300", min: 240, max: 300 },
];

const BAND_COLORS = [
  "oklch(0.53 0.19 25)",
  "oklch(0.65 0.15 45)",
  "oklch(0.78 0.14 65)",
  "oklch(0.55 0.11 160)",
  "oklch(0.36 0.072 200)",
];

function ScoreChart({ students }: { students: Student[] }) {
  const data = BANDS.map((b, i) => ({
    name: b.label,
    count: students.filter((s) => s.total >= b.min && s.total <= b.max).length,
    color: BAND_COLORS[i],
  }));

  return (
    <div className="panel mt-6 p-5">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
        <BarChart2 className="size-4 text-primary" /> Score Distribution
      </h2>
      <ResponsiveContainer width="100%" height={160}>
        <BarChart data={data} barCategoryGap="25%">
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11, fill: "oklch(0.51 0.028 250)" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: "oklch(0.51 0.028 250)" }}
            axisLine={false}
            tickLine={false}
            width={24}
          />
          <Tooltip
            contentStyle={{
              background: "var(--color-card)",
              border: "1px solid var(--color-border)",
              borderRadius: "8px",
              fontSize: 12,
            }}
            cursor={{ fill: "oklch(0.51 0.028 250 / 0.07)" }}
          />
          <Bar dataKey="count" name="Students" radius={[4, 4, 0, 0]}>
            {data.map((entry, i) => (
              <Cell key={i} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
function Index() {
  const [students, setStudents] = useState<Student[]>([]);
  const [report, setReport] = useState<CleanReport | null>(null);
  const [debarred, setDebarred] = useState<Set<string>>(new Set());
  const [minTotal, setMinTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [fileName, setFileName] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [genderFilter, setGenderFilter] = useState<string[]>([]);
  const [gradeFilter, setGradeFilter] = useState<number[]>([]);
  const [darkMode, setDarkMode] = useState(() =>
    document.documentElement.classList.contains("dark"),
  );
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const handleFile = useCallback((file: File) => {
    setLoading(true);
    const started = performance.now();
    Papa.parse<Record<string, unknown>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: ({ data }) => {
        const { students: cleaned, report: rep } = cleanStudents(data);
        setLoading(false);
        if (!cleaned.length) {
          toast.error("No usable student rows found in that file.");
          return;
        }
        setStudents(cleaned);
        setReport(rep);
        setDebarred(new Set());
        setFileName(file.name);
        setGenderFilter([]);
        setGradeFilter([]);
        const elapsed = Math.max(1, Math.round(performance.now() - started));
        toast.success(
          `✓ Cleaned ${cleaned.length} students in ${elapsed} ms`,
        );
      },
      error: () => {
        setLoading(false);
        toast.error("Could not read that file. Please upload a valid CSV.");
      },
    });
  }, []);

  const toggleDebar = (id: string) =>
    setDebarred((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Unique genders + grades for filters
  const allGenders = useMemo(
    () => [...new Set(students.map((s) => s.gender))].sort(),
    [students],
  );
  const allGrades = useMemo(
    () => [...new Set(students.map((s) => s.grade))].sort((a, b) => a - b),
    [students],
  );

  const shortlist = useMemo(
    () =>
      students.filter(
        (s) =>
          !debarred.has(s.id) &&
          s.total >= minTotal &&
          (!query || s.name.toLowerCase().includes(query.toLowerCase())) &&
          (genderFilter.length === 0 || genderFilter.includes(s.gender)) &&
          (gradeFilter.length === 0 || gradeFilter.includes(s.grade)),
      ),
    [students, debarred, minTotal, query, genderFilter, gradeFilter],
  );

  const avg = (pick: (s: Student) => number) =>
    shortlist.length
      ? (shortlist.reduce((a, s) => a + pick(s), 0) / shortlist.length).toFixed(1)
      : "—";

  const exportShortlist = () => {
    const blob = new Blob([toCsv(shortlist)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shortlist-min-${minTotal}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${shortlist.length} students`);
  };

  const exportAll = () => {
    const blob = new Blob([toCsvWithStatus(students, debarred)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `all-students-with-status.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported all ${students.length} students with status`);
  };

  const reset = () => {
    setStudents([]);
    setReport(null);
    setDebarred(new Set());
    setMinTotal(0);
    setQuery("");
    setFileName("");
    setGenderFilter([]);
    setGradeFilter([]);
  };

  const toggleGender = (g: string) =>
    setGenderFilter((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g],
    );

  const toggleGrade = (g: number) =>
    setGradeFilter((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g],
    );

  return (
    <div className="min-h-screen">
      <Toaster />
      <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:py-14">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge variant="secondary" className="mb-3 uppercase tracking-widest">
              Student data pipeline
            </Badge>
            <h1 className="text-4xl font-semibold sm:text-5xl">Shortlist Studio</h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">
              Upload a raw marks sheet. It is cleaned instantly — duplicates merged, typos
              normalised, missing marks imputed and totals recalculated — then filter, debar
              and export your shortlist.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Toggle dark mode"
              id="dark-mode-toggle"
              onClick={() => setDarkMode((d) => !d)}
            >
              {darkMode ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
            {students.length > 0 && (
              <Button variant="outline" onClick={reset} id="reset-btn">
                <RotateCcw className="size-4" /> Start over
              </Button>
            )}
          </div>
        </header>

        {/* ── Upload Zone ─────────────────────────────────────────────────── */}
        <section className="mt-8">
          <label
            htmlFor="csv-upload"
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleFile(file);
            }}
            className={`panel flex cursor-pointer flex-col items-center justify-center gap-2 px-6 py-10 text-center transition-all ${
              dragging
                ? "border-primary bg-secondary ring-2 ring-primary/30"
                : loading
                  ? "border-primary/40 bg-secondary/60"
                  : "hover:bg-secondary/60"
            }`}
          >
            <input
              ref={inputRef}
              id="csv-upload"
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
                e.target.value = "";
              }}
            />
            <span
              className={`flex size-11 items-center justify-center rounded-full transition-colors ${loading ? "animate-pulse bg-primary/20" : "bg-primary/10"} text-primary`}
            >
              <Upload className="size-5" />
            </span>
            <span className="font-display text-lg font-semibold">
              {loading
                ? "Cleaning data…"
                : fileName
                  ? fileName
                  : "Drop your student CSV here or click to browse"}
            </span>
            <span className="text-xs text-muted-foreground">
              Expected columns: Name, Gender, Grade, Math, Science, English, Total
            </span>
            <a
              href="/sample-students.csv"
              download
              onClick={(e) => e.stopPropagation()}
              className="mt-1 inline-flex items-center gap-1 rounded-md bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground transition-colors hover:bg-secondary/80"
              id="download-sample-btn"
            >
              <Download className="size-3" /> Download sample dataset
            </a>
          </label>
        </section>

        {/* ── Cleaning Report ─────────────────────────────────────────────── */}
        {report && (
          <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Rows in file"
              value={String(report.rawRows)}
              hint={`${report.droppedRows} unusable dropped`}
            />
            <Stat
              label="Clean students"
              value={String(students.length)}
              hint="processed successfully"
              accent="success"
            />
            <Stat
              label="Totals fixed"
              value={String(report.totalsRecalculated)}
              hint="recalculated from subject marks"
              accent="primary"
            />
            <Stat
              label="Marks imputed"
              value={String(report.imputedMarks)}
              hint={`${report.normalizedFields} text fields normalised`}
            />
          </section>
        )}

        {students.length > 0 && (
          <>
            {/* ── Filters ─────────────────────────────────────────────────── */}
            <section className="panel mt-6 p-5">
              <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-muted-foreground">
                <Filter className="size-3.5" /> Filters & Controls
              </h2>
              <div className="flex flex-wrap items-end gap-4">
                {/* Min total */}
                <div className="w-36">
                  <Label htmlFor="min-total">Min total score</Label>
                  <Input
                    id="min-total"
                    type="number"
                    min={0}
                    max={300}
                    value={minTotal}
                    onChange={(e) => setMinTotal(Number(e.target.value) || 0)}
                    className="mt-1.5"
                  />
                </div>

                {/* Search */}
                <div className="min-w-48 flex-1">
                  <Label htmlFor="search">Search by name</Label>
                  <div className="relative mt-1.5">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="e.g. Aisha"
                      className="pl-9"
                    />
                  </div>
                </div>

                {/* Gender filter */}
                {allGenders.length > 0 && (
                  <div>
                    <Label className="block mb-1.5">Gender</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {allGenders.map((g) => (
                        <button
                          key={g}
                          id={`gender-filter-${g.toLowerCase()}`}
                          onClick={() => toggleGender(g)}
                          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                            genderFilter.includes(g)
                              ? "bg-primary text-primary-foreground"
                              : "bg-secondary text-secondary-foreground hover:bg-secondary/70"
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Grade filter */}
                {allGrades.length > 0 && (
                  <div>
                    <Label className="block mb-1.5">Grade</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {allGrades.map((g) => (
                        <button
                          key={g}
                          id={`grade-filter-${g}`}
                          onClick={() => toggleGrade(g)}
                          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                            gradeFilter.includes(g)
                              ? "bg-primary text-primary-foreground"
                              : "bg-secondary text-secondary-foreground hover:bg-secondary/70"
                          }`}
                        >
                          Grade {g}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Export buttons */}
                <div className="flex gap-2 ml-auto">
                  <Button
                    variant="outline"
                    onClick={exportAll}
                    id="export-all-btn"
                  >
                    <Download className="size-4" /> All + Status
                  </Button>
                  <Button
                    onClick={exportShortlist}
                    disabled={!shortlist.length}
                    id="export-shortlist-btn"
                  >
                    <Download className="size-4" /> Export shortlist
                  </Button>
                </div>
              </div>
            </section>

            {/* ── Summary Stats ────────────────────────────────────────────── */}
            <section className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <Stat
                label="Matched"
                value={String(shortlist.length)}
                hint={`of ${students.length} students`}
                accent="success"
              />
              <Stat label="Avg total" value={avg((s) => s.total)} hint="out of 300" />
              <Stat label="Avg math" value={avg((s) => s.math)} hint="out of 100" />
              <Stat label="Avg science" value={avg((s) => s.science)} hint="out of 100" />
              <Stat label="Avg english" value={avg((s) => s.english)} hint="out of 100" />
              <Stat
                label="Debarred"
                value={String(debarred.size)}
                hint="excluded in real time"
                accent={debarred.size > 0 ? "destructive" : undefined}
              />
            </section>

            {/* ── Score Distribution Chart ────────────────────────────────── */}
            <ScoreChart students={shortlist} />

            {/* ── Cleaned Dataset Table ────────────────────────────────────── */}
            <section className="panel mt-6 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <FileSpreadsheet className="size-4 text-primary" /> Cleaned dataset
                  <Badge variant="secondary" className="ml-1 text-xs tabular-nums">
                    {students.length} rows
                  </Badge>
                </h2>
                <p className="text-xs text-muted-foreground">
                  Toggle a student to Debarred to remove them from the shortlist instantly.
                </p>
              </div>
              <div className="max-h-[32rem] overflow-auto">
                <Table>
                  <TableHeader className="sticky top-0 bg-card z-10">
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Gender</TableHead>
                      <TableHead>Grade</TableHead>
                      <TableHead className="text-right">Math</TableHead>
                      <TableHead className="text-right">Science</TableHead>
                      <TableHead className="text-right">English</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Notes</TableHead>
                      <TableHead className="text-right">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {students.map((s) => {
                      const isDebarred = debarred.has(s.id);
                      const matches = shortlist.some((m) => m.id === s.id);
                      return (
                        <TableRow
                          key={s.id}
                          className={
                            isDebarred
                              ? "opacity-40"
                              : matches
                                ? ""
                                : "text-muted-foreground"
                          }
                        >
                          <TableCell className="font-medium">{s.name}</TableCell>
                          <TableCell>
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                                s.gender === "Female"
                                  ? "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300"
                                  : s.gender === "Male"
                                    ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                                    : "bg-secondary text-secondary-foreground"
                              }`}
                            >
                              {s.gender}
                            </span>
                          </TableCell>
                          <TableCell>Grade {s.grade}</TableCell>
                          <TableCell className="text-right tabular-nums">{s.math}</TableCell>
                          <TableCell className="text-right tabular-nums">{s.science}</TableCell>
                          <TableCell className="text-right tabular-nums">{s.english}</TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">
                            <span
                              className={
                                s.total >= 240
                                  ? "text-success"
                                  : s.total >= 150
                                    ? "text-foreground"
                                    : "text-destructive"
                              }
                            >
                              {s.total}
                            </span>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {s.issues.map((issue) => (
                                <Badge
                                  key={issue}
                                  variant="outline"
                                  className="text-[10px] whitespace-nowrap"
                                >
                                  {issue}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-2">
                              <span
                                className={`text-xs font-medium ${
                                  isDebarred
                                    ? "text-destructive"
                                    : "text-muted-foreground"
                                }`}
                              >
                                {isDebarred ? "Debarred" : "Active"}
                              </span>
                              <Switch
                                checked={!isDebarred}
                                onCheckedChange={() => toggleDebar(s.id)}
                                aria-label={`Toggle status for ${s.name}`}
                                id={`toggle-${s.id}`}
                              />
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </section>

            {/* ── Live Shortlist Table ──────────────────────────────────────── */}
            <section className="panel mt-6 overflow-hidden">
              <div className="border-b border-border px-5 py-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <Users className="size-4 text-primary" />
                  Live shortlist
                  <span className="text-muted-foreground">·</span>
                  <span className="text-base font-normal text-muted-foreground">
                    total ≥ {minTotal}
                    {genderFilter.length > 0 && ` · ${genderFilter.join(", ")}`}
                    {gradeFilter.length > 0 && ` · ${gradeFilter.map(g => `Grade ${g}`).join(", ")}`}
                  </span>
                </h2>
                <Badge variant="secondary" className="tabular-nums">
                  {shortlist.length} matched
                </Badge>
              </div>
              {shortlist.length ? (
                <div className="max-h-96 overflow-auto">
                  <Table>
                    <TableHeader className="sticky top-0 bg-card z-10">
                      <TableRow>
                        <TableHead className="w-10">#</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Gender</TableHead>
                        <TableHead>Grade</TableHead>
                        <TableHead className="text-right">Math</TableHead>
                        <TableHead className="text-right">Science</TableHead>
                        <TableHead className="text-right">English</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shortlist.map((s, i) => (
                        <TableRow key={s.id}>
                          <TableCell className="tabular-nums text-muted-foreground">
                            {i + 1}
                          </TableCell>
                          <TableCell className="font-medium">{s.name}</TableCell>
                          <TableCell>
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                                s.gender === "Female"
                                  ? "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300"
                                  : s.gender === "Male"
                                    ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                                    : "bg-secondary text-secondary-foreground"
                              }`}
                            >
                              {s.gender}
                            </span>
                          </TableCell>
                          <TableCell>Grade {s.grade}</TableCell>
                          <TableCell className="text-right tabular-nums">{s.math}</TableCell>
                          <TableCell className="text-right tabular-nums">{s.science}</TableCell>
                          <TableCell className="text-right tabular-nums">{s.english}</TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">
                            <span
                              className={
                                s.total >= 240
                                  ? "text-success"
                                  : s.total >= 150
                                    ? "text-foreground"
                                    : "text-destructive"
                              }
                            >
                              {s.total}
                            </span>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="px-5 py-8 text-center text-sm text-muted-foreground">
                  No students match the current filters.
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
