import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { extname, join, sep } from "node:path";
import { isIP } from "node:net";
import { fileURLToPath } from "node:url";
import { openDb } from "./sqlite.ts";
import { POST } from "../app/api/game/route.ts";

const base = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.env.PORT || 4178);
const host = process.env.HOST || "127.0.0.1";
const production = process.env.NODE_ENV === "production";
if (production && !process.env.SANTA_DB) throw new Error("Укажите SANTA_DB для хранения игр");
const db = openDb(process.env.SANTA_DB || join(base, "../santa-local.sqlite"), join(base, "drizzle"));

const types: Record<string,string> = {
  ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".html": "text/html; charset=utf-8", ".webmanifest": "application/manifest+json; charset=utf-8",
  ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8"
};
const files = new Map<string, {bytes: Buffer; type: string}>();
const site = join(base, "public");
for (const name of readdirSync(site, {recursive:true, encoding:"utf8"})) {
  const type = types[extname(name)];
  if (type) files.set("/"+name.split(sep).join("/"), {bytes:readFileSync(join(site,name)), type});
}
files.set("/", {bytes: readFileSync(join(base,"index.html")), type: types[".html"]});

function problem(res: ServerResponse, status: number, error: string) {
  res.writeHead(status, {"Content-Type":"application/json; charset=utf-8"});
  res.end(JSON.stringify({error}));
}

// A single proxy on loopback overwrites the forwarding header. Direct clients
// cannot choose their own bucket. Shared Wi-Fi must allow the whole family to play.
const buckets = new Map<string, {until:number; requests:number; misses:number; creates:number}>();
function bucket(req: IncomingMessage) {
  const peer = req.socket.remoteAddress || "";
  const via = req.headers["x-forwarded-for"];
  const trusted = production && (peer === "127.0.0.1" || peer === "::1");
  const ip = trusted && typeof via === "string" && isIP(via) ? via : peer;
  const current = buckets.get(ip);
  const now = Date.now();
  if (current && now < current.until) return current;
  if (buckets.size >= 10000) buckets.delete(buckets.keys().next().value!);
  const result = {until:now+60000, requests:0, misses:0, creates:0};
  buckets.set(ip, result);
  return result;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip,b] of buckets) if (now >= b.until) buckets.delete(ip);
}, 60000).unref();

async function game(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow","POST");
    return problem(res,405,"Для игры нужен запрос POST.");
  }
  const b = bucket(req);
  function slowDown() {
    res.setHeader("Retry-After", Math.max(1,Math.ceil((b.until - Date.now()) / 1000)));
    return problem(res,429,"Слишком много попыток. Повторите через минуту.");
  }
  if (++b.requests > 2400 || b.misses >= 30) return slowDown();
  const maxBytes = 16384;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) return problem(res,413,"Слишком длинный запрос.");
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  let action: unknown;
  try { action = JSON.parse(body.toString("utf8"))?.action; } catch { /* POST handles malformed JSON. */ }
  if (action === "create" && ++b.creates > 20) return slowDown();
  const headers = new Headers();
  for (const key of ["content-type","x-santa-guest"]) {
    const value = req.headers[key];
    if (typeof value === "string") headers.set(key, value);
  }
  const reply = await POST(new Request("http://localhost/api/game", {
    method:"POST", headers, body:new Uint8Array(body)
  }), db);
  if (reply.status === 404 || reply.status === 401 || (action === "claim" && !reply.ok)) b.misses++;
  res.writeHead(reply.status, Object.fromEntries(reply.headers.entries()));
  res.end(new Uint8Array(await reply.arrayBuffer()));
}

const http = createServer(async (req,res) => {
  try {
    const path = (req.url || "/").split("?")[0];
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("X-Frame-Options","DENY");
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    if (path === "/api/game") return await game(req,res);
    const file = files.get(path);
    if (!file || (req.method !== "GET" && req.method !== "HEAD")) {
      res.writeHead(404);res.end();return;
    }
    res.setHeader("Content-Type",file.type);
    res.setHeader("Content-Length",file.bytes.length);
    if (path.startsWith("/build/")) res.setHeader("Cache-Control","public, max-age=31536000, immutable");
    else if (path !== "/") res.setHeader("Cache-Control","no-cache");
    res.end(req.method === "HEAD" ? undefined : file.bytes);
  } catch {
    if (!res.headersSent) return problem(res,500,"Не удалось открыть игру. Попробуйте ещё раз.");
    res.end();
  }
});
http.requestTimeout=15000;
http.headersTimeout=10000;
http.listen(port,host,() => {
  const address=http.address();
  console.log("Игра доступна по адресу http://"+host+":"+(typeof address==="object" && address ? address.port : port));
});
function stop() { http.close(() => { db.close(); process.exit(0); }); }
process.once("SIGTERM",stop);
process.once("SIGINT",stop);
