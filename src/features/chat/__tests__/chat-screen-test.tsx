import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";

import { ChatScreen } from "@/features/chat/chat-screen";
import { getMobileApi } from "@/lib/api/mobile-api";

jest.mock("@/lib/api/mobile-api", () => ({ getMobileApi: jest.fn() }));

function wrapper({ children }: PropsWithChildren) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const threads = ["Ana", "Bia"].map((peerName) => ({ id: peerName, peerName, lastMessage: null, studentProfileId: peerName, teacherProfileId: "teacher" }));
const message = (id: string) => ({ id, body: `Mensagem ${id}`, createdAt: "2026-11-22T12:00:00.000Z", isMine: false, senderName: "Teacher" });

function setup(getChatMessagesPage = jest.fn(async () => ({ messages: [message("201")], nextBefore: null as string | null }))) {
  const api = { getChatThreads: jest.fn(async () => threads), getChatMessagesPage, sendChatMessage: jest.fn(async () => ({ message: "Enviada", ok: true })) };
  jest.mocked(getMobileApi).mockReturnValue(api as unknown as ReturnType<typeof getMobileApi>);
  return api;
}

it("discards the draft when switching recipients", async () => {
  const api = setup();
  const view = await render(<ChatScreen onBack={jest.fn()} />, { wrapper });
  await fireEvent.press(await view.findByText("Ana"));
  await view.findByText("Mensagem 201");
  await fireEvent.changeText(view.getByLabelText("Mensagem"), "Mensagem somente para Ana");
  await fireEvent.press(view.getByLabelText("Voltar às conversas"));
  await fireEvent.press(view.getByText("Bia"));
  await view.findByText("Mensagem 201");
  expect(view.getByLabelText("Mensagem")).toHaveProp("value", "");
  await fireEvent.press(view.getByLabelText("Enviar mensagem"));
  expect(api.sendChatMessage).not.toHaveBeenCalled();
});

it("shows load failure, blocks sending and recovers on retry", async () => {
  const load = jest.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ messages: [], nextBefore: null });
  setup(load);
  const view = await render(<ChatScreen onBack={jest.fn()} />, { wrapper });
  await fireEvent.press(await view.findByText("Ana"));
  await view.findByText("Mensagens indisponíveis. Toque para tentar novamente.");
  expect(view.getByLabelText("Mensagem")).toHaveProp("editable", false);
  await fireEvent.press(view.getByLabelText("Tentar carregar mensagens novamente"));
  await view.findByText("Comece a conversa com uma mensagem.");
  expect(view.getByLabelText("Mensagem")).toHaveProp("editable", true);
});

it("keeps message 201 while loading previous messages with the same pair", async () => {
  const load = jest.fn().mockResolvedValueOnce({ messages: [message("201")], nextBefore: "cursor-201" }).mockResolvedValueOnce({ messages: [message("200")], nextBefore: null });
  setup(load);
  const view = await render(<ChatScreen onBack={jest.fn()} />, { wrapper });
  await fireEvent.press(await view.findByText("Ana"));
  await view.findByText("Mensagem 201");
  await fireEvent.press(view.getByText("Carregar anteriores"));
  await view.findByText("Mensagem 200");
  expect(view.getByText("Mensagem 201")).toBeTruthy();
  expect(load).toHaveBeenLastCalledWith({ before: "cursor-201", studentProfileId: "Ana", teacherProfileId: "teacher" });
});
