import crypto from 'crypto';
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

  // CSP dengan nonce per-request untuk halaman (Next otomatis memasang nonce di script-nya).
  const nonce = crypto.randomBytes(16).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://images.unsplash.com https://image.thum.io",
    "font-src 'self' data:",
    `connect-src 'self'${isDev ? ' ws: http://localhost:*' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; ');

  const cspRequestHeaders = new Headers(request.headers);
  cspRequestHeaders.set('x-nonce', nonce);
  cspRequestHeaders.set('Content-Security-Policy', csp);
  const pageNext = () => {
    const res = NextResponse.next({ request: { headers: cspRequestHeaders } });
    res.headers.set('Content-Security-Policy', csp);
    return res;
  };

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
  return pageNext();
}

// Tentukan rute mana saja yang HARUS melewati "satpam" (middleware) ini
export const config = {
  // matcher: Memfilter agar middleware tidak dijalankan di file gambar, css, atau api internal
  matcher: [
    '/api/:path*',
    // semua halaman (kecuali aset statis & upload) agar CSP terpasang di setiap halaman
    '/((?!api|_next/static|_next/image|favicon.ico|uploads|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|css|js|map|txt|xml|woff2?)$).*)',
  ],
};