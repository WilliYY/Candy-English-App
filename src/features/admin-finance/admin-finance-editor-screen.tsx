import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { formatMoneyInput, parseBrlToCents } from "@/features/admin-finance/admin-finance-utils";
import { styles } from "@/features/admin-users/admin-users.styles";
import type { AdminFinanceEditor, AdminFinanceEditorUpdateInput, FinanceEditorMethod, FinanceEditorPeriod } from "@/lib/api/admin-finance-editor-contracts";
import { financeEditorMethodSchema } from "@/lib/api/admin-finance-editor-contracts";
import { getMobileApi } from "@/lib/api/mobile-api";
import { ApiError } from "@/lib/api/mobile-api-client";

type Client = Pick<ReturnType<typeof getMobileApi>, "getAdminFinanceEditor" | "updateAdminFinanceEditor">;
type Props = FinanceEditorPeriod & { client?: Client; name?: string; onBack: () => void };
const methods: { value: FinanceEditorMethod; label: string }[] = [
  { value: "PIX", label: "Pix" }, { value: "CREDIT_CARD", label: "Crédito" },
  { value: "DEBIT_CARD", label: "Débito" }, { value: "CASH", label: "Dinheiro" }, { value: "OTHER", label: "Outro" },
];
const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function EditorForm({ editor, period, api, onSaved, onReload }: {
  editor: AdminFinanceEditor; period: FinanceEditorPeriod; api: Client;
  onSaved: (message: string) => Promise<void>; onReload: () => void;
}) {
  const [amount, setAmount] = useState(editor.amountCents === null ? "" : formatMoneyInput(editor.amountCents));
  const [day, setDay] = useState(editor.paymentDay === null ? "" : String(editor.paymentDay));
  const [method, setMethod] = useState<FinanceEditorMethod | null>(() => {
    const parsed = financeEditorMethodSchema.safeParse(editor.paymentMethod);
    return parsed.success ? parsed.data : null;
  });
  const [time, setTime] = useState(editor.agenda?.time ?? "");
  const [days, setDays] = useState(editor.agenda?.weekdays ?? []);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const gate = useRef(false);
  const disabled = busy || stale;
  const monthLabel = `${String(period.month).padStart(2, "0")}/${period.year}`;
  const termsNotice = `A partir de ${monthLabel}, valor, vencimento e forma de pagamento viram o padrão dos meses sem lançamento até nova alteração.`;

  function confirm(payload: AdminFinanceEditorUpdateInput, title: string, message: string) {
    if (gate.current || stale) return;
    gate.current = true;
    setError("");
    let submitted = false;
    Alert.alert(title, message, [
      { text: "Cancelar", style: "cancel", onPress: () => { gate.current = false; } },
      { text: "Confirmar", onPress: () => {
        if (submitted) return;
        submitted = true;
        setBusy(true);
        void api.updateAdminFinanceEditor(payload).then(async (result) => {
          setStale(true);
          await onSaved(result.message);
        }).catch((cause: unknown) => {
          setError(cause instanceof Error ? cause.message : "Não foi possível confirmar a alteração.");
          setStale(true);
        }).finally(() => { setBusy(false); gate.current = false; });
      } },
    ], { cancelable: false });
  }
  function saveFinance(action: "FORECAST" | "CREATE" | "UPDATE") {
    const amountCents = parseBrlToCents(amount);
    if (!amountCents || amountCents > 99_999_999 || !/^\d{1,2}$/.test(day) || Number(day) < 1 || Number(day) > 31 || !method) {
      setError("Informe um valor válido, vencimento de 1 a 31 e forma de pagamento."); return;
    }
    const effect = {
      FORECAST: "Salvar a previsão não cria pendência.",
      CREATE: `Será criada uma única pendência em ${monthLabel}.`,
      UPDATE: `A mensalidade de ${monthLabel} será atualizada sem mudar a situação do pagamento.`,
    }[action];
    confirm({ ...period, version: editor.version, action, amountCents, paymentDay: Number(day), paymentMethod: method },
      action === "CREATE" ? "Lançar mensalidade?" : action === "FORECAST" ? "Salvar previsão?" : "Salvar mensalidade?",
      `${effect}\n\n${termsNotice} Os demais lançamentos serão mantidos.`);
  }
  function saveAgenda(applyMonth: boolean) {
    if (!editor.agenda?.canEdit) return;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !days.length) {
      setError("Informe o horário no formato HH:mm e selecione os dias de aula."); return;
    }
    confirm({ ...period, version: editor.agenda.version, action: "AGENDA", time, weekdays: [...days].sort(), applyMonth },
      applyMonth ? "Aplicar aulas no mês?" : "Salvar horário padrão?",
      applyMonth ? `Aplicar a rotina em ${period.month}/${period.year}? As aulas previstas a partir de hoje poderão ser criadas, ajustadas ou retiradas. Presenças e reposições serão mantidas.`
        : "Salvar os dias e horário padrão para este aluno?");
  }
  return <>
    <View style={styles.infoCard}>
      <Text style={styles.sectionTitle}>{editor.kind === "FORECAST" ? "Previsão mensal" : "Mensalidade"}</Text>
      <Text style={styles.cardMeta}>{termsNotice}</Text>
      <Text style={styles.cardMeta}>{editor.kind === "FORECAST" ? "Só lançar a mensalidade cria uma pendência." : "O pagamento e os demais lançamentos serão mantidos."}</Text>
      <Text style={styles.formLabel}>VALOR</Text>
      <TextInput accessibilityLabel="Valor mensal" value={amount} onChangeText={setAmount} editable={!disabled} inputMode="decimal" style={styles.formInput} />
      <Text style={styles.formLabel}>DIA DO VENCIMENTO</Text>
      <TextInput accessibilityLabel="Dia do vencimento" value={day} onChangeText={setDay} editable={!disabled} inputMode="numeric" maxLength={2} style={styles.formInput} />
      <Text style={styles.formLabel}>FORMA DE PAGAMENTO</Text>
      <View style={styles.metrics}>{methods.map((item) => <Pressable key={item.value} accessibilityRole="button" accessibilityState={{ selected: method === item.value, disabled }} disabled={disabled} onPress={() => setMethod(item.value)} style={[styles.badge, method === item.value && styles.metric]}>
        <Text style={styles.badgeText}>{item.label}</Text>
      </Pressable>)}</View>
      <Pressable accessibilityRole="button" disabled={disabled} onPress={() => saveFinance(editor.kind === "PAYMENT" ? "UPDATE" : "FORECAST")} style={[styles.submitButton, disabled && styles.submitButtonDisabled]}><Text style={styles.submitButtonText}>{editor.kind === "PAYMENT" ? "Salvar mensalidade" : "Salvar previsão"}</Text></Pressable>
      {editor.kind === "FORECAST" && <Pressable accessibilityRole="button" disabled={disabled} onPress={() => saveFinance("CREATE")} style={[styles.submitButton, disabled && styles.submitButtonDisabled]}><Text style={styles.submitButtonText}>Lançar mensalidade</Text></Pressable>}
    </View>
    {editor.agenda && <View style={styles.infoCard}>
      <Text style={styles.sectionTitle}>Horário das aulas</Text>
      <Text style={styles.warning}>{editor.agenda.scheduledCount} aula(s) registrada(s) no mês.</Text>
      {editor.agenda.canEdit ? <>
        <Text style={styles.formLabel}>HORÁRIO</Text>
        <TextInput accessibilityLabel="Horário das aulas" placeholder="14:30" maxLength={5} value={time} onChangeText={setTime} editable={!disabled} style={styles.formInput} />
        <Text style={styles.formLabel}>DIAS DA SEMANA</Text>
        <View style={styles.metrics}>{weekdays.map((label, value) => <Pressable key={value} accessibilityLabel={label} accessibilityRole="button" accessibilityState={{ selected: days.includes(value), disabled }} disabled={disabled} onPress={() => setDays((current) => current.includes(value) ? current.filter((d) => d !== value) : [...current, value])} style={[styles.badge, days.includes(value) && styles.metric]}><Text style={styles.badgeText}>{label}</Text></Pressable>)}</View>
        <Pressable accessibilityRole="button" disabled={disabled} onPress={() => saveAgenda(false)} style={[styles.submitButton, disabled && styles.submitButtonDisabled]}><Text style={styles.submitButtonText}>Salvar horário padrão</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={disabled} onPress={() => saveAgenda(true)} style={[styles.submitButton, disabled && styles.submitButtonDisabled]}><Text style={styles.submitButtonText}>Aplicar aulas neste mês</Text></Pressable>
      </> : <Text style={styles.warning}>O cadastro de agenda deste aluno está disponível somente para consulta.</Text>}
    </View>}
    {busy && <ActivityIndicator accessibilityLabel="Salvando ajustes" />}
    {error ? <Text accessibilityRole="alert" style={styles.formError}>{error}</Text> : null}
    {stale && !busy && <Pressable accessibilityRole="button" onPress={onReload} style={styles.loadMore}><Text style={styles.loadMoreText}>Atualizar dados para continuar</Text></Pressable>}
  </>;
}

