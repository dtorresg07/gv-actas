import {
  AlignmentType, BorderStyle, CharacterSet, Document, Footer, ImageRun, Packer, PageOrientation, Paragraph, ShadingType,
  Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType,
} from "docx";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { DOC } from "@/lib/export/brand";

export const dynamic = "force-dynamic";
const S = (n: number) => z.string().max(n);
const Body = z.object({
  titulo: S(200), empresa: S(200), detalle: S(400), fecha: S(80), intro: S(6000), hallazgos: S(8000), recomendaciones: S(8000), cierre: S(3000),
  kpis: z.array(z.object({ label: S(80), valor: S(40) })).max(8),
  consolidado: z.array(z.object({ label: S(80), valor: S(40) })).max(10).optional(),
  columnas: z.array(z.object({ k: S(30), label: S(80), on: z.boolean() })).max(20),
  filas: z.array(z.record(S(2000))).max(3000),
});
const F = "Nunito";
const run = (text: string, o: { size?: number; color?: string; bold?: boolean } = {}) => new TextRun({ text, font: F, size: o.size ?? 19, color: o.color ?? DOC.text, bold: o.bold });
const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noB = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };
/** Texto con saltos de línea; las líneas que empiezan con "-" o "•" salen como viñetas. */
const bloque = (t: string) => t.split("\n").filter((l) => l.trim()).map((l) => {
  const v = /^\s*[-•]\s*/.test(l);
  return new Paragraph({ children: [run(l.replace(/^\s*[-•]\s*/, ""))], bullet: v ? { level: 0 } : undefined, spacing: { after: 80 } });
});
const titulo = (t: string) => new Paragraph({ children: [run(t.toUpperCase(), { bold: true, color: DOC.cyan, size: 18 })], spacing: { before: 260, after: 100 } });

/** Informe de relojes en Word con el manual de marca GeoVictoria (horizontal, Nunito, tabla con encabezado azul). */
export async function POST(req: Request) {
  try {
    await requireUser();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, "El informe no es válido.");
    const r = p.data;
    const dir = path.join(process.cwd(), "public");
    const [regular, bold, logo] = await Promise.all([readFile(path.join(dir, "fonts/Nunito-Regular.ttf")), readFile(path.join(dir, "fonts/Nunito-Bold.ttf")), readFile(path.join(dir, "brand/logo.png"))]);
    const cols = r.columnas.filter((c) => c.on);
    const cab = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE }, borders: noB,
      rows: [new TableRow({ children: [
        new TableCell({ width: { size: 30, type: WidthType.PERCENTAGE }, borders: noB, verticalAlign: VerticalAlign.CENTER, children: [new Paragraph({ children: [new ImageRun({ type: "png", data: logo, transformation: { width: 150, height: 26 } })] })] }),
        new TableCell({ width: { size: 70, type: WidthType.PERCENTAGE }, borders: noB, children: [
          new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(r.titulo, { bold: true, size: 28, color: DOC.title })], spacing: { after: 20 } }),
          new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(r.empresa, { bold: true, size: 20 })], spacing: { after: 20 } }),
          new Paragraph({ alignment: AlignmentType.RIGHT, children: [run([r.detalle, r.fecha].filter(Boolean).join(" · "), { size: 16, color: DOC.muted })] }),
        ] }),
      ] })],
    });
    const linea = new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: DOC.yellow, space: 1 } }, spacing: { after: 200 } });
    const bd = { style: BorderStyle.SINGLE, size: 4, color: DOC.border };
    const kpis = r.kpis.length ? new Table({
      width: { size: 100, type: WidthType.PERCENTAGE }, borders: noB,
      rows: [new TableRow({ children: r.kpis.map((k) => new TableCell({
        borders: { top: { style: BorderStyle.SINGLE, size: 18, color: DOC.yellow }, bottom: bd, left: bd, right: bd }, margins: { top: 100, bottom: 100, left: 140, right: 140 },
        children: [new Paragraph({ children: [run(k.valor, { bold: true, size: 32, color: DOC.title })] }), new Paragraph({ children: [run(k.label, { size: 16, color: DOC.muted })] })],
      })) })],
    }) : null;
    const celda = (t: string, head: boolean, i: number) => new TableCell({
      shading: head ? { type: ShadingType.CLEAR, color: "auto", fill: DOC.cyan } : i % 2 ? { type: ShadingType.CLEAR, color: "auto", fill: "F5FBFE" } : undefined,
      borders: { top: bd, bottom: bd, left: bd, right: bd }, margins: { top: 60, bottom: 60, left: 90, right: 90 },
      children: [new Paragraph({ children: [run(t, { bold: head, size: 16, color: head ? "FFFFFF" : DOC.text })] })],
    });
    const tabla = cols.length ? new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({ tableHeader: true, children: cols.map((c) => celda(c.label, true, 0)) }),
        ...r.filas.map((f, i) => new TableRow({ cantSplit: true, children: cols.map((c) => celda(f[c.k] ?? "", false, i)) }))],
    }) : null;
    const doc = new Document({
      fonts: [{ name: F, data: regular, bold, characterSet: CharacterSet.ANSI }],
      styles: { default: { document: { run: { font: F, size: 19, color: DOC.text } } } },
      sections: [{
        properties: { page: { size: { orientation: PageOrientation.LANDSCAPE }, margin: { top: 1000, bottom: 1000, left: 1100, right: 1100 } } },
        footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run("GeoVictoria · Customer Success   ", { size: 14, color: DOC.muted }), run("#Yo", { size: 14, bold: true, color: DOC.text }), run("Te", { size: 14, bold: true, color: DOC.cyan }), run("Ayudo", { size: 14, bold: true, color: DOC.yellow })] })] }) },
        children: [
          cab, linea,
          ...bloque(r.intro),
          ...(kpis ? [new Paragraph({ spacing: { after: 80 } }), kpis] : []),
          ...(r.consolidado?.length ? [titulo("Consolidado de equipos"), new Table({
            width: { size: 45, type: WidthType.PERCENTAGE },
            rows: r.consolidado.map((k, i) => new TableRow({ children: [celda(k.label, false, i), new TableCell({ borders: { top: bd, bottom: bd, left: bd, right: bd }, margins: { top: 60, bottom: 60, left: 90, right: 90 }, shading: i % 2 ? { type: ShadingType.CLEAR, color: "auto", fill: "F5FBFE" } : undefined, children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(k.valor, { bold: true, size: 18, color: DOC.title })] })] })] })),
          })] : []),
          ...(r.hallazgos.trim() ? [titulo("Lo que encontramos"), ...bloque(r.hallazgos)] : []),
          ...(tabla ? [titulo("Detalle de relojes"), tabla] : []),
          ...(r.recomendaciones.trim() ? [titulo("Recomendaciones"), ...bloque(r.recomendaciones)] : []),
          ...(r.cierre.trim() ? [new Paragraph({ spacing: { after: 160 } }), ...bloque(r.cierre)] : []),
        ],
      }],
    });
    const buf = await Packer.toBuffer(doc);
    const nombre = `Informe de relojes - ${r.empresa}`.replace(/[\\/:*?"<>|]/g, " ").slice(0, 120);
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nombre)}.docx` } });
  } catch (e) { return errorResponse(e); }
}
