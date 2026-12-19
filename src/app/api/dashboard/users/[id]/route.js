import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";

export const dynamic = "force-dynamic";

export async function PATCH(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  const targetId = parseInt(String(id), 10);
  if (!targetId) {
    return NextResponse.json({ error: "ID pengguna tidak valid." }, { status: 400 });
  }

  try {
    const body = await req.json();
    const nextRole = body.role ? String(body.role).toLowerCase() : null;
    const noHp = body.no_hp !== undefined ? String(body.no_hp).trim() : null;
    const alamat = body.alamat !== undefined ? String(body.alamat).trim() : null;

    const [existing] = await pool.query(
      "SELECT id_user, username, role FROM `user` WHERE id_user = ? LIMIT 1",
      [targetId]
    );
    if (existing.length === 0) {
      return NextResponse.json({ error: "Pengguna tidak ditemukan." }, { status: 404 });
    }

    if (nextRole && !["admin", "user"].includes(nextRole)) {
      return NextResponse.json({ error: "Role hanya boleh admin atau user." }, { status: 400 });
    }

    if (nextRole === "user" && targetId === auth.user.id_user) {
      return NextResponse.json(
        { error: "Anda tidak dapat menurunkan role akun Anda sendiri." },
        { status: 400 }
      );
    }

    const updates = [];
    const values = [];
    if (nextRole) {
      updates.push("role = ?");
      values.push(nextRole);
    }
    if (noHp !== null) {
      updates.push("no_hp = ?");
      values.push(noHp.slice(0, 13));
    }
    if (alamat !== null) {
      updates.push("alamat = ?");
      values.push(alamat);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "Tidak ada perubahan yang dikirim." }, { status: 400 });
    }

    values.push(targetId);
    await pool.query(`UPDATE \`user\` SET ${updates.join(", ")} WHERE id_user = ?`, values);

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "UPDATE_USER",
      entity: "user",
      entityId: targetId,
      detail: `${existing[0].username}: ${nextRole ? `role=${nextRole}` : "profil diperbarui"}`,
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}