export function AdminFinanceEditorScreen({ client, onBack, name, ...period }: Props) {
  const api = client ?? getMobileApi();
  const cache = useQueryClient();
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const query = useQuery({ queryKey: ["admin-finance-editor", period.studentId, period.year, period.month], queryFn: () => api.getAdminFinanceEditor(period), retry: false });
  const unavailable = query.error instanceof ApiError && [404, 405].includes(query.error.status);
  async function reload() {
    const result = await query.refetch();
    if (!result.isError) setRevision((value) => value + 1);
  }
  return <SafeAreaView style={styles.safeArea}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" onPress={onBack} style={styles.backButton}><Text style={styles.backText}>Voltar</Text></Pressable>
    <Text style={styles.eyebrow}>ADMIN · FINANCEIRO</Text>
    <Text accessibilityRole="header" style={styles.title}>{name || "Ajustar aluno"}</Text>
    <Text style={styles.subtitle}>{period.month}/{period.year}</Text>
    {notice ? <Text accessibilityRole="alert" style={styles.warning}>{notice}</Text> : null}
    {query.isPending ? <ActivityIndicator accessibilityLabel="Carregando editor" /> : query.isError ? <View style={styles.stateCard}>
      <Text style={styles.stateTitle}>{unavailable ? "Editor ainda indisponível no servidor" : "Não foi possível abrir os ajustes"}</Text>
      <Text style={styles.stateText}>{unavailable ? "Atualize o backend para usar esta edição. Os demais recursos continuam disponíveis." : query.error instanceof Error ? query.error.message : "Tente novamente."}</Text>
      <Pressable accessibilityRole="button" onPress={() => void reload()} style={styles.loadMore}><Text style={styles.loadMoreText}>Tentar novamente</Text></Pressable>
    </View> : query.data ? <EditorForm key={`${query.data.version}-${query.data.agenda?.version}-${revision}`} editor={query.data} period={period} api={api} onReload={() => void reload()} onSaved={async (message) => {
      setNotice(message);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["admin-finance"] }),
        cache.invalidateQueries({ queryKey: ["admin-finance-payment"] }),
        cache.invalidateQueries({ queryKey: ["admin-finance-period-candidates"] }),
        // O mês atual é recarregado abaixo. Os outros meses podem herdar este ajuste.
        cache.invalidateQueries({ queryKey: ["admin-finance-editor", period.studentId], refetchType: "none" }),
        cache.invalidateQueries({ queryKey: ["admin-agenda"] }),
      ]);
      await reload();
    }} /> : null}
  </ScrollView></SafeAreaView>;
}
