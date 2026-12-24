import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";

import { AdminFinanceScreen } from "@/features/admin-finance/admin-finance-screen";
import { adminFinanceResponseSchema } from "@/lib/api/admin-finance-contracts";
import type { MobileAdminFinance } from "@/lib/api/admin-finance-contracts";

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { gcTime: Infinity, retry: false },
    },
  });
  return function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        {children}
      </QueryClientProvider>
    );
  };
}

const summary = {
  incompleteCount: 0,
  overdueCents: 35_000,
  overdueCount: 1,
  paidCents: 0,
  paidCount: 0,
  pendingCents: 35_000,
  pendingCount: 1,
  studentsCount: 1,
  totalCents: 35_000,
};

const finance: MobileAdminFinance = {
  generatedAt: "2026-08-15T15:00:00.000Z",
  items: [
    {
      amountCents: 35_000,
      id: "payment-1",
      installmentNumber: 1,
      installmentsTotal: 12,
      isPaid: false,
      month: 8,
      name: "Ana Candy",
      note: "Lembrar responsavel",
      paidAt: null,
      paymentDay: 10,
      paymentMethod: "PIX",
      status: "OVERDUE",
      studentId: "student-1",
      unit: "IVATE",
      updatedAt: "2026-08-11T12:00:00.000Z",
      year: 2026,
    },
  ],
  nextCursor: null,
  period: { month: 8, year: 2026 },
  scopeSummary: summary,
  total: 1,
  unitSummaries: [
    { ...summary, unit: "IVATE" },
    {
      ...summary,
      overdueCents: 0,
      overdueCount: 0,
      pendingCents: 0,
      pendingCount: 0,
      studentsCount: 0,
      totalCents: 0,
      unit: "DOURADINA",
    },
  ],
};

