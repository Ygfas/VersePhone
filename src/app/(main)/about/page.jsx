'use client'
import dynamic from "next/dynamic";

const FlowingMenu = dynamic(() => import("@/components/ui/FlowingMenu"), {
    ssr: false,
    loading: () => <div className="h-40" />,
});
import Reveal from "@/components/ui/reveal"



export default function abouts(){
    // const demoItems = [
    //     { link: '#', text: 'Mojae', image: 'https://picsum.photos/600/400?random=1' },
    //     { link: '#', text: 'Sonoma', image: 'https://picsum.photos/600/400?random=2' },
    //     { link: '#', text: 'Monterey', image: 'https://picsum.photos/600/400?random=3' },
    //     { link: '#', text: 'Sequoia', image: 'https://picsum.photos/600/400?random=4' }
    // ];

    const demoItems = [
        { link: "#", text: "Samsung", image: "/brand/samsung.jpg" },
        { link: "#", text: "Apple", image: "/brand/iphone.jpg" },
        { link: "#", text: "Xiaomi", image: "/brand/Xiaomi-logo.png" },
        { link: "#", text: "Poco", image: "/brand/poco.png" },
        { link: "#", text: "Vivo", image: "/brand/vivo.jpg" },
        { link: "#", text: "Iqoo", image: "/brand/Iqoo.jpg" },
        { link: "#", text: "Oppo", image: "/brand/oppo.jpg" },
        { link: "#", text: "Realme", image: "/brand/realme.jpg" },
        // { link: "#", text: "Huawei", image: "/brand/Huawei.jpg" },
        // { link: "#", text: "Honor", image: "/brand/Honor.jpg" },
        { link: "#", text: "Tecno", image: "/brand/tecno.jpg" },
        { link: "#", text: "Infinix", image: "/brand/infinix.jpg" },
        // { link: "#", text: "Motorola", image: "/brand/Motorola.jpg" },
        // { link: "#", text: "Pixel", image: "/brand/googlepixel.jpg" },
        // { link: "#", text: "Red magic", image: "/brand/redmagic.jpg" },

    ];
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