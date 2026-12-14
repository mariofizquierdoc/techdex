/** @jsxRuntime automatic */
// (The pragma lets tsx and Vitest compile this file outside Next.js, whose tsconfig preserves JSX.)
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import {
  RETURN_NOTE,
  SIGNATURES_INTRO,
  deliveryDeclaration,
  holdingPhrase,
  liability,
  obligations,
  returnStatement,
} from "./acta-text";
import { dayPhrase, type ActaSnapshot, type DeliverySnapshot, type ReturnSnapshot } from "./actas";
import { formatLongDate } from "./format";
import { imageSize, letterheadMode, sniffType } from "./storage";
import { ACTA_ACCESSORIES, ACTA_ACCESSORY_LABEL, ACTA_CONDITION_LABEL, WORK_MODE_LABEL } from "./labels";

// A4 in points, with the margins of the company's Word format (twips / 20), so text clears the letterhead's bands.
const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = { top: 135, bottom: 100, left: 85, right: 71 };

// react-pdf hyphenates with English rules ("RE-SPONSABILIDAD"); wrap whole words only.
Font.registerHyphenationCallback((word) => [word]);

const BORDER = "#555";
const s = StyleSheet.create({
  page: {
    paddingTop: MARGIN.top,
    paddingBottom: MARGIN.bottom,
    paddingLeft: MARGIN.left,
    paddingRight: MARGIN.right,
    fontFamily: "Helvetica",
    fontSize: 9.5,
    color: "#111",
  },
  letterhead: { position: "absolute", top: 0, left: 0, width: PAGE.width, height: PAGE.height },
  // A logo sits in the header band above the text (which starts at MARGIN.top).
  logo: { position: "absolute", top: 40, left: MARGIN.left },
  footer: { position: "absolute", bottom: 68, left: MARGIN.left, right: MARGIN.right, fontSize: 8, textAlign: "right", color: "#444" },
  title: { fontFamily: "Helvetica-Bold", fontSize: 12.5, textAlign: "center", marginBottom: 4 },
  meta: { fontSize: 9, textAlign: "center", marginBottom: 10, color: "#333" },
  h2: { fontFamily: "Helvetica-Bold", fontSize: 10, marginTop: 10, marginBottom: 4 },
  // react-pdf quirks: a lineHeight inherited from the page hides the page number, and a unitless lineHeight is only
  // right when fontSize is set in the same style. So multi-line text styles set both.
  p: { textAlign: "justify", marginBottom: 5, fontSize: 9.5, lineHeight: 1.35 },
  bold: { fontFamily: "Helvetica-Bold" },
  table: { borderTopWidth: 0.7, borderLeftWidth: 0.7, borderColor: BORDER },
  tr: { flexDirection: "row" },
  th: {
    fontFamily: "Helvetica-Bold",
    backgroundColor: "#e8e8e8",
    fontSize: 7.5,
    padding: 3,
    borderRightWidth: 0.7,
    borderBottomWidth: 0.7,
    borderColor: BORDER,
  },
  td: { fontSize: 7.5, padding: 3, borderRightWidth: 0.7, borderBottomWidth: 0.7, borderColor: BORDER },
  kvLabel: { width: 130, fontFamily: "Helvetica-Bold" },
  checkRow: { flexDirection: "row", flexWrap: "wrap", marginTop: 6, marginBottom: 2 },
  check: { flexDirection: "row", alignItems: "center", marginRight: 14, marginBottom: 3 },
  box: { width: 9, height: 9, borderWidth: 0.8, borderColor: "#222", marginRight: 4, alignItems: "center", justifyContent: "center" },
  boxMark: { fontFamily: "Helvetica-Bold", fontSize: 7, lineHeight: 1 },
  li: { flexDirection: "row", marginBottom: 2 },
  liNum: { width: 16 },
  liNumWide: { width: 22 },
  liText: { flex: 1, textAlign: "justify", fontSize: 9.5, lineHeight: 1.35 },
  signs: { flexDirection: "row", marginTop: 22, gap: 30 },
  sign: { flex: 1 },
  signLine: { borderTopWidth: 0.8, borderColor: "#222", marginBottom: 4 },
  signLabel: { fontFamily: "Helvetica-Bold", marginBottom: 28 },
  small: { fontSize: 8, color: "#444" },
});

const dash = (v: string | undefined) => v || "—";
const blank = (v: string | undefined, len = 22) => v || "_".repeat(len);

