import Link from "next/link";
import Image from "next/image";
import pool from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Artikel",
  description: "Berita, tips, dan ulasan gadget terbaru dari VersePhone.",
};

export default async function ArtikelPage() {
  const [rows] = await pool.query(
    `SELECT id_artikel, judul, konten, sumber,
            CASE WHEN gambar_artikel IS NOT NULL AND LENGTH(gambar_artikel) > 0
                 THEN 1 ELSE 0 END AS has_image
       FROM artikel
      ORDER BY id_artikel DESC
      LIMIT 24`
  );

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-neutral-950 px-4 py-10 sm:px-10 lg:px-20">
      <h1 className="text-3xl font-black tracking-tighter mb-8">Artikel</h1>

      {rows.length === 0 ? (
        <p className="text-muted-foreground">Belum ada artikel.</p>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {rows.map((a) => (
            <Link
              key={a.id_artikel}
              href={`/artikel/${a.id_artikel}`}
              className="bg-white dark:bg-neutral-900 rounded-[24px] overflow-hidden border border-slate-200/70 dark:border-white/10 hover:shadow-md transition-shadow"
            >
              {a.has_image ? (
                <div className="bg-slate-50 dark:bg-neutral-800 flex justify-center">
                  <Image
                    src={`/api/artikel/image/${a.id_artikel}`}
                    alt={a.judul}
                    width={600}
                    height={360}
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="w-full h-44 object-cover"
                  />
                </div>
              ) : null}
              <div className="p-5">
                <p className="text-xs font-bold uppercase text-blue-600 mb-1">{a.sumber || "VersePhone"}</p>
                <p className="font-bold leading-snug line-clamp-2">{a.judul}</p>
                <p className="text-sm text-muted-foreground mt-2 line-clamp-3">
                  {String(a.konten || "").slice(0, 140)}…
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
