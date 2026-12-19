import React from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "../globals.css";

const geistSans = Geist({
    variable: "--font-geist-sans",
    subsets: ["latin"],
});

const geistMono = Geist_Mono({
    variable: "--font-geist-mono",
    subsets: ["latin"],
});

export const metadata = {
    title: "Masuk & Daftar",
    description: "Masuk atau buat akun VersePhone untuk belanja HP baru bergaransi resmi.",
};

export default function AuthLayout({ children }) {
    return (

        <body
            className={`${geistSans.variable} ${geistMono.variable} antialiased bg-slate-100 dark:bg-slate-900`}
        >
            {children}
        </body>
    );
}