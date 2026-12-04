import { NextResponse } from 'next/server';

export function middleware(request) {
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

  // 2. Ambil data sesi (cookie) dari browser
  const sessionCookie = request.cookies.get('user_session')?.value;

  // --- ATURAN UNTUK HALAMAN DASHBOARD (ADMIN) ---
  if (path.startsWith('/dashboard')) {
    // Jika tidak ada cookie sama sekali (belum login) -> Lempar ke login
    if (!sessionCookie) {
      return NextResponse.redirect(new URL('/login', request.url));
    }

    try {
      // Baca isi cookie
      const user = JSON.parse(sessionCookie);

      // Jika dia sudah login, TAPI rolenya bukan admin (misal: "ega" sang user) -> Lempar ke home
      if (user.role !== 'admin') {
        return NextResponse.redirect(new URL('/', request.url));
      }
    } catch (error) {
      // Jika cookie rusak/dimanipulasi -> Lempar ke login
      return NextResponse.redirect(new URL('/login', request.url));
    }
  }

  // --- ATURAN UNTUK HALAMAN LOGIN/REGISTER ---
  // Mencegah orang yang SUDAH login untuk kembali halaman login
  if (path.startsWith('/login') || path.startsWith('/register')) {
    if (sessionCookie) {
      try {
        const user = JSON.parse(sessionCookie);
        // Jika dia admin, arahkan ke dashboard. Jika user biasa, arahkan ke home.
        if (user.role === 'admin') {
          return NextResponse.redirect(new URL('/dashboard', request.url));
        } else {
          return NextResponse.redirect(new URL('/', request.url));
        }
      } catch (error) {
        // Abaikan jika cookie rusak, biarkan masuk ke halaman login
      }
    }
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
    '/register'
  ],
};