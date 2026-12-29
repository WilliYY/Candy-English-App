import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import { AdminFinanceEditorScreen } from "@/features/admin-finance/admin-finance-editor-screen";
import type { AdminFinanceEditor } from "@/lib/api/admin-finance-editor-contracts";
import { adminFinanceEditorResponseSchema } from "@/lib/api/admin-finance-editor-contracts";
import { ApiError } from "@/lib/api/mobile-api-client";

const editor: AdminFinanceEditor = {
  version: "financial-v1", kind: "FORECAST", amountCents: 30000, paymentDay: 10, paymentMethod: "PIX",
  agenda: { version: "agenda-v1", time: "14:30", weekdays: [1, 3], scheduledCount: 2, canEdit: true },
};
const period = { studentId: "fictional-student", year: 2027, month: 1 };
async function mount(data = editor, update = jest.fn(async () => ({ ok: true as const, message: "Salvo" }))) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const get = jest.fn(async () => data);
  const view = await render(<QueryClientProvider client={cache}><AdminFinanceEditorScreen {...period} name="Aluno fictício" onBack={jest.fn()} client={{ getAdminFinanceEditor: get, updateAdminFinanceEditor: update }} /></QueryClientProvider>);
  await view.findByLabelText("Valor mensal");
  return { view, get, update, cache };
}
function accept() {
  const call = jest.mocked(Alert.alert).mock.calls.at(-1);
  return call?.[2]?.find((button) => button.text === "Confirmar")?.onPress;
}
describe("Editor financeiro administrativo", () => {
  beforeEach(() => jest.spyOn(Alert, "alert").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it("valida o contrato e rejeita dados de agenda inválidos", () => {
    expect(adminFinanceEditorResponseSchema.safeParse({ ok: true, editor }).success).toBe(true);
    expect(adminFinanceEditorResponseSchema.safeParse({ ok: true, editor: { ...editor, agenda: { ...editor.agenda, weekdays: [7] } } }).success).toBe(false);
    expect(adminFinanceEditorResponseSchema.safeParse({ ok: true, editor: { ...editor, agenda: { ...editor.agenda, time: "25:00" } } }).success).toBe(false);
  });
  it("confirma a previsão recorrente sem pendência e impede submissão dupla", async () => {
    let resolve!: (result: { ok: true; message: string }) => void;
    const update = jest.fn(() => new Promise<{ ok: true; message: string }>((done) => { resolve = done; }));
    const { view, cache } = await mount(editor, update);
    const february = ["admin-finance-editor", period.studentId, period.year, 2];
    const other = ["admin-finance-editor", "other", period.year, 2];
    cache.setQueryData(february, editor);
    cache.setQueryData(other, editor);
    await fireEvent.changeText(view.getByLabelText("Valor mensal"), "325,50");
    await fireEvent.press(view.getByText("Salvar previsão"));
    expect(view.getByText(/A partir de 01\/2027.*padrão dos meses sem lançamento até nova alteração/)).toBeTruthy();
    const message = jest.mocked(Alert.alert).mock.calls.at(-1)?.[1];
    expect(message).toContain("Salvar a previsão não cria pendência.");
    expect(message).toContain("padrão dos meses sem lançamento até nova alteração");
    expect(message).toContain("Os demais lançamentos serão mantidos.");
    expect(update).not.toHaveBeenCalled();
    const submit = accept();
    await act(async () => { submit?.(); submit?.(); });
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith({ ...period, version: "financial-v1", action: "FORECAST", amountCents: 32550, paymentDay: 10, paymentMethod: "PIX" });
    await act(async () => resolve({ ok: true, message: "Previsão salva" }));
    expect(await view.findByText("Previsão salva")).toBeTruthy();
    expect(cache.getQueryState(february)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(other)?.isInvalidated).toBe(false);
  });
  it("confirma uma única pendência e o padrão dos próximos meses com CREATE", async () => {
    const { view, update } = await mount();
    await fireEvent.press(view.getByText("Lançar mensalidade"));
    const message = jest.mocked(Alert.alert).mock.calls.at(-1)?.[1];
    expect(message).toContain("uma única pendência em 01/2027");
    expect(message).toContain("padrão dos meses sem lançamento até nova alteração");
    expect(update).not.toHaveBeenCalled();
    await act(async () => accept()?.());
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ ...period, action: "CREATE", version: "financial-v1" }));
  });
  it("ajusta mensalidade existente sem enviar status de pagamento", async () => {
    const { view, update } = await mount({ ...editor, kind: "PAYMENT" });
    expect(view.queryByText("Lançar mensalidade")).toBeNull();
    await fireEvent.press(view.getByText("Salvar mensalidade"));
    const message = jest.mocked(Alert.alert).mock.calls.at(-1)?.[1];
    expect(message).toContain("01/2027 será atualizada sem mudar a situação do pagamento");
    expect(message).toContain("padrão dos meses sem lançamento até nova alteração");
    expect(message).toContain("Os demais lançamentos serão mantidos.");
    await act(async () => accept()?.());
    expect(update).toHaveBeenCalledWith({ ...period, version: "financial-v1", action: "UPDATE", amountCents: 30000, paymentDay: 10, paymentMethod: "PIX" });
  });
  it("aplica horário no mês usando a versão da agenda e dias 0 a 6", async () => {
    const { view, update } = await mount();
    await fireEvent.press(view.getByLabelText("Dom"));
    await fireEvent.changeText(view.getByLabelText("Horário das aulas"), "09:15");
    await fireEvent.press(view.getByText("Aplicar aulas neste mês"));
    await act(async () => accept()?.());
    expect(update).toHaveBeenCalledWith({ ...period, version: "agenda-v1", action: "AGENDA", time: "09:15", weekdays: [0, 1, 3], applyMonth: true });
  });
  it("exige nova leitura após conflito antes de permitir outro envio", async () => {
    const update = jest.fn(async () => { throw new ApiError("CONFLICT", "Dados alterados no site", 409); });
    const { view, get } = await mount(editor, update);
    await fireEvent.press(view.getByText("Salvar previsão"));
    await act(async () => accept()?.());
    expect(await view.findByText("Dados alterados no site")).toBeTruthy();
    expect(view.getByLabelText("Valor mensal")).toHaveProp("editable", false);
    await fireEvent.press(view.getByText("Atualizar dados para continuar"));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(update).toHaveBeenCalledTimes(1);
  });
  it("explica a indisponibilidade em backend antigo e oferece nova consulta", async () => {
    const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const update = jest.fn();
    const view = await render(<QueryClientProvider client={cache}><AdminFinanceEditorScreen {...period} onBack={jest.fn()} client={{ getAdminFinanceEditor: async () => { throw new ApiError("NOT_FOUND", "Not found", 404); }, updateAdminFinanceEditor: update }} /></QueryClientProvider>);
    expect(await view.findByText("Editor ainda indisponível no servidor")).toBeTruthy();
    expect(update).not.toHaveBeenCalled();
  });
});
