export type Student = {
  id: string;
  name: string;
  gender: string;
  grade: number;
  math: number;
  science: number;
  english: number;
  total: number;
  totalWasFixed: boolean;
  issues: string[];
};

export type CleanReport = {
  rawRows: number;
  duplicatesRemoved: number;
  droppedRows: number;
  totalsRecalculated: number;
  imputedMarks: number;
  normalizedFields: number;
  genderCounts: Record<string, number>;
  gradeCounts: Record<number, number>;
};

export type CleanResult = { students: Student[]; report: CleanReport };

const KEY_ALIASES: Record<string, keyof Omit<Student, "id" | "totalWasFixed" | "issues">> = {
  name: "name",
  studentname: "name",
  fullname: "name",
  gender: "gender",
  sex: "gender",
  grade: "grade",
  class: "grade",
  gradelevel: "grade",
  math: "math",
  maths: "math",
  mathematics: "math",
  science: "science",
  sci: "science",
  english: "english",
  eng: "english",
  total: "total",
  totalmarks: "total",
  totalscore: "total",
};

const normKey = (k: string) => k.toLowerCase().replace(/[^a-z]/g, "");

const GENDER_MAP: Record<string, string> = {
  'male': 'Male', 'Male': 'Male', 'M': 'Male', 'm': 'Male',
  'female': 'Female', 'Female': 'Female', 'F': 'Female', 'f': 'Female'
};

function titleCase(value: string) {
  return value
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function cleanName(raw: string) {
  const cleaned = raw
    .replace(/'/g, "")
    .replace(/"/g, "")
    .trim();
  return titleCase(cleaned);
}

function cleanGender(raw: string) {
  const trimmed = raw.trim();
  return GENDER_MAP[trimmed] ?? 'Unknown';
}

function cleanGrade(raw: string): number {
  const str = raw.replace(/Grade/g, "").trim();
  const parsed = parseInt(str, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Parse a mark: strips 'marks', converts to integer. Returns null if missing. */
function parseMark(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).replace(/marks/g, "").trim();
  if (!str || /^(na|n\/a|nan|null|-|--|missing|absent)$/i.test(str)) return null;
  const parsed = parseInt(str, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

export function cleanStudents(rows: Record<string, unknown>[]): CleanResult {
  const report: CleanReport = {
    rawRows: rows.length,
    duplicatesRemoved: 0,
    droppedRows: 0,
    totalsRecalculated: 0,
    imputedMarks: 0,
    normalizedFields: 0,
    genderCounts: {},
    gradeCounts: {},
  };

  type Draft = {
    name: string;
    gender: string;
    grade: number;
    math: number | null;
    science: number | null;
    english: number | null;
    total: number | null;
    issues: string[];
  };

  const drafts: Draft[] = [];

  for (const row of rows) {
    const mapped: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      const target = KEY_ALIASES[normKey(key)];
      if (target) mapped[target] = value;
    }

    const rawName = String(mapped['name'] ?? "").trim();
    const name = cleanName(rawName);
    if (!name) {
      report.droppedRows += 1;
      continue;
    }
    if (name !== rawName) report.normalizedFields += 1;

    const gender = cleanGender(String(mapped['gender'] ?? ""));
    if (gender !== String(mapped['gender'] ?? "").trim()) report.normalizedFields += 1;
    const grade = cleanGrade(String(mapped['grade'] ?? ""));
    if (grade !== Number(mapped['grade'] ?? 0)) report.normalizedFields += 1;

    const issues: string[] = [];
    const math = parseMark(mapped['math']);
    const science = parseMark(mapped['science']);
    const english = parseMark(mapped['english']);

    if (math === null || science === null || english === null) issues.push("Missing marks imputed");

    drafts.push({
      name,
      gender,
      grade,
      math,
      science,
      english,
      total: parseMark(mapped['total']),
      issues,
    });
  }

  // Kept all drafts directly, removing the deduplication logic.
  const kept = drafts;

  // Subject means (rounded) used to impute missing marks.
  const meanOf = (pick: (d: Draft) => number | null) => {
    const values = kept.map(pick).filter((v): v is number => v !== null);
    if (!values.length) return 0;
    return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  };
  const means = {
    math: meanOf((d) => d.math),
    science: meanOf((d) => d.science),
    english: meanOf((d) => d.english),
  };

  const students: Student[] = kept.map((draft, index) => {
    let imputed = 0;
    const math = draft.math ?? ((imputed += 1), means.math);
    const science = draft.science ?? ((imputed += 1), means.science);
    const english = draft.english ?? ((imputed += 1), means.english);
    report.imputedMarks += imputed;

    const total = math + science + english;
    const totalWasFixed = draft.total === null || draft.total !== total;
    if (totalWasFixed) {
      report.totalsRecalculated += 1;
      draft.issues.push(draft.total === null ? "Total computed" : "Total corrected");
    }

    return {
      id: `${index}-${draft.name.toLowerCase().replace(/\s+/g, "-")}`,
      name: draft.name,
      gender: draft.gender,
      grade: draft.grade,
      math,
      science,
      english,
      total,
      totalWasFixed,
      issues: [...new Set(draft.issues)],
    };
  });

  students.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  // Compute aggregates for the report
  for (const s of students) {
    report.genderCounts[s.gender] = (report.genderCounts[s.gender] ?? 0) + 1;
    report.gradeCounts[s.grade] = (report.gradeCounts[s.grade] ?? 0) + 1;
  }

  return { students, report };
}

export function toCsv(students: Student[]) {
  const header = ["Name", "Gender", "Grade", "Math", "Science", "English", "Total"];
  const escape = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [header.join(",")];
  for (const s of students) {
    lines.push([s.name, s.gender, s.grade, s.math, s.science, s.english, s.total].map(escape).join(","));
  }
  return lines.join("\n");
}

export function toCsvWithStatus(students: Student[], debarred: Set<string>) {
  const header = ["Name", "Gender", "Grade", "Math", "Science", "English", "Total", "Status"];
  const escape = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [header.join(",")];
  for (const s of students) {
    const status = debarred.has(s.id) ? "Debarred" : "Active";
    lines.push(
      [s.name, s.gender, s.grade, s.math, s.science, s.english, s.total, status]
        .map(escape)
        .join(","),
    );
  }
  return lines.join("\n");
}
