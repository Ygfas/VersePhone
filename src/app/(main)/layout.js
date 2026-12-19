import { Geist, Geist_Mono } from "next/font/google";
import "../globals.css";
import Navbar from "@/components/main/navbar";
import CartHydrator from "@/components/main/cart-hydrator";
import { InteractiveFooter } from "@/components/main/footer";
import { ScrollProgress } from "@/components/ui/scroll-progress";
import { ProgressiveBlur } from "@/components/ui/progressive-blur";
import { cookies } from "next/headers";
import { verifyAuthToken } from "@/lib/auth-token";


const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { template: "%s | VersePhone", default: "VersePhone — Jual Beli HP Baru & Bergaransi" },
  description:
    "VersePhone: toko HP baru bergaransi resmi. Bandingkan harga, cek varian, dan bayar aman lewat Midtrans.",
};


export default async function RootLayout({ children }) {
  // 2. Ambil data session dari cookie di sisi server (token bertanda tangan;
  // cookie rusak/dipalsukan cukup dianggap belum login, bukan bikin 500).
  const cookieStore = await cookies();
  const user = verifyAuthToken(cookieStore.get("user_session")?.value);

  return (
    <html lang="en" className="scroll-smooth">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-slate-100 dark:bg-neutral-900 min-h-screen flex flex-col`}
      >
        <ScrollProgress className="fixed top-0 left-0 right-0 z-[5000]" />

        {/* 3. Oper data user ke komponen Navbar */}
        <Navbar user={user} />
        <CartHydrator user={user} />

            <main className="flex-grow">
                {children}
            </main>
        <InteractiveFooter />
        <ProgressiveBlur height="10vh" position="bottom" />
      </body>
    </html>
  );
}
