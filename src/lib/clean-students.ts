export type Student = {
  id: string;
  name: string;
  gender: string;
  grade: string;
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
  m: "Male",
  male: "Male",
  mal: "Male",
  maie: "Male",
  boy: "Male",
  f: "Female",
  female: "Female",
  femal: "Female",
  femaie: "Female",
  girl: "Female",
  o: "Other",
  other: "Other",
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
  return titleCase(
    raw
      .replace(/[^A-Za-z .'-]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

function cleanGender(raw: string) {
  const key = raw.toLowerCase().replace(/[^a-z]/g, "");
  return GENDER_MAP[key] ?? (key ? titleCase(raw.trim()) : "Unknown");
}

function cleanGrade(raw: string) {
  const digits = raw.match(/\d+/);
  if (digits) return `Grade ${parseInt(digits[0], 10)}`;
  const letters = raw.trim();
  return letters ? titleCase(letters) : "Unknown";
}

/** Parse a mark: strips stray characters, clamps to 0-100, returns null when unusable. */
function parseMark(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str || /^(na|n\/a|nan|null|-|--|missing|absent)$/i.test(str)) return null;
  const match = str.replace(/,/g, ".").match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  let value = Math.round(parseFloat(match[0]));
  if (Number.isNaN(value)) return null;
  if (value < 0) value = 0;
  if (value > 100) value = 100;
  return value;
}

export function cleanStudents(rows: Record<string, unknown>[]): CleanResult {
  const report: CleanReport = {
    rawRows: rows.length,
    duplicatesRemoved: 0,
    droppedRows: 0,
    totalsRecalculated: 0,
    imputedMarks: 0,
    normalizedFields: 0,
  };

  type Draft = {
    name: string;
    gender: string;
    grade: string;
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
    if (grade !== String(mapped['grade'] ?? "").trim()) report.normalizedFields += 1;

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

  // Deduplicate on name + grade, keeping the record with the most complete marks.
  const byKey = new Map<string, Draft>();
  for (const draft of drafts) {
    const key = `${draft.name.toLowerCase()}|${draft.grade.toLowerCase()}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, draft);
      continue;
    }
    report.duplicatesRemoved += 1;
    const score = (d: Draft) =>
      [d.math, d.science, d.english].filter((v) => v !== null).length;
    if (score(draft) > score(existing)) byKey.set(key, { ...draft, issues: [...draft.issues, "Duplicate merged"] });
    else existing.issues.push("Duplicate merged");
  }

  const kept = [...byKey.values()];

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
