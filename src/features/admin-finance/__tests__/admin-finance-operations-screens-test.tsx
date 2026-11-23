import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { Alert } from "react-native";

import { AdminFinanceActivityScreen } from "@/features/admin-finance/admin-finance-activity-screen";
import { AdminFinancePaymentScreen } from "@/features/admin-finance/admin-finance-payment-screen";
import type {
  MobileAdminFinanceActivity,
  MobileAdminFinanceItem,
} from "@/lib/api/admin-finance-contracts";

jest.mock("expo-crypto", () => ({
  randomUUID: jest.fn(() => "11111111-1111-4111-8111-111111111111"),
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      mutations: { gcTime: Infinity, retry: false },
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

const payment: MobileAdminFinanceItem = {
  amountCents: 35_000,
  id: "payment-1",
  installmentNumber: 1,
  installmentsTotal: 12,
  isPaid: false,
  month: 8,
  name: "Ana Candy",
  note: null,
  paidAt: null,
  paymentDay: 10,
  paymentMethod: "PIX",
  status: "OVERDUE",
  studentId: "student-1",
  unit: "IVATE",
  updatedAt: "2026-08-11T12:00:00.000Z",
  year: 2026,
};

const activity: MobileAdminFinanceActivity = {
  expenseSummary: { count: 1, totalCents: 12_500 },
  expenses: [
    {
      actorName: "Administracao",
      amountCents: 12_500,
      createdAt: "2026-08-15T15:00:00.000Z",
      id: "expense-1",
      itemName: "Material didatico",
      note: null,
      purchasedAt: "2026-08-15",
      unit: "IVATE",
      updatedAt: "2026-08-15T15:00:00.000Z",
    },
  ],
  generatedAt: "2026-08-15T15:00:00.000Z",
  logs: [
    {
      action: "MOBILE_EXPENSE",
      createdAt: "2026-08-15T15:00:00.000Z",
      description: "Gasto registrado no app.",
      id: "log-1",
      studentName: null,
    },
  ],
  logsScope: "GLOBAL_RECENT",
  period: { month: 8, year: 2026 },
  unit: "ALL",
};

describe("Admin finance operation screens", () => {
  afterEach(() => jest.restoreAllMocks());

  it("freezes an expense through delayed response and uncertain retry without another record", async () => {
    const records = new Set<string>();
    let callCount = 0;
    let failFirst!: (error: Error) => void;
    const createAdminFinanceExpense = jest.fn(async (input) => {
      records.add(input.operationId);
      if (++callCount === 1) {
        await new Promise<void>((_resolve, reject) => { failFirst = reject; });
      }
      return { expense: activity.expenses[0]!, message: "Gasto conferido.", ok: true as const, replayed: true };
    });
    const onBack = jest.fn();
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const view = await render(<AdminFinanceActivityScreen
      client={{ createAdminFinanceExpense, getAdminFinanceActivity: async () => activity }}
      initialPeriod={{ month: 8, year: 2026 }} onBack={onBack}
    />, { wrapper: createWrapper() });
    await view.findByText("Material didatico");
    await fireEvent.changeText(view.getByLabelText("Nome do gasto"), "Internet");
    await fireEvent.changeText(view.getByLabelText("Quem pagou"), "Responsavel");
    await fireEvent.changeText(view.getByLabelText("Valor do gasto"), "100,00");
    await fireEvent.press(view.getByLabelText("Registrar gasto"));
    expect(createAdminFinanceExpense).not.toHaveBeenCalled();
    const confirm = alert.mock.calls.at(-1)?.[2]?.find((button) => button.text === "Confirmar")?.onPress;
    await act(async () => { confirm?.(); confirm?.(); });
    await waitFor(() => expect(createAdminFinanceExpense).toHaveBeenCalledTimes(1));
    expect(view.getByLabelText("Nome do gasto")).toHaveProp("editable", false);
    await fireEvent.changeText(view.getByLabelText("Nome do gasto"), "Outro gasto");
    await fireEvent.press(view.getByLabelText("Unidade do gasto Douradina"));
    await fireEvent.press(view.getByLabelText("Filtrar mes Set"));
    await fireEvent.press(view.getByText("Voltar"));
    expect(onBack).not.toHaveBeenCalled();
    await act(async () => { failFirst(new Error("Conexao interrompida")); });
    await view.findByText("Conexao interrompida");
    await fireEvent.press(view.getByLabelText("Registrar gasto"));
    await view.findByText("Gasto conferido.");
    expect(createAdminFinanceExpense.mock.calls[0]).toEqual(createAdminFinanceExpense.mock.calls[1]);
    expect(records.size).toBe(1);
    expect(view.getByLabelText("Nome do gasto")).toHaveProp("editable", true);
  });

  it.each([false, true])("saves amount and note without changing paid=%s", async (isPaid) => {
    const current = { ...payment, isPaid, status: isPaid ? "PAID" as const : "PENDING" as const };
    const updateAdminFinancePayment = jest.fn(async (_id, input) => ({
      message: "Alteracoes salvas.", ok: true as const, replayed: false,
      payment: { ...current, ...input },
    }));
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const view = await render(<AdminFinancePaymentScreen
      client={{ getAdminFinancePayment: async () => current, updateAdminFinancePayment }}
      onBack={jest.fn()} paymentId={current.id}
    />, { wrapper: createWrapper() });
    await view.findByText("Ana Candy");
    await fireEvent.changeText(view.getByLabelText("Valor do pagamento"), "375,50");
    await fireEvent.changeText(view.getByLabelText("Observacao do pagamento"), "Ajuste interno");
    await fireEvent.press(view.getByLabelText("Salvar alteracoes do pagamento"));
    expect(updateAdminFinancePayment).not.toHaveBeenCalled();
    await alert.mock.calls.at(-1)?.[2]?.find((button) => button.text === "Confirmar")?.onPress?.();
    await waitFor(() => expect(updateAdminFinancePayment).toHaveBeenCalledWith(current.id, {
      amountCents: 37_550, note: "Ajuste interno", isPaid,
      confirmChange: true, expectedUpdatedAt: current.updatedAt,
      operationId: "11111111-1111-4111-8111-111111111111",
    }));
  });

  it("requires explicit confirmation to cancel a received payment", async () => {
    const current = { ...payment, isPaid: true, status: "PAID" as const };
    const updateAdminFinancePayment = jest.fn(async () => ({
      message: "Pendente.", ok: true as const, replayed: false, payment,
    }));
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const view = await render(<AdminFinancePaymentScreen
      client={{ getAdminFinancePayment: async () => current, updateAdminFinancePayment }}
      onBack={jest.fn()} paymentId={current.id}
    />, { wrapper: createWrapper() });
    await view.findByText("Ana Candy");
    await fireEvent.press(view.getByLabelText("Marcar pagamento como pendente"));
    expect(updateAdminFinancePayment).not.toHaveBeenCalled();
    await alert.mock.calls.at(-1)?.[2]?.find((button) => button.text === "Confirmar")?.onPress?.();
    await waitFor(() => expect(updateAdminFinancePayment).toHaveBeenCalledWith(current.id,
      expect.objectContaining({ isPaid: false, expectedUpdatedAt: current.updatedAt, confirmChange: true })));
  });

  it("keeps the operation and version when retrying an unchanged save", async () => {
    const updateAdminFinancePayment = jest.fn()
      .mockRejectedValueOnce(new Error("Conflito: atualize os dados."))
      .mockResolvedValue({ message: "Salvo.", ok: true, replayed: true, payment });
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.text === "Confirmar")?.onPress?.();
    });
    const view = await render(<AdminFinancePaymentScreen
      client={{ getAdminFinancePayment: async () => payment, updateAdminFinancePayment }}
      onBack={jest.fn()} paymentId={payment.id}
    />, { wrapper: createWrapper() });
    await view.findByText("Ana Candy");
    await fireEvent.press(view.getByLabelText("Salvar alteracoes do pagamento"));
    await view.findByText("Conflito: atualize os dados.");
    await fireEvent.press(view.getByLabelText("Salvar alteracoes do pagamento"));
    await waitFor(() => expect(updateAdminFinancePayment).toHaveBeenCalledTimes(2));
    expect(updateAdminFinancePayment.mock.calls[0]).toEqual(updateAdminFinancePayment.mock.calls[1]);
    expect(updateAdminFinancePayment.mock.calls[0]?.[1]).toMatchObject({ isPaid: false, expectedUpdatedAt: payment.updatedAt });
  });

  it("distinguishes the full period total from the recent expenses shown", async () => {
    const getAdminFinanceActivity = jest.fn(async () => ({
      ...activity,
      expenseSummary: { count: 51, totalCents: 5_100 },
      expenses: Array.from({ length: 50 }, (_, index) => ({
        ...activity.expenses[0]!,
        amountCents: 100,
        id: `expense-${index}`,
      })),
    }));
    const view = await render(
      <AdminFinanceActivityScreen
        client={{ createAdminFinanceExpense: jest.fn(), getAdminFinanceActivity }}
        initialPeriod={{ month: 8, year: 2026 }}
        onBack={jest.fn()}
      />,
      { wrapper: createWrapper() },
    );

    expect(await view.findByText("51 gasto(s) · R$ 51,00")).toBeTruthy();
    expect(view.getByText("Mostrando os 50 gastos mais recentes. O total acima inclui todos os gastos do periodo.")).toBeTruthy();
  });

  it("updates a payment only after explicit confirmation with version and operation id", async () => {
    const getAdminFinancePayment = jest.fn(async () => payment);
    const updateAdminFinancePayment = jest.fn(async (_id, input) => ({
      message: "Pagamento marcado como pago.",
      ok: true as const,
      payment: { ...payment, isPaid: true, status: "PAID" as const },
      replayed: false,
    }));
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.text === "Confirmar")?.onPress?.();
    });
    const view = await render(
      <AdminFinancePaymentScreen
        client={{ getAdminFinancePayment, updateAdminFinancePayment }}
        onBack={jest.fn()}
        paymentId="payment-1"
      />,
      { wrapper: createWrapper() },
    );

    expect(await view.findByText("Ana Candy")).toBeTruthy();
    await fireEvent.changeText(view.getByLabelText("Observacao do pagamento"), "Pago no PIX");
    await fireEvent.press(view.getByLabelText("Marcar pagamento como recebido"));

    await waitFor(() => {
      expect(updateAdminFinancePayment).toHaveBeenCalledWith("payment-1", {
        amountCents: 35_000,
        confirmChange: true,
        expectedUpdatedAt: payment.updatedAt,
        isPaid: true,
        note: "Pago no PIX",
        operationId: "11111111-1111-4111-8111-111111111111",
      });
    });
  });

  it("creates an expense only after explicit confirmation and shows safe global logs", async () => {
    const getAdminFinanceActivity = jest.fn(async () => activity);
    const createAdminFinanceExpense = jest.fn(async () => ({
      expense: activity.expenses[0]!,
      message: "Gasto registrado com sucesso.",
      ok: true as const,
      replayed: false,
    }));
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.text === "Confirmar")?.onPress?.();
    });
    const view = await render(
      <AdminFinanceActivityScreen
        client={{ createAdminFinanceExpense, getAdminFinanceActivity }}
        initialPeriod={{ month: 8, year: 2026 }}
        onBack={jest.fn()}
      />,
      { wrapper: createWrapper() },
    );

    expect(await view.findByText("Material didatico")).toBeTruthy();
    expect(view.getByText("Historico global recente")).toBeTruthy();
    expect(view.getByText("Gasto registrado no app.")).toBeTruthy();
    await fireEvent.changeText(view.getByLabelText("Nome do gasto"), "Internet");
    await fireEvent.changeText(view.getByLabelText("Quem pagou"), "Williany");
    await fireEvent.changeText(view.getByLabelText("Valor do gasto"), "129,90");
    await fireEvent.changeText(view.getByLabelText("Data da compra"), "2026-08-20");
    await fireEvent.press(view.getByLabelText("Registrar gasto"));

    await waitFor(() => {
      expect(createAdminFinanceExpense).toHaveBeenCalledWith({
        actorName: "Williany",
        amountCents: 12_990,
        confirmCreate: true,
        itemName: "Internet",
        month: 8,
        note: null,
        operationId: "11111111-1111-4111-8111-111111111111",
        purchasedAt: "2026-08-20",
        unit: "IVATE",
        year: 2026,
      });
    });
  });
});
