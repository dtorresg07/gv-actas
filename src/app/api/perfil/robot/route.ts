import { createElement } from "react";
import { errorResponse, requireUser } from "@/lib/auth";
import { store, storeReady } from "@/lib/store";
import { esAvatar } from "@/lib/avatares";
import { RobotSvg } from "@/components/Robot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** El robot de la persona (con su avatar) como SVG, para las páginas propias (Mesa y Cartera CS). */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const size = Math.min(200, Math.max(40, Number(new URL(req.url).searchParams.get("size")) || 104));
    const p = storeReady() ? await store.getJSON<{ avatar?: string | null }>(`perfil:${user.email.toLowerCase()}`).catch(() => null) : null;
    const avatar = esAvatar(p?.avatar) ? p!.avatar : null;
    const { renderToStaticMarkup } = await import("react-dom/server");
    const svg = renderToStaticMarkup(createElement(RobotSvg, { size, avatar }));
    return Response.json({ avatar, svg }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) { return errorResponse(e); }
}
