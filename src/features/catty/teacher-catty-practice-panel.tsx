import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { styles } from "@/features/catty/teacher-catty-screen.styles";
import { getMobileApi } from "@/lib/api/mobile-api";
import type { TeacherPracticeData, TeacherPracticeFilters } from "@/lib/api/teacher-catty-practice";

type PracticeLoader = (filters: TeacherPracticeFilters) => Promise<TeacherPracticeData>;

function PickRow({ options, selected, onChoose }: {
  options: { id: string; label: string }[];
  selected: string;
  onChoose: (id: string) => void;
}) {
  return (
    <ScrollView horizontal contentContainerStyle={styles.chipRow} keyboardShouldPersistTaps="handled">
      {options.map(({ id, label }) => (
        <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: selected === id }}
          onPress={() => onChoose(id)} style={[styles.chip, selected === id && styles.chipActive]}>
          <Text style={[styles.chipText, selected === id && styles.chipTextActive]}>{label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function PracticeContent({ load }: { load: PracticeLoader }) {
  const [filters, setFilters] = useState<TeacherPracticeFilters>({});
  const [search, setSearch] = useState("");
  const [answers, setAnswers] = useState(false);
  const query = useQuery({
    queryKey: ["catty-teacher-practice", filters],
    queryFn: () => load(filters),
    retry: false,
    gcTime: 0,
  });
  const data = query.data;
  function change(input: TeacherPracticeFilters) {
    setAnswers(false);
    setFilters(input);
  }
  if (query.isError) {
    return (
      <View style={styles.errorCard}>
        <Text style={styles.errorText}>Não foi possível abrir a prática.</Text>
        <Pressable accessibilityRole="button" style={styles.retryButton} onPress={() => void query.refetch()}>
          <Text style={styles.retryText}>Tentar novamente</Text>
        </Pressable>
      </View>
    );
  }
  if (!data) return <ActivityIndicator accessibilityLabel="Carregando prática" />;
  const { material, report, student, topic, level, version } = data;
  const normalized = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const options = data.students.filter((s) => normalized(s.name).includes(normalized(search.trim())))
    .map(({ id, name }) => ({ id, label: name }));
  const selected = { student: student?.id, topic, level };
  return (
    <View style={styles.listSection}>
      <Text style={styles.fieldLabel}>Aluno</Text>
      <TextInput accessibilityLabel="Buscar aluno para prática" placeholder="Buscar pelo nome" value={search}
        autoCorrect={false} onChangeText={setSearch} style={styles.input} />
      <PickRow options={[{ id: "", label: "Escola" }, ...options]} selected={student?.id ?? ""}
        onChoose={(id) => { setSearch(""); change(id ? { student: id } : {}); }} />
      {data.unavailable && <Text style={styles.itemText}>Aluno indisponível. Escolha um cadastro ativo.</Text>}
      {student && (
        <View style={styles.itemCard}>
          <Text style={styles.sectionTitle}>{student.name}</Text>
          <Text style={styles.itemText}>{report.attempts
            ? report.correct + " acertos em " + report.attempts + " tentativas · " + report.due + " tópicos para revisar"
            : "Ainda não há exercícios corrigidos pela Catty."}</Text>
          {report.topics.map((row) => (
            <View key={row.id}>
              <Text style={styles.fieldLabel}>{row.label} · {row.correct}/{row.attempts} acertos</Text>
              <Text style={styles.itemText}>{row.streak} acertos seguidos nas revisões · Última prática em {row.lastPractice}</Text>
              <Text style={styles.itemText}>{row.due ? "Revisar agora" : "Revisão em " + row.review}</Text>
            </View>
          ))}
        </View>
      )}
      <Text style={styles.sectionTitle}>Erros frequentes na escola</Text>
      {data.frequent.map((row) => (
        <Text key={row.id} style={styles.itemText}>{row.label} · {row.errors} erros em {row.attempts} tentativas</Text>
      ))}
      {!data.frequent.length && <Text style={styles.itemText}>Nenhum erro registrado.</Text>}
      <Text style={styles.sectionTitle}>Preparar aula</Text>
      <PickRow options={data.choices} selected={topic} onChoose={(id) => change({ ...selected, topic: id })} />
      <PickRow options={data.levels} selected={level} onChoose={(id) => change({ ...selected, level: id })} />
      <Text selectable style={styles.itemText}>{material.activity}</Text>
      <Text selectable style={styles.itemText}>{material.focus}</Text>
      <Text style={styles.fieldLabel}>{material.instructions}</Text>
      {material.questions.map((q, i) => <Text selectable key={q.prompt} style={styles.itemText}>{i + 1}. {q.prompt}</Text>)}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: answers }}
        style={styles.secondaryButton} onPress={() => setAnswers(!answers)}>
        <Text style={styles.secondaryButtonText}>{answers ? "Ocultar gabarito" : "Ver gabarito"}</Text>
      </Pressable>
      {answers && material.questions.map((q, i) => <Text key={q.solution} style={styles.itemText}>{i + 1}. {q.solution}</Text>)}
      <Text style={styles.fieldLabel}>Desafio da semana</Text>
      <Text selectable style={styles.itemText}>{material.challenge}</Text>
      <Pressable accessibilityRole="button" style={styles.primaryButton}
        onPress={() => change({ ...selected, version: (version + 1) % 6 })}>
        <Text style={styles.primaryButtonText}>Outra série de exercícios</Text>
      </Pressable>
      <Text style={styles.itemText}>Rascunho para revisão. Nenhum material é enviado automaticamente.</Text>
    </View>
  );
}

export function TeacherCattyPracticePanel({
  load = (filters) => getMobileApi().getTeacherCattyPractice(filters),
}: { load?: PracticeLoader }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={styles.formCard}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}>
        <Text style={styles.sectionTitle}>Prática e evolução</Text>
        <Text style={styles.itemText}>{expanded ? "Recolher" : "Ver dificuldades e preparar exercícios"}</Text>
      </Pressable>
      {expanded && <PracticeContent load={load} />}
    </View>
  );
}
