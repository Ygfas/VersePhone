import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import pool from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ArtikelDetailPage({ params }) {
  const { id } = await params;
  const idArtikel = Number(id);
  if (!idArtikel) notFound();

  const [[artikel]] = await pool.query(
    `SELECT id_artikel, judul, konten, sumber,
            CASE WHEN gambar_artikel IS NOT NULL AND LENGTH(gambar_artikel) > 0
                 THEN 1 ELSE 0 END AS has_image
       FROM artikel WHERE id_artikel = ? LIMIT 1`,
    [idArtikel]
  );

  if (!artikel) notFound();

  return (
    <article className="min-h-screen bg-slate-100 dark:bg-neutral-950 px-4 py-10 sm:px-10 lg:px-20">
      <div className="max-w-3xl mx-auto bg-white dark:bg-neutral-900 rounded-[24px] p-6 sm:p-10 border border-slate-200/70 dark:border-white/10">
        <Link href="/artikel" className="text-xs font-bold uppercase text-blue-600">← Semua artikel</Link>

        <h1 className="text-2xl sm:text-4xl font-black tracking-tight mt-3 mb-2">{artikel.judul}</h1>
        <p className="text-xs font-semibold uppercase text-muted-foreground mb-6">{artikel.sumber || "VersePhone"}</p>

        {artikel.has_image ? (
          <Image
            src={`/api/artikel/image/${artikel.id_artikel}`}
            alt={artikel.judul}
            width={1200}
            height={675}
            sizes="(max-width: 768px) 100vw, 768px"
            className="w-full h-auto rounded-2xl mb-6"
          />
        ) : null}

        <div className="prose prose-slate dark:prose-invert max-w-none text-[15px] leading-relaxed whitespace-pre-line">
          {String(artikel.konten || "")}
        </div>
      </div>
    </article>
  );
}
