import { NextResponse } from "next/server";
import { getPresentationPlayback } from "@/lib/mux/lesson-playback";

/* Tokens do vídeo de apresentação do curso (aula M00_A01) para a landing de venda: sem login, só esse vídeo.
   Cada pedido assina tokens novos, com validade curta: nunca em cache. */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HEADERS = { "Cache-Control": "no-store" } as const;

export function GET() {
  const playback = getPresentationPlayback();
  if (!playback) return NextResponse.json({ error: "vídeo indisponível no momento" }, { status: 503, headers: HEADERS });
  return NextResponse.json(playback, { headers: HEADERS });
}