describe("AdminFinanceScreen", () => {
  function renderFinance(getAdminFinance: jest.Mock) {
    return render(
      <AdminFinanceScreen client={{ getAdminFinance }} initialPeriod={{ month: 1, year: 2027 }} onBack={jest.fn()} onOpenActivity={jest.fn()} onOpenPayment={jest.fn()} />,
      { wrapper: createWrapper() },
    );
  }

  it("combines complete real totals with known references without counting payment pages twice", async () => {
    const references = [
      { id: "reference-1", name: "Bia Fictícia", unit: "IVATE", reference: { amountCents: 27000, paymentDay: 12, paymentMethod: "PIX" } },
      { id: "reference-2", name: "Caio Fictício", unit: "DOURADINA", reference: null },
    ];
    const getAdminFinance = jest.fn(async ({ cursor }) => ({
      ...finance,
      period: { month: 1, year: 2027 },
      scopeSummary: { ...summary, totalCents: 70000, studentsCount: 2 },
      items: [{ ...finance.items[0], id: cursor ? "payment-2" : "payment-1" }],
      total: 2,
      nextCursor: cursor ? null : "payment-1",
      ...(cursor ? {} : { previousYearStudents: references }),
    }));
    const view = await renderFinance(getAdminFinance);
    expect(await view.findByText("Previsão estimada · Jan/2027 · Todas as unidades")).toBeTruthy();
    expect(view.getByText(/970,00/)).toBeTruthy();
    expect(view.getByText("1 referência(s) sem valor, fora da previsão.")).toBeTruthy();
    expect(view.getByText(/Lançamentos reais \+ 1 referência/)).toBeTruthy();
    expect(view.getByText("Previsto (lançado)")).toBeTruthy();
    expect(view.getByText(/700,00/)).toBeTruthy();
    await fireEvent.press(view.getByText("Carregar mais"));
    await waitFor(() => expect(view.queryByText("Carregar mais")).toBeNull());
    expect(view.getAllByText(/970,00/)).toHaveLength(1);
    expect(view.getAllByText("Bia Fictícia")).toHaveLength(1);
    await view.unmount();
  });

  it("shows A definir for references without known amounts, without treating them as zero", async () => {
    const getAdminFinance = jest.fn(async () => ({
      ...finance,
      items: [],
      total: 0,
      scopeSummary: { ...summary, studentsCount: 0, totalCents: 0, pendingCents: 0, overdueCents: 0 },
      previousYearStudents: [
        { id: "reference-1", name: "Bia Fictícia", unit: "IVATE", reference: null },
        { id: "reference-2", name: "Caio Fictício", unit: "IVATE" },
      ],
    }));
    const view = await renderFinance(getAdminFinance);
    expect(await view.findAllByText("A definir")).toHaveLength(2);
    expect(view.getByText("2 referência(s) sem valor, fora da previsão.")).toBeTruthy();
    await view.unmount();
  });

  it("treats explicit zero as a known reference amount", async () => {
    const view = await renderFinance(jest.fn(async () => ({
      ...finance,
      previousYearStudents: [{ id: "reference-1", name: "Bia Fictícia", unit: "IVATE", reference: { amountCents: 0, paymentDay: 12, paymentMethod: "PIX" } }],
    })));
    expect(await view.findByText(/Lançamentos reais \+ 1 referência/)).toBeTruthy();
    expect(view.queryByText(/referência\(s\) sem valor/)).toBeNull();
    expect(view.queryByText("A definir")).toBeNull();
    await view.unmount();
  });

  it("preserves the existing summary when the reference list is empty", async () => {
    const view = await renderFinance(jest.fn(async () => ({ ...finance, previousYearStudents: [] })));
    expect(await view.findByText("Previsto")).toBeTruthy();
    expect(view.queryByText(/Previsão estimada/)).toBeNull();
    expect(view.queryByText("Previsto (lançado)")).toBeNull();
    await view.unmount();
  });

  it("hides the forecast for old responses, searches and status filters and uses the selected unit", async () => {
    const getAdminFinance = jest.fn(async ({ unit }) => ({
      ...finance,
      period: { month: 1, year: 2027 },
      ...(unit === "ALL" ? {} : { previousYearStudents: [{ id: "reference-1", name: "Bia Fictícia", unit: "DOURADINA", reference: { amountCents: 27000, paymentDay: 12, paymentMethod: "PIX" } }] }),
    }));
    const view = await renderFinance(getAdminFinance);
    expect(await view.findByText("Ana Candy")).toBeTruthy();
    expect(view.queryByText(/Previsão estimada/)).toBeNull();
    await fireEvent.press(view.getByLabelText("Filtrar unidade Douradina"));
    expect(await view.findByText("Previsão estimada · Jan/2027 · Douradina")).toBeTruthy();
    await fireEvent.changeText(view.getByLabelText("Buscar aluno no financeiro"), "Bia");
    await fireEvent.press(view.getByLabelText("Pesquisar financeiro"));
    await waitFor(() => expect(view.queryByText(/Previsão estimada/)).toBeNull());
    await fireEvent.changeText(view.getByLabelText("Buscar aluno no financeiro"), "");
    await fireEvent.press(view.getByLabelText("Pesquisar financeiro"));
    expect(await view.findByText(/Previsão estimada/)).toBeTruthy();
    await fireEvent.press(view.getByLabelText("Filtrar status Recebidos"));
    await waitFor(() => expect(view.queryByText(/Previsão estimada/)).toBeNull());
    await view.unmount();
  });

  it("accepts optional reference data and rejects operational fields in reference rows", () => {
    const response = { ok: true, finance };
    expect(adminFinanceResponseSchema.safeParse(response).success).toBe(true);
    const previousYearStudents = [{ id: "reference-1", name: "Bruna Referência", unit: "DOURADINA" }];
    expect(adminFinanceResponseSchema.safeParse({ ...response, finance: { ...finance, previousYearStudents } }).success).toBe(true);
    for (const reference of [null, { amountCents: 27000, paymentDay: 12, paymentMethod: "PIX" }]) {
      expect(adminFinanceResponseSchema.safeParse({ ...response, finance: { ...finance, previousYearStudents: [{ ...previousYearStudents[0], reference }] } }).success).toBe(true);
    }
    expect(adminFinanceResponseSchema.safeParse({ ...response, finance: { ...finance, previousYearStudents: [{ ...previousYearStudents[0], reference: { amountCents: -1, paymentDay: 32, paymentMethod: "PIX" } }] } }).success).toBe(false);
    expect(adminFinanceResponseSchema.safeParse({ ...response, finance: { ...finance, previousYearStudents: [{ ...previousYearStudents[0], isPaid: true }] } }).success).toBe(false);
  });

  it("shows previous-year students as reference without payment actions or changing totals", async () => {
    const reference = { id: "previous-1", name: "Bruna Referência", unit: "DOURADINA" as const, reference: { amountCents: 27000, paymentDay: 12, paymentMethod: "PIX" } };
    const getAdminFinance = jest.fn(async () => ({
      ...finance,
      period: { month: 1, year: 2027 },
      previousYearStudents: [reference],
    }));
    const view = await render(
      <AdminFinanceScreen client={{ getAdminFinance }} initialPeriod={{ month: 1, year: 2027 }} onBack={jest.fn()} onOpenActivity={jest.fn()} onOpenPayment={jest.fn()} />,
      { wrapper: createWrapper() },
    );
    expect(await view.findByText("Alunos de 2026 · referência")).toBeTruthy();
    expect(view.getByText("Bruna Referência")).toBeTruthy();
    expect(view.getByText("Douradina · Jan/2027")).toBeTruthy();
    expect(view.getByText("Sem lançamento")).toBeTruthy();
    expect(view.getByText("Referência de dezembro/2026")).toBeTruthy();
    expect(view.getByText(/Valor de referência:.*270,00/)).toBeTruthy();
    expect(view.getByText("Vencimento de referência: dia 12")).toBeTruthy();
    expect(view.getByText("Forma de pagamento de referência: PIX")).toBeTruthy();
    expect(view.getByText("Sem mensalidade lançada neste mês. Lista de referência, fora dos totais.")).toBeTruthy();
    expect(view.getByText("1 resultado(s)")).toBeTruthy();
    expect(view.queryByLabelText("Abrir pagamento de Bruna Referência")).toBeNull();
    await view.unmount();
  });

  it("shows safe unit totals and applies period, unit, status and search filters", async () => {
    const getAdminFinance = jest.fn(async () => finance);
    const onOpenActivity = jest.fn();
    const onOpenPayment = jest.fn();
    const view = await render(
      <AdminFinanceScreen
        client={{ getAdminFinance }}
        initialPeriod={{ month: 8, year: 2026 }}
        onBack={jest.fn()}
        onOpenActivity={onOpenActivity}
        onOpenPayment={onOpenPayment}
      />,
      { wrapper: createWrapper() },
    );

    expect(await view.findByText("Ana Candy")).toBeTruthy();
    expect(view.getAllByText("Atrasado").length).toBeGreaterThan(0);
    expect(view.getAllByText(/350,00/).length).toBeGreaterThan(0);
    expect(view.getByText("1/12")).toBeTruthy();
    await fireEvent.press(view.getByLabelText("Abrir gastos e historico"));
    await fireEvent.press(view.getByLabelText("Abrir pagamento de Ana Candy"));
    expect(onOpenActivity).toHaveBeenCalledTimes(1);
    expect(onOpenPayment).toHaveBeenCalledWith("payment-1");
    expect(getAdminFinance).toHaveBeenCalledWith({
      cursor: undefined,
      limit: 25,
      month: 8,
      query: undefined,
      status: "ALL",
      unit: "ALL",
      year: 2026,
    });

    await fireEvent.press(view.getByLabelText("Filtrar unidade Douradina"));
    await fireEvent.press(view.getByLabelText("Filtrar status Recebidos"));
    await fireEvent.changeText(
      view.getByLabelText("Buscar aluno no financeiro"),
      "Bruna",
    );
    await fireEvent.press(view.getByLabelText("Pesquisar financeiro"));

    await waitFor(() => {
      expect(getAdminFinance).toHaveBeenCalledWith(
        expect.objectContaining({
          month: 8,
          query: "Bruna",
          status: "PAID",
          unit: "DOURADINA",
          year: 2026,
        }),
      );
    });
    await view.unmount();
  });
});
