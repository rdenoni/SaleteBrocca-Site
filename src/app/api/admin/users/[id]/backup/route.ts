import { NextResponse } from "next/server";
import { logAdminAction, requireAdmin } from "@/lib/admin/auth";
import { readUserBackup, type PageableQuery } from "@/lib/admin/backup-tables";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin("/admin/usuarios");
  const { id } = await context.params;

  if (session.mode !== "live") {
    return NextResponse.json(
      { error: "Exportação disponível apenas com Supabase conectado." },
      { status: 503 },
    );
  }

  const admin = createSupabaseAdminClient();
  let data: Awaited<ReturnType<typeof readUserBackup>>;
  try {
    data = await readUserBackup((table) => admin.from(table).select("*") as unknown as PageableQuery, id);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao exportar os dados do usuário." },
      { status: 500 },
    );
  }

  const payload = {
    exportedAt: new Date().toISOString(),
    exportedBy: session.email,
    userId: id,
    ...data,
  };

  await logAdminAction({
    session,
    action: "user.export_backup",
    targetType: "profiles",
    targetId: id,
  });

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="backup-usuario-${id.slice(0, 8)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
