import { z } from "zod";

export const financeEditorMethodSchema = z.enum(["PIX", "CREDIT_CARD", "DEBIT_CARD", "CASH", "OTHER"]);
export const adminFinanceEditorResponseSchema = z.object({
  ok: z.literal(true),
  editor: z.object({
    version: z.string().min(1).max(500),
    kind: z.enum(["FORECAST", "PAYMENT"]),
    amountCents: z.number().int().min(0).max(99_999_999).nullable(),
    paymentDay: z.number().int().min(1).max(31).nullable(),
    paymentMethod: z.string().max(80).nullable(),
    agenda: z.object({
      version: z.string().min(1).max(500),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
      weekdays: z.array(z.number().int().min(0).max(6)).max(7),
      scheduledCount: z.number().int().nonnegative(),
      canEdit: z.boolean(),
    }).strict().nullable(),
  }).strict(),
}).strict();
export const adminFinanceEditorMutationResponseSchema = z.object({
  ok: z.literal(true), message: z.string().min(1).max(500),
}).strict();
export type FinanceEditorPeriod = { studentId: string; year: number; month: number };
export type AdminFinanceEditor = z.infer<typeof adminFinanceEditorResponseSchema>["editor"];
export type FinanceEditorMethod = z.infer<typeof financeEditorMethodSchema>;
export type AdminFinanceEditorUpdateInput = FinanceEditorPeriod & { version: string } & (
  { action: "FORECAST" | "CREATE" | "UPDATE"; amountCents: number; paymentDay: number; paymentMethod: FinanceEditorMethod }
  | { action: "AGENDA"; time: string; weekdays: number[]; applyMonth: boolean }
);
