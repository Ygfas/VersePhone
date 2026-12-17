import { NextResponse } from 'next/server';
import { verifyAuthToken } from '@/lib/auth-token';

export function proxy(request) {
  // 1. Ambil path/URL yang sedang dicoba diakses oleh user
  const path = request.nextUrl.pathname;

  // CORS untuk Expo Web lokal (localhost / 127.0.0.1) ke /api/*
  if (path.startsWith('/api')) {
    const origin = request.headers.get('origin') || '';
    const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
    if (request.method === 'OPTIONS') {
      const preflight = new NextResponse(null, { status: 204 });
      if (isLocalOrigin) {
        preflight.headers.set('Access-Control-Allow-Origin', origin);
        preflight.headers.set('Access-Control-Allow-Credentials', 'true');
        preflight.headers.set('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        preflight.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      }
      return preflight;
    }
    const res = NextResponse.next();
    if (isLocalOrigin) {
      res.headers.set('Access-Control-Allow-Origin', origin);
      res.headers.set('Access-Control-Allow-Credentials', 'true');
      res.headers.set('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    return res;
  }

  // 2. Verifikasi sesi dari cookie httpOnly (token HMAC, bukan JSON polos)
  const user = verifyAuthToken(request.cookies.get('user_session')?.value);
  const isAdmin = user?.role === 'admin';

  // --- ATURAN UNTUK HALAMAN DASHBOARD (ADMIN) ---
  if (path.startsWith('/dashboard')) {
    if (!user) return NextResponse.redirect(new URL('/login', request.url));
    if (!isAdmin) return NextResponse.redirect(new URL('/', request.url));
  }

  // --- ATURAN UNTUK HALAMAN LOGIN/REGISTER ---
  // Mencegah orang yang SUDAH login untuk kembali halaman login
  if (path.startsWith('/login') || path.startsWith('/register')) {
    if (user) {
      return NextResponse.redirect(new URL(isAdmin ? '/dashboard' : '/', request.url));
    }
  }

  // --- HALAMAN KHUSUS USER LOGIN ---
  const userOnly = ['/checkout', '/riwayat', '/profil', '/alamat', '/wishlist', '/notifikasi'];
  if (userOnly.some((p) => path === p || path.startsWith(p + '/')) && !user) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Jika semua pengecekan aman, izinkan user mengakses halaman yang dituju
  return NextResponse.next();
}

// Tentukan rute mana saja yang HARUS melewati "satpam" (middleware) ini
export const config = {
  // matcher: Memfilter agar middleware tidak dijalankan di file gambar, css, atau api internal
  matcher: [
    '/api/:path*',
    '/dashboard/:path*', 
    '/login', 
    '/register',
    '/checkout',
    '/riwayat',
    '/riwayat/:path*',
    '/profil',
    '/alamat',
    '/wishlist',
    '/notifikasi'
  ],
};