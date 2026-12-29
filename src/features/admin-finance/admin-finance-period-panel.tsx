import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";

import { styles } from "@/features/admin-users/admin-users.styles";
import type { AdminFinancePeriodCreateInput } from "@/lib/api/admin-finance-period-contracts";
import type { getMobileApi } from "@/lib/api/mobile-api";

export type FinancePeriodClient = Pick<ReturnType<typeof getMobileApi>, "getAdminFinancePeriodCandidates" | "openAdminFinancePeriod">;

export function AdminFinancePeriodPanel({ api, year, month, unit }: { api: FinancePeriodClient; year: number; month: number; unit: "ALL" | "IVATE" | "DOURADINA" }) {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const pending = useRef(false);
  const candidates = useInfiniteQuery({
    enabled: expanded,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page: Awaited<ReturnType<FinancePeriodClient["getAdminFinancePeriodCandidates"]>>) => page.nextCursor ?? undefined,
    queryKey: ["admin-finance-period-candidates", year, month, unit],
    queryFn: ({ pageParam }) => api.getAdminFinancePeriodCandidates({ year, month, unit, limit: 100, ...(pageParam ? { cursor: pageParam } : {}) }),
  });
  const open = useMutation({
    mutationFn: (input: AdminFinancePeriodCreateInput) => api.openAdminFinancePeriod(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-finance"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-finance-period-candidates"] }),
      ]);
    },
    onSettled: () => { pending.current = false; },
  });
  function confirm(studentId: string, name: string) {
    if (pending.current) return;
    pending.current = true;
    let submitted = false;
    const input: AdminFinancePeriodCreateInput = { studentId, year, month, confirmCreate: true };
    Alert.alert("Abrir mensalidade?", `${name} · ${String(month).padStart(2, "0")}/${year}. Será criada uma única pendência com o valor, vencimento e forma de pagamento vigentes nesse mês.`, [
      { text: "Cancelar", style: "cancel", onPress: () => { pending.current = false; } },
      { text: "Confirmar", onPress: () => { if (submitted) return; submitted = true; open.mutate(input); } },
    ], { cancelable: false });
  }
  return <View>
    <Pressable accessibilityRole="button" onPress={() => setExpanded(!expanded)} style={styles.chip}><Text style={styles.chipText}>Abrir mensalidade ausente</Text></Pressable>
    {expanded ? <>
      <Text style={styles.subtitle}>Selecione um cadastro financeiro ativo sem mensalidade nesta competência. A abertura exige confirmação e não confirma recebimento.</Text>
      {candidates.isPending ? <Text>Carregando cadastros...</Text> : null}
      {candidates.isError ? <Pressable accessibilityRole="button" onPress={() => void candidates.refetch()}><Text style={styles.formError}>Cadastros indisponíveis. Tentar novamente.</Text></Pressable> : null}
      {!candidates.hasNextPage && candidates.data?.pages.every((page) => page.students.length === 0) ? <Text>Nenhuma mensalidade ausente nesta competência.</Text> : null}
      {candidates.data?.pages.flatMap((page) => page.students).map((student) => <Pressable accessibilityRole="button" accessibilityLabel={`Abrir mensalidade de ${student.name}`} disabled={open.isPending} key={student.id} onPress={() => confirm(student.id, student.name)} style={styles.card}><Text style={styles.cardName}>{student.name}</Text><Text style={styles.cardMeta}>{student.unit === "IVATE" ? "Ivaté" : "Douradina"}</Text></Pressable>)}
      {candidates.hasNextPage ? <Pressable accessibilityRole="button" disabled={candidates.isFetchingNextPage} onPress={() => void candidates.fetchNextPage()}><Text>Carregar mais cadastros</Text></Pressable> : null}
      {open.isPending ? <Text>Abrindo mensalidade...</Text> : null}
      {open.isError ? <Text accessibilityRole="alert" style={styles.formError}>{open.error.message} Tente novamente; uma mensalidade existente não será duplicada.</Text> : null}
      {open.isSuccess ? <Text style={styles.warning}>{open.data.message}</Text> : null}
    </> : null}
  </View>;
}
