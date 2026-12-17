'use client'
import React, { useState, useEffect } from 'react';
import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler";
import { FloatingNav } from "@/components/ui/floating-navbar";
import { IconHome, IconMessage, IconUser, IconBrandProducthunt, IconNews } from "@tabler/icons-react";
import { StickyBanner } from '../ui/sticky-banner';
import Link from 'next/link';

// Definisikan navItems di luar komponen agar tidak di-recreate setiap render
const navItems = [
    {
        name: "Home",
        link: "/",
        icon: <IconHome className="h-4 w-4 text-neutral-500 dark:text-white" />,
    },
    {
        name: "Products",
        link: "/products",
        icon: <IconBrandProducthunt className="h-4 w-4 text-neutral-500 dark:text-white" />,
    },
    {
        name: "About",
        link: "/about",
        icon: <IconUser className="h-4 w-4 text-neutral-500 dark:text-white" />,
    },
    {
        name: "Contact",
        link: "/contacts",
        icon: <IconMessage className="h-4 w-4 text-neutral-500 dark:text-white" />,
    },
    {
        name: "Artikel",
        link: "/artikel",
        icon: <IconNews className="h-4 w-4 text-neutral-500 dark:text-white" />,
    },
];

// Terima data 'user' dari Server Component parent
export default function Navbar({ user }) {
    const [isDark, setIsDark] = useState(false);

    useEffect(() => {
        const checkTheme = () => {
            setIsDark(document.documentElement.classList.contains("dark"));
        };

        checkTheme();

        const observer = new MutationObserver(checkTheme);
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["class"],
        });

        return () => observer.disconnect();
    }, []);

    return (
        <div className="relative">
            <div className="relative flex lg:h-[9vh] h-[8vh] flex-col overflow-y-auto ">
                <StickyBanner className="bg-gradient-to-b from-red-400 to-red-600 z-[60]">
                    <p className="mx-0 max-w-[90%] text-white drop-shadow-md md:text-xl">
                        Temukan pengalaman baru dengan smartphone terbaru kami... {''}
                        <Link href="/products" className="transition duration-200  hover:underline">
                            Baca selengkapnya
                        </Link>
                    </p>
                </StickyBanner>
            </div>

            <div className="fixed top-6 right-6 z-[55]">
                {/* Kosong atau pasang toggler cadangan jika diperlukan */}
            </div>

            {/* Oper data user ke FloatingNav */}
            <FloatingNav navItems={navItems} user={user} />
        </div>
    );
}