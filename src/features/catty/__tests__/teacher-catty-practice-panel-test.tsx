import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { TeacherCattyPracticePanel } from "@/features/catty/teacher-catty-practice-panel";
import { teacherPracticeResponse, type TeacherPracticeFilters } from "@/lib/api/teacher-catty-practice";

const example = {
  students: [{ id: "student-1", name: "Ana" }],
  student: null,
  unavailable: false,
  frequent: [{ id: "age", label: "Idade", errors: 2, attempts: 3 }],
  report: { attempts: 0, correct: 0, due: 0, topics: [] },
  levels: [{ id: "basic", label: "A1" }], choices: [{ id: "age", label: "Idade" }],
  topic: "age", level: "basic", version: 0,
  material: {
    activity: "Use personagens.", focus: "To be", instructions: "Complete.",
    questions: [{ prompt: "I ___ ten.", solution: "I am ten." }], challenge: "Crie um diálogo.",
  },
};

it("não aceita dados pessoais extras no seletor", () => {
  const students = [{ ...example.students[0], email: "privado" }];
  expect(teacherPracticeResponse.safeParse({ ok: true, practice: { ...example, students } }).success).toBe(false);
});

it("carrega ao abrir, seleciona o estudante e recolhe o gabarito ao mudar de série", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } });
  const load = jest.fn(async (filters: TeacherPracticeFilters) =>
    teacherPracticeResponse.parse({
      ok: true,
      practice: { ...example, student: filters.student ? example.students[0] : null },
    }).practice);
  function Wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  const view = await render(<TeacherCattyPracticePanel load={load} />, { wrapper: Wrapper });
  expect(load).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText("Prática e evolução"));
  await fireEvent.press(await view.findByText("Ana"));
  await view.findByText("Ainda não há exercícios corrigidos pela Catty.");
  expect(load).toHaveBeenLastCalledWith({ student: "student-1" });
  expect(view.queryByText("1. I am ten.")).toBeNull();
  await fireEvent.press(view.getByText("Ver gabarito"));
  expect(view.getByText("1. I am ten.")).toBeTruthy();
  await fireEvent.press(view.getByText("Outra série de exercícios"));
  await view.findByText("Ver gabarito");
  expect(view.queryByText("1. I am ten.")).toBeNull();
  expect(load).toHaveBeenLastCalledWith({ student: "student-1", level: "basic", topic: "age", version: 1 });
  await view.unmount();
  client.clear();
});
