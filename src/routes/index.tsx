import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { Download, FileSpreadsheet, RotateCcw, Search, Upload } from "lucide-react";
import { toast } from "sonner";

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
import { cleanStudents, toCsv, type CleanReport, type Student } from "@/lib/clean-students";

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

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="panel p-4">
      <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold text-foreground">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Index() {
  const [students, setStudents] = useState<Student[]>([]);
  const [report, setReport] = useState<CleanReport | null>(null);
  const [debarred, setDebarred] = useState<Set<string>>(new Set());
  const [minTotal, setMinTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [fileName, setFileName] = useState("");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback((file: File) => {
    const started = performance.now();
    Papa.parse<Record<string, unknown>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: ({ data }) => {
        const { students: cleaned, report: rep } = cleanStudents(data);
        if (!cleaned.length) {
          toast.error("No usable student rows found in that file.");
          return;
        }
        setStudents(cleaned);
        setReport(rep);
        setDebarred(new Set());
        setFileName(file.name);
        toast.success(
          `Cleaned ${cleaned.length} students in ${Math.max(1, Math.round(performance.now() - started))} ms`,
        );
      },
      error: () => toast.error("Could not read that file. Please upload a CSV."),
    });
  }, []);

  const toggleDebar = (id: string) =>
    setDebarred((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const shortlist = useMemo(
    () =>
      students.filter(
        (s) =>
          !debarred.has(s.id) &&
          s.total >= minTotal &&
          (!query || s.name.toLowerCase().includes(query.toLowerCase())),
      ),
    [students, debarred, minTotal, query],
  );

  const avg = (pick: (s: Student) => number) =>
    shortlist.length
      ? (shortlist.reduce((a, s) => a + pick(s), 0) / shortlist.length).toFixed(1)
      : "—";

  const exportCsv = () => {
    const blob = new Blob([toCsv(shortlist)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shortlist-min-${minTotal}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${shortlist.length} students`);
  };

  const reset = () => {
    setStudents([]);
    setReport(null);
    setDebarred(new Set());
    setMinTotal(0);
    setQuery("");
    setFileName("");
  };

  return (
    <div className="min-h-screen">
      <Toaster />
      <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:py-14">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge variant="secondary" className="mb-3 uppercase tracking-widest">
              Student data pipeline
            </Badge>
            <h1 className="text-4xl font-semibold sm:text-5xl">Shortlist Studio</h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">
              Upload a raw marks sheet. It is cleaned instantly — duplicates merged, typos
              normalised, missing marks imputed and totals recalculated — then filter, debar and
              export your shortlist.
            </p>
          </div>
          {students.length > 0 && (
            <Button variant="outline" onClick={reset}>
              <RotateCcw /> Start over
            </Button>
          )}
        </header>

        <section className="mt-8">
          <label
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
            className={`panel flex cursor-pointer flex-col items-center justify-center gap-2 px-6 py-10 text-center transition-colors ${
              dragging ? "border-primary bg-secondary" : "hover:bg-secondary/60"
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
                e.target.value = "";
              }}
            />
            <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Upload className="size-5" />
            </span>
            <span className="font-display text-lg font-semibold">
              {fileName || "Drop your student CSV here"}
            </span>
            <span className="text-xs text-muted-foreground">
              Expected columns: Name, Gender, Grade, Math, Science, English, Total
            </span>
          </label>
        </section>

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
              hint={`${report.duplicatesRemoved} duplicates merged`}
            />
            <Stat
              label="Totals fixed"
              value={String(report.totalsRecalculated)}
              hint="recalculated from subject marks"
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
            <section className="panel mt-6 flex flex-wrap items-end gap-5 p-5">
              <div className="w-40">
                <Label htmlFor="min-total">Minimum total score</Label>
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
              <div className="min-w-52 flex-1">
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
              <Button onClick={exportCsv} disabled={!shortlist.length}>
                <Download /> Export shortlist
              </Button>
            </section>

            <section className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Matched" value={String(shortlist.length)} hint={`of ${students.length} students`} />
              <Stat label="Avg total" value={avg((s) => s.total)} hint="out of 300" />
              <Stat label="Avg math" value={avg((s) => s.math)} />
              <Stat label="Debarred" value={String(debarred.size)} hint="excluded in real time" />
            </section>

            <section className="panel mt-6 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <FileSpreadsheet className="size-4 text-primary" /> Cleaned dataset
                </h2>
                <p className="text-xs text-muted-foreground">
                  Toggle a student to Debarred to remove them from the shortlist instantly.
                </p>
              </div>
              <div className="max-h-[32rem] overflow-auto">
                <Table>
                  <TableHeader className="sticky top-0 bg-card">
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
                          className={isDebarred ? "opacity-50" : matches ? "" : "text-muted-foreground"}
                        >
                          <TableCell className="font-medium">{s.name}</TableCell>
                          <TableCell>{s.gender}</TableCell>
                          <TableCell>{s.grade}</TableCell>
                          <TableCell className="text-right tabular-nums">{s.math}</TableCell>
                          <TableCell className="text-right tabular-nums">{s.science}</TableCell>
                          <TableCell className="text-right tabular-nums">{s.english}</TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">
                            {s.total}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {s.issues.map((issue) => (
                                <Badge key={issue} variant="outline" className="text-[10px]">
                                  {issue}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-2">
                              <span
                                className={`text-xs font-medium ${isDebarred ? "text-destructive" : "text-muted-foreground"}`}
                              >
                                {isDebarred ? "Debarred" : "Active"}
                              </span>
                              <Switch
                                checked={!isDebarred}
                                onCheckedChange={() => toggleDebar(s.id)}
                                aria-label={`Toggle status for ${s.name}`}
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

            <section className="panel mt-6 overflow-hidden">
              <div className="border-b border-border px-5 py-4">
                <h2 className="text-lg font-semibold">
                  Live shortlist · total ≥ {minTotal}
                </h2>
              </div>
              {shortlist.length ? (
                <div className="max-h-96 overflow-auto">
                  <Table>
                    <TableHeader className="sticky top-0 bg-card">
                      <TableRow>
                        <TableHead className="w-12">#</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Grade</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shortlist.map((s, i) => (
                        <TableRow key={s.id}>
                          <TableCell className="tabular-nums text-muted-foreground">{i + 1}</TableCell>
                          <TableCell className="font-medium">{s.name}</TableCell>
                          <TableCell>{s.grade}</TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">
                            {s.total}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="px-5 py-8 text-center text-sm text-muted-foreground">
                  No students match the current threshold.
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
