import { z } from "zod";

const id = z.string().min(1).max(80);
const label = z.string().min(1).max(200);
const count = z.number().int().nonnegative();
const option = z.object({ id, label });
const student = z.object({ id, name: z.string() }).strict();
const topic = option.extend({
  attempts: count, correct: count, errors: count, streak: count, due: z.boolean(),
  lastPractice: label, review: label,
});

export const teacherPracticeResponse = z.object({
  ok: z.literal(true),
  practice: z.object({
    students: z.array(student),
    student: student.nullable(),
    unavailable: z.boolean(),
    frequent: z.array(option.extend({ errors: count, attempts: count })).max(3),
    report: z.object({
      attempts: count, correct: count, due: count, topics: z.array(topic),
    }),
    levels: z.array(option), choices: z.array(option),
    topic: id, level: id, version: count.max(5),
    material: z.object({
      activity: z.string(), focus: z.string(), instructions: z.string(), challenge: z.string(),
      questions: z.array(z.object({ prompt: z.string(), solution: z.string() })).min(1),
    }),
  }),
});

export type TeacherPracticeFilters = { student?: string; level?: string; topic?: string; version?: number };
export type TeacherPracticeData = z.infer<typeof teacherPracticeResponse>["practice"];
