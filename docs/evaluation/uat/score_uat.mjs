// Scores UAT responses: SUS (0–100) and ISO/IEC 25010 characteristic means.
//   node docs/evaluation/uat/score_uat.mjs docs/evaluation/uat/responses.csv
// Input: the columns of responses-template.csv; one row per anonymized respondent (R1, R2, ...).
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node score_uat.mjs <responses.csv>');
  process.exit(1);
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  return rows;
}

const [header, ...data] = parseCsv(readFileSync(file, 'utf8').replace(/^﻿/, ''));
const records = data.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
if (records.length === 0) {
  console.error('No responses found. UAT has not been conducted yet.');
  process.exit(2);
}

const num = (rec, key) => {
  const v = Number(rec[key]);
  if (!Number.isInteger(v) || v < 1 || v > 5) throw new Error(`Respondent ${rec.respondent}: ${key} must be 1–5 (got "${rec[key]}")`);
  return v;
};

function susScore(rec) {
  let sum = 0;
  for (let i = 1; i <= 10; i++) {
    const a = num(rec, `SUS${i}`);
    sum += i % 2 === 1 ? a - 1 : 5 - a;
  }
  return sum * 2.5;
}

// Sauro & Lewis (2016) curved grading scale (68 = centre of C) and Bangor et al. (2008) acceptability ranges.
const GRADES = [[84.1,'A+'],[80.8,'A'],[78.9,'A-'],[77.2,'B+'],[74.1,'B'],[72.6,'B-'],[71.1,'C+'],[65,'C'],[62.7,'C-'],[51.7,'D'],[0,'F']];
const susAdjective = (s) => {
  const grade = GRADES.find(([min]) => s >= min)[1];
  const acceptability = s > 70 ? 'acceptable' : s >= 50 ? 'marginal' : 'not acceptable';
  return `grade ${grade} on the Sauro–Lewis curved scale, ${acceptability} (Bangor et al.)`;
};
const likert = (m) =>
  m >= 4.21 ? 'Strongly agree (very high)' : m >= 3.41 ? 'Agree (high)' : m >= 2.61 ? 'Neutral (moderate)' : m >= 1.81 ? 'Disagree (low)' : 'Strongly disagree (very low)';
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs) => { const m = mean(xs); return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length > 1 ? xs.length - 1 : 1)); };
const r2 = (n) => n.toFixed(2);

const sus = records.map((rec) => ({ id: rec.respondent, role: rec.role, score: susScore(rec) }));
const susMean = mean(sus.map((s) => s.score));

const groups = {
  'Functional suitability': ['FS1', 'FS2', 'FS3', 'FS4'],
  'Performance efficiency': ['PE1', 'PE2', 'PE3'],
  Usability: ['US1', 'US2', 'US3', 'US4'],
  Reliability: ['RE1', 'RE2', 'RE3'],
  Security: ['SE1', 'SE2', 'SE3'],
};

console.log(`## System Usability Scale (n = ${records.length})\n`);
console.log('| Respondent | Role | SUS score |\n|---|---|---|');
for (const s of sus) console.log(`| ${s.id} | ${s.role} | ${s.score.toFixed(1)} |`);
console.log(`\nMean SUS = **${susMean.toFixed(1)}** (SD ${sd(sus.map((s) => s.score)).toFixed(1)}), interpreted as **${susAdjective(susMean)}**; 68 is the average SUS score.\n`);

console.log(`## ISO/IEC 25010 (n = ${records.length})\n`);
console.log('| Characteristic | Items | Mean | SD | Interpretation |\n|---|---|---|---|---|');
const all = [];
for (const [name, items] of Object.entries(groups)) {
  const values = records.flatMap((rec) => items.map((k) => num(rec, k)));
  all.push(...values);
  console.log(`| ${name} | ${items.join(', ')} | ${r2(mean(values))} | ${r2(sd(values))} | ${likert(mean(values))} |`);
}
console.log(`| **Overall** | 17 | **${r2(mean(all))}** | ${r2(sd(all))} | ${likert(mean(all))} |\n`);

const comments = records.filter((r) => r.comment).map((r) => `- ${r.respondent}: ${r.comment}`);
if (comments.length) console.log(`## Comments\n\n${comments.join('\n')}`);
