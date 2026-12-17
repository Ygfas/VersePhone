"use client";
import { motion, useReducedMotion } from "motion/react";

// Wrapper scroll-trigger generik: pakai di section yang belum punya animasi.
// Jangan dipakai membungkus komponen yang sudah pakai whileInView/useScroll
// sendiri (HeroParallax, DiaTextReveal, TextAnimate) — nanti animasinya dobel.
export default function Reveal({ children, delay = 0, y = 24, className = "" }) {
  const reduce = useReducedMotion();

  if (reduce) return <div className={className}>{children}</div>;

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