function Checkbox({ checked, label }: { checked: boolean; label: string }) {
  return (
    <View style={s.check}>
      <View style={s.box}>{checked ? <Text style={s.boxMark}>X</Text> : null}</View>
      <Text>{label}</Text>
    </View>
  );
}

type Col = { title: string; width: number; get: (i: number) => string };

/** A bordered table; columns are widths in points summing to the text width. */
function Table({ cols, rows }: { cols: Col[]; rows: number }) {
  return (
    <View style={s.table}>
      <View style={s.tr} fixed>
        {cols.map((c) => (
          <Text key={c.title} style={[s.th, { width: c.width }]}>
            {c.title}
          </Text>
        ))}
      </View>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={s.tr} wrap={false}>
          {cols.map((c) => (
            <Text key={c.title} style={[s.td, { width: c.width }]}>
              {c.get(i)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

function KeyValues({ rows }: { rows: [string, string][] }) {
  return (
    <View>
      {rows.map(([k, v]) => (
        <View key={k} style={[s.tr, { marginBottom: 2 }]}>
          <Text style={s.kvLabel}>{k}</Text>
          <Text style={{ flex: 1 }}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

function Signature({ title, lines }: { title: string; lines: [string, string][] }) {
  return (
    <View style={s.sign}>
      <Text style={s.signLabel}>{title}</Text>
      <View style={s.signLine} />
      {lines.map(([k, v]) => (
        <Text key={k}>
          <Text style={s.bold}>{k}: </Text>
          {v}
        </Text>
      ))}
    </View>
  );
}

/** The letterhead as printed: a full-page background, or a logo sized to fit the header without distortion. */
type Letterhead = { src: string; mode: "page" } | { src: string; mode: "logo"; width: number; height: number };

const LOGO_MAX = { width: 190, height: 70 };

function toLetterhead(bytes: Buffer | null): Letterhead | null {
  const kind = bytes ? sniffType(bytes) : null;
  if (!bytes || !kind) return null;
  const src = `data:${kind.mime};base64,${bytes.toString("base64")}`;
  const size = imageSize(bytes);
  if (letterheadMode(size) === "page" || !size) return { src, mode: "page" };
  const scale = Math.min(LOGO_MAX.width / size.width, LOGO_MAX.height / size.height);
  return { src, mode: "logo", width: size.width * scale, height: size.height * scale };
}

function Frame({ letterhead, children }: { letterhead: Letterhead | null; children: ReactNode }) {
  return (
    <Page size="A4" style={s.page}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image, not an HTML img */}
      {letterhead?.mode === "page" ? <Image fixed src={letterhead.src} style={s.letterhead} /> : null}
      {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image, not an HTML img */}
      {letterhead?.mode === "logo" ? <Image fixed src={letterhead.src} style={[s.logo, { width: letterhead.width, height: letterhead.height }]} /> : null}
      {children}
      <Text style={s.footer} fixed render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
    </Page>
  );
}

/** "En la ciudad de Guayaquil, a los veinticinco días del mes de noviembre de 2026" */
function opening(snap: ActaSnapshot) {
  const d = new Date(snap.issuedAt);
  const month = formatLongDate(d).split(" de ")[1];
  const city = snap.place ? `En la ciudad de ${snap.place}, ` : "";
  const day = dayPhrase(d.getDate());
  return `${city}${city ? day : day.charAt(0).toUpperCase() + day.slice(1)} del mes de ${month} de ${d.getFullYear()}`;
}

function companyName(snap: ActaSnapshot) {
  return snap.company.ruc ? `${snap.company.legalName} (RUC ${snap.company.ruc})` : snap.company.legalName;
}

function Header({ title, snap, dateLabel }: { title: string; snap: ActaSnapshot; dateLabel: string }) {
  return (
    <>
      <Text style={s.title}>{title}</Text>
      <Text style={s.meta}>
        Acta N.º {snap.number} · {dateLabel}: {formatLongDate(snap.issuedAt)}
        {snap.place ? ` · Lugar: ${snap.place}` : ""}
      </Text>
    </>
  );
}

function PersonBlock({ snap, extra = [] }: { snap: ActaSnapshot; extra?: [string, string][] }) {
  const p = snap.person;
  return (
    <KeyValues
      rows={[
        ["Nombres y apellidos", p.name],
        ["Cédula de identidad", blank(p.nationalId)],
        ["Cargo", dash(p.jobTitle)],
        ["Departamento", dash(p.department)],
        ["Sucursal", dash(p.branch)],
        ...extra,
      ]}
    />
  );
}

function DeliveryActa({ snap, letterhead }: { snap: DeliverySnapshot; letterhead: Letterhead | null }) {
  const company = snap.company.legalName;
  const rows = snap.rows;
  const allNew = rows.every((r) => r.condition === "NUEVO");
  const anyNew = rows.some((r) => r.condition === "NUEVO");
  const terms = liability(snap.company.itContact);
  return (
    <Document title={`Acta de entrega ${snap.number}`} author={company} language="es">
      <Frame letterhead={letterhead}>
        <Header title="ACTA DE ENTREGA-RECEPCIÓN DE EQUIPOS TECNOLÓGICOS Y RESPONSABILIDAD" snap={snap} dateLabel="Fecha de entrega" />
        {snap.company.address ? <Text style={[s.small, { textAlign: "center", marginTop: -6, marginBottom: 8 }]}>{snap.company.address}</Text> : null}

        <Text style={s.p}>
          {opening(snap)}, se deja constancia de que <Text style={s.bold}>{companyName(snap)}</Text> hace entrega de los
          siguientes equipos tecnológicos {holdingPhrase(rows.map((r) => r.ownership))} al colaborador{" "}
          <Text style={s.bold}>{snap.person.name}</Text>, portador de la cédula de ciudadanía N.º {blank(snap.person.nationalId, 14)}, quien
          desempeña el cargo de {snap.person.jobTitle || "_".repeat(18)}.
        </Text>

        <Text style={s.h2} minPresenceAhead={60}>1. Datos del colaborador</Text>
        <PersonBlock
          snap={snap}
          extra={[["Modalidad de trabajo", snap.workMode ? WORK_MODE_LABEL[snap.workMode] : "( ) Presencial   ( ) Teletrabajo   ( ) Híbrida"]]}
        />

        <Text style={s.h2} minPresenceAhead={60}>2. Equipos entregados</Text>
        <Table
          rows={rows.length}
          cols={[
            { title: "#", width: 16, get: (i) => String(i + 1) },
            { title: "Equipo", width: 60, get: (i) => rows[i].category },
            { title: "Marca", width: 50, get: (i) => dash(rows[i].brand) },
            { title: "Modelo", width: 72, get: (i) => dash(rows[i].model) },
            { title: "N.º de serie", width: 72, get: (i) => dash(rows[i].serialNumber) },
            { title: "Código", width: 50, get: (i) => rows[i].assetTag },
            { title: "Estado", width: 42, get: (i) => ACTA_CONDITION_LABEL[rows[i].condition] },
            { title: "Accesorios incluidos", width: 77, get: (i) => dash(rows[i].accessories) },
          ]}
        />
        <View style={s.checkRow}>
          {ACTA_ACCESSORIES.map((a) => (
            <Checkbox key={a} checked={snap.accessories[a]} label={ACTA_ACCESSORY_LABEL[a]} />
          ))}
          <Text>Otros accesorios: {blank(snap.otherAccessories, 26)}</Text>
        </View>
        <View style={s.checkRow}>
          <Text style={{ marginRight: 10 }}>Estado de los equipos al momento de la entrega:</Text>
          <Checkbox checked={anyNew} label="Nuevo" />
          <Checkbox checked={!allNew} label="Usado" />
        </View>
        <Text style={s.p}>
          <Text style={s.bold}>Observaciones al momento de la entrega (rayones, golpes, defectos existentes): </Text>
          {snap.observations || "Ninguna."}
        </Text>

        <Text style={s.h2} minPresenceAhead={60}>3. Declaración de recepción</Text>
        {deliveryDeclaration(company).map((t, i) => (
          <Text key={i} style={s.p}>
            {t}
          </Text>
        ))}

        <Text style={s.h2} minPresenceAhead={60}>4. Obligaciones del colaborador</Text>
        <Text style={s.p}>Al firmar esta acta, me comprometo a:</Text>
        {obligations(snap.company.itContact).map((t, i) => (
          <View key={i} style={s.li} wrap={false}>
            <Text style={s.liNum}>{i + 1}.</Text>
            <Text style={s.liText}>{t}</Text>
          </View>
        ))}

        <Text style={s.h2} minPresenceAhead={60}>5. Responsabilidad</Text>
        <Text style={s.p}>{terms.intro}</Text>
        {terms.items.map((c, i) => (
          <View key={i} style={s.li} wrap={false}>
            <Text style={s.liNumWide}>5.{i + 1}</Text>
            <Text style={s.liText}>
              <Text style={s.bold}>{c.label}</Text> {c.text}
            </Text>
          </View>
        ))}

        <View wrap={false}>
          <Text style={s.h2} minPresenceAhead={60}>6. Firmas</Text>
          <Text style={s.p}>{SIGNATURES_INTRO}</Text>
          <View style={s.signs}>
            <Signature
              title={`Entregado por ${company}`}
              lines={[
                ["Nombre", snap.signer.name],
                ["Cargo", blank(snap.signer.jobTitle)],
                ["Fecha", "____ / ____ / ________"],
              ]}
            />
            <Signature
              title="Recibido por el colaborador"
              lines={[
                ["Nombre", snap.person.name],
                ["C.I.", blank(snap.person.nationalId)],
                ["Fecha", "____ / ____ / ________"],
              ]}
            />
          </View>
          <Text style={[s.small, { marginTop: 18 }]}>{RETURN_NOTE}</Text>
        </View>
      </Frame>
    </Document>
  );
}

function ReturnActa({ snap, letterhead }: { snap: ReturnSnapshot; letterhead: Letterhead | null }) {
  const company = snap.company.legalName;
  const rows = snap.rows;
  return (
    <Document title={`Acta de devolución ${snap.number}`} author={company} language="es">
      <Frame letterhead={letterhead}>
        <Header title="ACTA DE DEVOLUCIÓN DE EQUIPOS TECNOLÓGICOS" snap={snap} dateLabel="Fecha de devolución" />

        <Text style={s.p}>
          {opening(snap)}, el colaborador <Text style={s.bold}>{snap.person.name}</Text>, portador de la cédula de ciudadanía
          N.º {blank(snap.person.nationalId, 14)}, devuelve a <Text style={s.bold}>{companyName(snap)}</Text> los equipos que le fueron
          entregados
          {snap.delivery
            ? ` mediante el acta de entrega N.º ${snap.delivery.number} del ${formatLongDate(snap.delivery.issuedAt)}`
            : " (acta de entrega no registrada en el sistema)"}
          .
        </Text>

        <Text style={s.h2} minPresenceAhead={60}>1. Datos del colaborador</Text>
        <PersonBlock snap={snap} />

        <Text style={s.h2} minPresenceAhead={60}>2. Equipos devueltos</Text>
        <Table
          rows={rows.length}
          cols={[
            { title: "#", width: 16, get: (i) => String(i + 1) },
            { title: "Equipo", width: 62, get: (i) => [rows[i].category, rows[i].brand, rows[i].model].filter(Boolean).join(" ") },
            { title: "Código", width: 50, get: (i) => rows[i].assetTag },
            { title: "N.º de serie", width: 70, get: (i) => dash(rows[i].serialNumber) },
            { title: "Devuelto", width: 44, get: (i) => (rows[i].returned ? "Sí" : "No") },
            { title: "Estado a la devolución", width: 62, get: (i) => (rows[i].condition ? ACTA_CONDITION_LABEL[rows[i].condition!] : "—") },
            { title: "Observaciones", width: 135, get: (i) => dash(rows[i].notes) },
          ]}
        />
        <Text style={[s.p, { marginTop: 6 }]}>
          <Text style={s.bold}>Observaciones generales: </Text>
          {snap.observations || "Ninguna."}
        </Text>

        <Text style={s.h2} minPresenceAhead={60}>3. Constancia</Text>
        <Text style={s.p}>{returnStatement(company)}</Text>

        <View wrap={false}>
          <Text style={s.h2} minPresenceAhead={60}>4. Firmas</Text>
          <Text style={s.p}>{SIGNATURES_INTRO}</Text>
          <View style={s.signs}>
            <Signature
              title="Entregado por el colaborador"
              lines={[
                ["Nombre", snap.person.name],
                ["C.I.", blank(snap.person.nationalId)],
                ["Fecha", "____ / ____ / ________"],
              ]}
            />
            <Signature
              title={`Recibido por ${company}`}
              lines={[
                ["Nombre", snap.signer.name],
                ["Cargo", blank(snap.signer.jobTitle)],
                ["Fecha", "____ / ____ / ________"],
              ]}
            />
          </View>
        </View>
      </Frame>
    </Document>
  );
}

/** Renders an acta from its frozen snapshot; the letterhead is optional. */
export async function renderActaPdf(snapshot: ActaSnapshot, letterheadBytes: Buffer | null): Promise<Buffer> {
  const letterhead = toLetterhead(letterheadBytes);
  const doc =
    snapshot.type === "DELIVERY" ? (
      <DeliveryActa snap={snapshot} letterhead={letterhead} />
    ) : (
      <ReturnActa snap={snapshot} letterhead={letterhead} />
    );
  return renderToBuffer(doc);
}
