"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ShoppingCart, Package, TrendingUp, Users, ArrowUpRight } from "lucide-react";

// recharts berat: dimuat terpisah setelah data siap.
const OverviewCharts = dynamic(() => import("@/components/dashboard/OverviewCharts"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-56">
      <div className="w-6 h-6 rounded-full border-2 border-gray-900 border-t-transparent animate-spin" />
    </div>
  ),
});

export default function OverviewPage() {
  const [stats, setStats] = useState(null);
  const [salesChart, setSalesChart] = useState([]);
  const [produkChart, setProdukChart] = useState([]);
  const [statusChart, setStatusChart] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [s, sc, pc, stc] = await Promise.all([
          fetch("/api/dashboard/stats").then((r) => r.json()),
          fetch("/api/dashboard/sales-chart").then((r) => r.json()),
          fetch("/api/dashboard/produk-chart").then((r) => r.json()),
          fetch("/api/dashboard/status-chart").then((r) => r.json()),
        ]);
        setStats(s);
        setSalesChart(sc);
        setProdukChart(pc);
        setStatusChart(stc);
      } catch (_) {}
      setLoading(false);
    };
    load();
  }, []);

  const statCards = stats
    ? [
        { label: "Total Transaksi", value: stats.totalTransaksi, icon: ShoppingCart },
        { label: "Produk Tersedia", value: stats.totalProduk, icon: Package },
        { label: "Total Pengguna", value: stats.totalUser, icon: Users },
        { label: "Total Artikel", value: stats.totalArtikel, icon: TrendingUp },
      ]
    : [];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 rounded-full border-2 border-gray-900 border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map(({ label, value, icon: Icon }) => (
          <div key={label} className="bg-white rounded-xl p-5 border border-gray-100">
            <div className="flex items-center justify-between mb-3">
              <div className="w-9 h-9 rounded-lg bg-gray-50 flex items-center justify-center">
                <Icon size={17} className="text-gray-600" />
              </div>
              <ArrowUpRight size={14} className="text-gray-300" />
            </div>
            <p className="text-2xl font-bold text-gray-900">{value ?? 0}</p>
            <p className="text-xs text-gray-400 mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      <OverviewCharts
        salesChart={salesChart}
        produkChart={produkChart}
        statusChart={statusChart}
      />
    </div>
  );
}
