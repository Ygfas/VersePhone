"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function Error({ error, reset }) {
  useEffect(() => {
    console.error("[ui] error boundary:", error?.message || error);
  }, [error]);

  return (
    <html lang="id">
      <body className="min-h-screen flex items-center justify-center bg-slate-100 px-6">
        <div className="max-w-md text-center">
          <p className="text-5xl font-black text-slate-300">500</p>
          <h1 className="mt-3 text-xl font-bold">Terjadi kesalahan</h1>
          <p className="mt-2 text-sm text-slate-500">
            Maaf, halaman gagal dimuat. Coba lagi atau kembali ke beranda.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              onClick={() => reset()}
              className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold"
            >
              Coba lagi
            </button>
            <Link href="/" className="px-5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold">
              Beranda
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}
