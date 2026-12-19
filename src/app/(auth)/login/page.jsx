'use client'

import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ShineBorder } from "@/components/ui/shine-border";
import React, { Suspense, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

function LoginForm() {
    const router = useRouter();
    const searchParams = useSearchParams();

    // Ambil nilai ?callbackUrl= dari URL jika ada
    const callbackUrl = searchParams.get("callbackUrl");

    const [showPassword, setShowPassword] = useState(false);
    const [emailOrUsername, setEmailOrUsername] = useState("");
    const [password, setPassword] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");

    const handleLogin = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setErrorMessage("");

        try {
            const res = await fetch("/api/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ emailOrUsername, password }),
            });

            const data = await res.json();

            if (res.ok) {
                // Tarik data session cookie terbaru dari server
                router.refresh();

                // Berikan jeda 100ms agar server sempat memproses cookie baru
                setTimeout(() => {
                    if (data.role === "admin") {
                        router.push("/dashboard");
                    } else if (callbackUrl) {
                        router.push(decodeURIComponent(callbackUrl));
                    } else {
                        router.push("/");
                    }
                }, 100);

            } else {
                setErrorMessage(data.message || "Login gagal.");
            }
        } catch (error) {
            setErrorMessage("Gagal menghubungi server.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        /* Container Tengah */
        <div className="flex min-h-screen items-center justify-center bg-background p-4">

            {/* Wrapper Card */}
            <div className="relative w-full max-w-[350px] overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm p-6">

                <Link
                    href="/"
                    className="absolute right-4 top-4 z-10 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                >
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="h-4 w-4"
                    >
                        <path d="M18 6 6 18" />
                        <path d="m6 6 12 12" />
                    </svg>
                    <span className="sr-only">Close</span>
                </Link>

                {/* Header Section */}
                <div className="flex flex-col space-y-1.5 mb-6 text-left">
                    <h3 className="text-2xl font-semibold leading-none tracking-tight">Login</h3>
                    <p className="text-sm text-muted-foreground">
                        Masukkan kredensial Anda untuk mengakses akun Anda.
                    </p>
                </div>

                {/* Info Box Alert (Menggantikan sistem alert pop-up bising) */}
                {errorMessage && (
                    <div className="p-3 rounded-lg text-xs font-medium mb-4 text-left bg-red-100 text-red-800 dark:bg-red-950/30 dark:text-red-400">
                        {errorMessage}
                    </div>
                )}

                {/* Content Section */}
                <div>
                    <form onSubmit={handleLogin}>
                        <div className="grid w-full items-center gap-4 text-left">

                            <div className="flex flex-col space-y-1.5">
                                <label htmlFor="email" className="text-sm font-medium">Email or Username</label>
                                <input
                                    id="email"
                                    type="text"
                                    required
                                    value={emailOrUsername}
                                    onChange={(e) => setEmailOrUsername(e.target.value)}
                                    placeholder="name@example.com / username"
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                />
                            </div>

                            <div className="flex flex-col space-y-1.5">
                                <label htmlFor="password" className="text-sm font-medium">Password</label>
                                <div className="relative">
                                    <input
                                        id="password"
                                        type={showPassword ? "text" : "password"}
                                        required
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        placeholder="Masukkan password anda"
                                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 pr-10 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    />

                                    {/* Tombol Show/Hide - SUDAH DIPERBAIKI LOGIKANYA */}
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    >
                                        {showPassword ? <Eye size={16} /> : <EyeOff size={16} />}
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="pt-3 text-right">
                            <Link href="/lupa-password" className="text-xs font-semibold text-blue-600">Lupa password?</Link>
                        </div>

                        {/* Footer Section */}
                        <div className="flex justify-between items-center pt-6 gap-2">
                            <Button type="submit" className="w-full" disabled={isLoading}>
                                {isLoading ? "Loading..." : "Login"}
                            </Button>
                        </div>
                    </form>
                </div>

                <div className="mt-4">
                    <a
                        href={`/api/auth/google-web?mode=web&redirect=${encodeURIComponent(callbackUrl || "/")}`}
                        className="flex h-10 w-full items-center justify-center gap-2 rounded-md border border-input bg-background text-sm font-medium transition-colors hover:bg-muted"
                    >
                        <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
                            <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303C33.654 32.657 29.223 36 24 36c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
                            <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
                            <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
                            <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
                        </svg>
                        Login dengan Google
                    </a>
                </div>

                <div className="flex justify-center items-center my-5 text-sm">
                    <p>Belum punya akun?
                        <Link href="/register" className="text-blue-500 underline ml-1">Daftar di sini</Link>
                    </p>
                </div>

                {/* Efek Animasi Border */}
                <ShineBorder duration={8} size={200} shineColor={["#A07CFE", "#FE8FB5", "#FFBE7B"]} />
            </div>
        </div>
    );
}

// useSearchParams() wajib di dalam Suspense agar halaman bisa diprerender.
export default function LoginPage() {
    return (
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Memuat...</div>}>
            <LoginForm />
        </Suspense>
    );
}
