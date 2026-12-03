import type { NextRequest } from "next/server";

/**
 * Penerus /api/* dari dasbor ke backend OpenOrchestrator.
 *
 * Peramban hanya bicara dengan alamat dasbor itu sendiri; server dasbor yang
 * menghubungi backend, lewat jaringan internal (API_INTERNAL_URL — di Docker
 * Compose `http://backend:8080`). Dasbor jadi bisa dibuka dari alamat mana pun
 * tanpa build ulang, dan backend tidak perlu mengenal alamat dasbor untuk CORS.
 *
 * Studio, Open Assistant, dan Robot Agent tetap memanggil backend langsung (:8080);
 * jalur ini hanya untuk peramban.
 */

export const dynamic = "force-dynamic";

/** Dibaca saat permintaan, bukan saat build: image yang sama bisa dipakai di mana pun. */
function getBackendUrl(): string {
  return (process.env.API_INTERNAL_URL ?? "http://localhost:8080").replace(/\/+$/, "");
}

/**
 * Header yang TIDAK diteruskan ke backend.
 *
 * - Hop-by-hop: hanya berlaku untuk sambungan peramban ↔ dasbor.
 * - host: fetch mengisinya sendiri untuk alamat backend.
 * - origin: permintaan dari peramban ke dasbor ini SATU ASAL. Kalau Origin
 *   ikut diteruskan, backend melihat asal (alamat dasbor) yang berbeda dari
 *   alamatnya sendiri, menganggapnya permintaan lintas asal, dan menolaknya
 *   karena alamat dasbor tidak ada di CORS_ORIGINS — padahal justru itu yang
 *   mau dihindari penerus ini.
 * - content-length: badannya dikirim ulang utuh; fetch menghitungnya sendiri.
 */
const DROPPED_REQUEST_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "origin",
  "content-length",
]);

/**
 * Header jawaban yang tidak diteruskan ke peramban. fetch sudah membuka
 * kompresinya, jadi content-encoding dan content-length yang lama tidak lagi
 * sesuai dengan isinya.
 */
const DROPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "content-encoding",
  "content-length",
]);

async function forward(req: NextRequest): Promise<Response> {
  const targetUrl = getBackendUrl() + req.nextUrl.pathname + req.nextUrl.search;

  const header = new Headers();
  req.headers.forEach((value, name) => {
    if (!DROPPED_REQUEST_HEADERS.has(name.toLowerCase())) header.set(name, value);
  });
  header.set("x-forwarded-host", req.headers.get("host") ?? "");
  header.set("x-forwarded-proto", req.nextUrl.protocol.replace(":", ""));

  // Badan dibaca utuh lebih dulu: unggahan dari dasbor (berkas ember, paket)
  // berukuran beberapa MB, dan mengirim ulang yang utuh jauh lebih sederhana
  // daripada meneruskan aliran setengah jalan.
  const hasNoBody = req.method === "GET" || req.method === "HEAD";
  const body = hasNoBody ? undefined : await req.arrayBuffer();

  let upstream: Response;

  try {
    upstream = await fetch(targetUrl, {
      method: req.method,
      headers: header,
      body: body && body.byteLength > 0 ? body : undefined,
      redirect: "manual",
      cache: "no-store",
    });
  } catch {
    // Bentuknya sama dengan galat backend, supaya dasbor menampilkannya
    // seperti galat lain — dan pesannya menyebut di mana putusnya.
    return Response.json({ error: "Dasbor tidak bisa menghubungi backend OpenOrchestrator." }, { status: 502 });
  }

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, name) => {
    if (!DROPPED_RESPONSE_HEADERS.has(name.toLowerCase())) responseHeaders.append(name, value);
  });

  // 204/205/304 tidak boleh membawa badan sama sekali.
  const withoutContent = upstream.status === 204 || upstream.status === 205 || upstream.status === 304;

  return new Response(withoutContent || req.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
export const HEAD = forward;
export const OPTIONS = forward;
