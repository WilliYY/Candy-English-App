import { z } from "zod";

export const adminFinancePeriodCandidatesSchema = z.object({
  ok: z.literal(true),
  students: z.array(z.object({ id: z.string().min(1), name: z.string().min(1), unit: z.enum(["IVATE", "DOURADINA"]) }).strict()).max(100),
  nextCursor: z.string().min(1).nullable(),
}).strict();

export const adminFinancePeriodCreateSchema = z.object({
  ok: z.literal(true), created: z.boolean(), paymentId: z.string().min(1), message: z.string().min(1),
}).strict();

export type AdminFinancePeriodInput = { year: number; month: number; unit: "ALL" | "IVATE" | "DOURADINA"; cursor?: string; limit?: number };
export type AdminFinancePeriodCreateInput = { year: number; month: number; studentId: string; confirmCreate: true };
