// app/layout.js
import { headers } from "next/headers";

export default async function RootLayout({ children }) {
    // Membaca headers membuat render dinamis sehingga nonce CSP per-request valid.
    await headers();
    return (
        <html lang="en" className="scroll-smooth" suppressHydrationWarning>
            <body className="antialiased">
                {children}
            </body>
        </html>
    );
}