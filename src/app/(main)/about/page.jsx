'use client'
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

const FlowingMenu = dynamic(() => import("@/components/ui/FlowingMenu"), {
    ssr: false,
    loading: () => <div className="h-40" />,
});
import Reveal from "@/components/ui/reveal"



export default function About(){
    const [demoItems, setDemoItems] = useState([]);

    useEffect(() => {
        let aktif = true;
        fetch("/api/brand")
            .then((res) => (res.ok ? res.json() : []))
            .then((data) => {
                if (!aktif || !Array.isArray(data)) return;
                setDemoItems(
                    data.map((b) => ({
                        link: "#",
                        text: b.nama,
                        image: b.logo || "/brand/verse-logo.png",
                    }))
                );
            })
            .catch(() => {});
        return () => { aktif = false; };
    }, []);
    return(
        <>
            <Reveal>
                <h1 className="uppercase text-center text-4xl font-bold pt-2 pb-4">
                    Tentang
                </h1>
            </Reveal>
            <Reveal delay={0.1} y={40}>
            <div style={{ height: '600px', position: 'relative' }} className="mt-10">

                <FlowingMenu items={demoItems}
                    speed={15}
                    textColor="#ffffff"
                    bgColor="#060010"
                    marqueeBgColor="#ffffff"
                    marqueeTextColor="#060010"
                    borderColor="#ffffff"
                />
            </div>
            </Reveal>

        </>
    )
}