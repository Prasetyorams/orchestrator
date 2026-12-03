/**
 * Tema tampilan: Terang, Gelap, atau Ikuti sistem.
 *
 * Yang diubah hanya kelas .dark di <html>; warnanya sendiri ada di
 * globals.css. Pilihannya diingat per peramban. "Ikuti sistem" adalah
 * bawaannya dan benar-benar MENGIKUTI: sistem yang berganti ke gelap saat
 * matahari terbenam ikut mengganti OpenOrchestrator yang sedang terbuka, tanpa muat
 * ulang.
 *
 * Kelas awalnya dipasang oleh THEME_SCRIPT di app/layout.tsx sebelum halaman
 * digambar; penyedia ini mengambil alih sesudahnya.
 */

export type Theme = "terang" | "gelap" | "sistem";

export const THEME_KEY = "openorchestrator.tema";

export const MEDIA = "(prefers-color-scheme: dark)";

/**
 * Dijalankan apa adanya di <head>, sebelum React ada. Harus berdiri sendiri
 * dan tidak boleh gagal: penyimpanan yang dilarang berarti ikut sistem.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");var g=t==="gelap"||(t!=="terang"&&window.matchMedia("${MEDIA}").matches);var h=document.documentElement;if(g)h.classList.add("dark");h.style.colorScheme=g?"dark":"light";}catch(e){}})();`;
