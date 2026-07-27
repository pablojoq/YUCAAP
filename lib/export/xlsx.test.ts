import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { createCsv, createXlsx } from "./xlsx";

describe("exportaciones", () => {
  const rows = [{ codigo: "A-001", actividad: 'Siembra, "manual"', costo: 70000 }];

  it("genera un libro XLSX válido y escapa XML", () => {
    const archive = unzipSync(createXlsx(rows));
    expect(Object.keys(archive)).toContain("xl/worksheets/sheet1.xml");
    const sheet = strFromU8(archive["xl/worksheets/sheet1.xml"]);
    expect(sheet).toContain("Siembra, &quot;manual&quot;");
    expect(sheet).toContain("<v>70000</v>");
  });

  it("genera CSV UTF-8 con comillas escapadas", () => {
    expect(createCsv(rows)).toContain('"Siembra, ""manual"""');
  });
});
