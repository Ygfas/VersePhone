export default function Loading() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-slate-500">
      <div className="h-8 w-8 rounded-full border-4 border-slate-300 border-t-blue-600 animate-spin" />
      <p className="text-sm font-medium">Memuat…</p>
    </div>
  );
}
