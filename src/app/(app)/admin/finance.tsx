import { Redirect, useLocalSearchParams, useRouter } from "expo-router";

import { AdminFinanceScreen } from "@/features/admin-finance/admin-finance-screen";
import { AdminFinanceEditorScreen } from "@/features/admin-finance/admin-finance-editor-screen";
import { useAuth } from "@/providers/auth-provider";

export default function AdminFinanceRoute() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ editStudentId?: string; year?: string; month?: string; name?: string }>();

  if (!user) return null;
  if (user.role !== "ADMIN") return <Redirect href="/home" />;
  if (params.editStudentId) {
    const year = Number(params.year);
    const month = Number(params.month);
    if (!Number.isInteger(year) || year < 2026 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) return <Redirect href="/admin/finance" />;
    return <AdminFinanceEditorScreen studentId={params.editStudentId} year={year} month={month} name={params.name} onBack={() => router.back()} />;
  }

  return (
    <AdminFinanceScreen
      onBack={() => router.back()}
      onOpenActivity={() => router.push("/admin/finance/activity")}
      onOpenEditor={(studentId, year, month, name) => router.push({ pathname: "/admin/finance", params: { editStudentId: studentId, year, month, name } })}
      onOpenPayment={(paymentId) =>
        router.push({
          params: { paymentId },
          pathname: "/admin/finance/payment/[paymentId]",
        })
      }
    />
  );
}
