import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";

import { CattyScreen } from "@/features/catty/catty-screen";

describe("CattyScreen", () => {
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
