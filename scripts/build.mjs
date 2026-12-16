import { build, transformSync } from "esbuild";
import { cpSync, readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
const out = "outputs/web";
rmSync(out,{recursive:true,force:true});
mkdirSync(out+"/drizzle",{recursive:true});
for(const name of readdirSync("drizzle")) {
  if (name.endsWith(".sql")) cpSync("drizzle/"+name,out+"/drizzle/"+name);
}
for (const name of ["art","fonts","icon.png","manifest.webmanifest","sw.js","offline.html","offline.js","offline.css"]) {
  cpSync("public/"+name,out+"/public/"+name,{recursive:true});
}
mkdirSync(out+"/public/icons",{recursive:true});
for (const size of [180,192,512]) {
  await sharp("public/art/profile.jpg").resize(size,size).png().toFile(out+"/public/icons/santa-"+size+".png");
}
const client = await build({
  entryPoints:["server/client.tsx","server/ignite.ts"],outdir:out+"/public/build",bundle:true,format:"esm",splitting:true,
  platform:"browser",target:["safari15.4","chrome96","firefox100"],jsx:"automatic",metafile:true,
  minify:true,legalComments:"eof",loader:{".webp":"file"},assetNames:"[name]-[hash]",entryNames:"[name]-[hash]",
  external:["/art/*","/fonts/*"],define:{"process.env.NODE_ENV":'"production"'}
});
const outputFor = name => Object.keys(client.metafile.outputs).find(k=>client.metafile.outputs[k].entryPoint===name);
const entry = outputFor("server/client.tsx");
const lights = transformSync(readFileSync("server/lights.css","utf8"),{loader:"css",minify:true,target:["safari15.4","chrome96","firefox100"]});
const url = p=>"/build/"+path.basename(p);
const page=readFileSync("server/index.html","utf8")
  // A partial WebP on a cold connection would leave bulbs floating in the air.
  .replace("__FIR__",readFileSync("public/art/tree.webp").toString("base64"))
  .replace("__LIGHTS__",lights.code).replace("__IGNITE__",url(outputFor("server/ignite.ts")))
  .replaceAll("__JS__",url(entry)).replaceAll("__CSS__",url(client.metafile.outputs[entry].cssBundle));
writeFileSync(out+"/index.html",page);
await build({
  entryPoints:["server/http.ts"],outfile:out+"/server.mjs",bundle:true,platform:"node",target:"node22",format:"esm"
});
console.log("Готовая веб-версия в "+out);
