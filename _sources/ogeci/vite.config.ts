import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
const r=(p:string)=>fileURLToPath(new URL(p,import.meta.url));
export default defineConfig({
  base:"/ogeci/",
  plugins:[react(),tailwindcss()],
  resolve:{alias:{"next/image":r("./src/shims/next-image.tsx"),"next/dynamic":r("./src/shims/next-dynamic.tsx"),"next/headers":r("./src/shims/next-headers.ts")}},
  build:{outDir:"dist",emptyOutDir:true,chunkSizeWarningLimit:2000,sourcemap:false,
    // GitHub Pages (Jekyll) ne publie pas les fichiers qui commencent par « _ »
    rollupOptions:{output:{chunkFileNames:(c)=>"assets/"+c.name.replace(/^_+/,"")+"-[hash].js"}}}
});
