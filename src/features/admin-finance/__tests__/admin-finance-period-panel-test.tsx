import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { Alert } from "react-native";

import { AdminFinancePeriodPanel } from "@/features/admin-finance/admin-finance-period-panel";

function wrapper({ children }: PropsWithChildren) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => jest.restoreAllMocks());

it("continues an empty candidate page and opens January 2027 only after confirmation", async () => {
  const getAdminFinancePeriodCandidates = jest.fn()
    .mockResolvedValueOnce({ ok: true, students: [], nextCursor: "next" })
    .mockResolvedValue({ ok: true, students: [{ id: "financial-student", name: "Aluno fictício", unit: "IVATE" }], nextCursor: null });
  const openAdminFinancePeriod = jest.fn(async () => ({ ok: true as const, created: true, paymentId: "payment-2027", message: "Mensalidade aberta." }));
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  const view = await render(<AdminFinancePeriodPanel api={{ getAdminFinancePeriodCandidates, openAdminFinancePeriod }} year={2027} month={1} unit="ALL" />, { wrapper });
  await fireEvent.press(view.getByText("Abrir mensalidade ausente"));
  await fireEvent.press(await view.findByText("Carregar mais cadastros"));
  await view.findByText("Aluno fictício");
  expect(getAdminFinancePeriodCandidates).toHaveBeenLastCalledWith({ year: 2027, month: 1, unit: "ALL", limit: 100, cursor: "next" });
  await fireEvent.press(view.getByLabelText("Abrir mensalidade de Aluno fictício"));
  expect(alert.mock.calls.at(-1)?.[1]).toContain("uma única pendência com o valor, vencimento e forma de pagamento vigentes nesse mês");
  expect(openAdminFinancePeriod).not.toHaveBeenCalled();
  const confirm = alert.mock.calls.at(-1)?.[2]?.find((button) => button.text === "Confirmar")?.onPress;
  await act(async () => { confirm?.(); confirm?.(); });
  await waitFor(() => expect(openAdminFinancePeriod).toHaveBeenCalledTimes(1));
  expect(openAdminFinancePeriod).toHaveBeenCalledWith({ studentId: "financial-student", year: 2027, month: 1, confirmCreate: true });
});
