import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { Linking } from "react-native";

import { getApiBaseUrl } from "@/config/env";
import { CattyScreen } from "@/features/catty/catty-screen";

describe("CattyScreen", () => {
  it("only links approved Catty pronunciation exercises to the configured website", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } });
    const getCattyHistory = jest.fn().mockResolvedValue([
      { id: "1", from: "user", text: "Pronúncia · work" },
      { id: "2", from: "catty", text: "Texto\nPronúncia · water" },
      { id: "3", from: "catty", text: "Pronúncia · shopping?next=https://example.invalid" },
      { id: "4", from: "catty", text: "Pronúncia · unknown" },
      { id: "5", from: "catty", text: "Pronúncia · hotel\nhttps://example.invalid" },
      { id: "6", from: "catty", text: "Pronunciation · tickets\r\nTwo tickets, please." },
    ]);
    function Wrapper({ children }: PropsWithChildren) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }
    const view = await render(
      <CattyScreen client={{ getCattyHistory, sendCattyMessage: jest.fn() }} onBack={jest.fn()} role="STUDENT" />,
      { wrapper: Wrapper },
    );
    try {
      const links = await view.findAllByText("Praticar esta frase no navegador");
      expect(links).toHaveLength(2);
      expect(open).not.toHaveBeenCalled();
      for (const link of links) await fireEvent.press(link);
      await fireEvent.press(view.getByText("Praticar com a Catty"));
      await fireEvent.press(view.getByText("Pronúncia no navegador"));
      expect(open.mock.calls).toEqual([
        [getApiBaseUrl() + "/ava/pronuncia?practice=hotel"],
        [getApiBaseUrl() + "/ava/pronuncia?practice=tickets"],
        [getApiBaseUrl() + "/ava/pronuncia"],
      ]);
    } finally {
      open.mockRestore();
      await view.unmount();
      queryClient.clear();
    }
  });

  it("keeps loaded history on failure and recovers without presenting it as empty", async () => {
    const messages = [{ from: "catty" as const, id: "catty-previous", text: "Previous conversation" }];
    const getCattyHistory = jest.fn().mockResolvedValueOnce(messages).mockRejectedValueOnce(new Error("Historico indisponivel")).mockResolvedValue(messages);
    const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false }, mutations: { gcTime: Infinity, retry: false } } });
    function Wrapper({ children }: PropsWithChildren) { return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>; }
    const view = await render(<CattyScreen client={{ getCattyHistory, sendCattyMessage: jest.fn() }} onBack={jest.fn()} role="STUDENT" />, { wrapper: Wrapper });
    await view.findByText("Previous conversation");
    await act(async () => { await queryClient.invalidateQueries({ queryKey: ["catty-history"] }); });
    await view.findByText("Historico indisponivel");
    expect(view.getByText("Previous conversation")).toBeTruthy();
    expect(view.queryByText("Miauw! Vamos aprender juntas?")).toBeNull();
    await fireEvent.press(view.getByText("Tentar novamente"));
    await waitFor(() => expect(view.queryByText("Historico indisponivel")).toBeNull());
    expect(view.getByText("Previous conversation")).toBeTruthy();
    await view.unmount();
    queryClient.clear();
  });
  it("loads protected history and sends a student message", async () => {
    const getCattyHistory = jest.fn(async () => [
      { from: "catty" as const, id: "catty-1", text: "Hello! = Ola!" },
    ]);
    const sendCattyMessage = jest.fn(async () => ({
      messageId: "catty-2",
      reply: "Good morning! = Bom dia!",
      source: "gemini" as const,
    }));
    const client = { getCattyHistory, sendCattyMessage };
    const queryClient = new QueryClient({
      defaultOptions: {
        mutations: { gcTime: Infinity, retry: false },
        queries: { gcTime: Infinity, retry: false },
      },
    });

    function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    }

    const view = await render(
      <CattyScreen
        client={client}
        onBack={jest.fn()}
        role="STUDENT"
      />,
      { wrapper: Wrapper },
    );

    expect(await view.findByText("Hello! = Ola!")).toBeTruthy();
    await fireEvent.press(view.getByText("Praticar com a Catty"));
    expect(view.getByText("Pronúncia no navegador")).toBeTruthy();
    expect(view.queryByText("Prática e evolução")).toBeNull();
    await fireEvent.press(view.getByText("Simular aeroporto"));
    expect(view.getByLabelText("Mensagem para a Catty").props.value).toBe("Simular aeroporto");
    for (const prompt of ["Dicionário", "Gramática", "Simular compras", "Simular biblioteca", "Simular viagem"]) {
      await fireEvent.press(view.getByText("Praticar com a Catty"));
      await fireEvent.press(view.getByText(prompt));
      expect(view.getByLabelText("Mensagem para a Catty").props.value).toBe(prompt);
    }
    expect(sendCattyMessage).not.toHaveBeenCalled();
    await fireEvent.changeText(
      view.getByLabelText("Mensagem para a Catty"),
      "Good morning",
    );
    await fireEvent.press(view.getByLabelText("Enviar para a Catty"));

    await waitFor(() => {
      expect(sendCattyMessage).toHaveBeenCalledWith({
        context: { area: "student" },
        history: [
          { from: "catty", id: "catty-1", text: "Hello! = Ola!" },
        ],
        message: "Good morning",
      });
    });
    expect(await view.findByText("Good morning! = Bom dia!")).toBeTruthy();

    await view.unmount();
    queryClient.clear();
  });
});
