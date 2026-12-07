import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { xlsx } from "~/lib/xlsx";
import { unzip } from "~/lib/zip";

const dec = (data: Uint8Array) => new TextDecoder().decode(data);

describe("xlsx", () => {
  it("emits the OOXML spreadsheet MIME type and valid workbook XML", async () => {
    const blob = await xlsx([
      {
        name: "Candidatures",
        columns: [
          { title: "Company", width: 20 },
          { title: "Note", width: 30 },
        ],
        rows: [['=HYPERLINK("http://evil")', "A & B <test>"]],
      },
    ]);
    assert.equal(
      blob.type,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    const entries = await unzip(await blob.arrayBuffer());
    const byName = new Map(entries.map((e) => [e.name, dec(e.data)]));
    const workbook = byName.get("xl/workbook.xml") ?? "";
    const sheet1 = byName.get("xl/worksheets/sheet1.xml") ?? "";

    // Formula strings stay literal inlineStr (immune to Excel formula injection).
    assert.match(sheet1, /t="inlineStr"/);
    assert.match(sheet1, /=HYPERLINK\(&quot;http:\/\/evil&quot;\)/);
    assert.match(sheet1, /A &amp; B &lt;test&gt;/);
    // Absolute cell range on _FilterDatabase.
    assert.match(workbook, /'Candidatures'!\$A\$1:\$B\$2/);
  });

  it("sanitizes forbidden sheet name characters, length, duplicates, and apostrophes", async () => {
    const blob = await xlsx([
      {
        name: "'Job's: search / 2026 * very long sheet name exceeding limit'",
        columns: [{ title: "Col", width: 10 }],
        rows: [["Row 1"]],
      },
      {
        name: "'Job's: search / 2026 * very long sheet name exceeding limit'",
        columns: [{ title: "Col", width: 10 }],
        rows: [["Row 2"]],
      },
    ]);
    const entries = await unzip(await blob.arrayBuffer());
    const workbook = dec(
      entries.find((e) => e.name === "xl/workbook.xml")?.data ??
        new Uint8Array(),
    );

    const names = [...workbook.matchAll(/<sheet name="([^"]+)"/g)].map(
      (m) => m[1],
    );
    assert.equal(names.length, 2);
    assert.notEqual(names[0], names[1]);
    for (const name of names) {
      assert.ok(name.length <= 31, `expected <= 31 chars, got "${name}"`);
      assert.doesNotMatch(name, /[:\\/?*[\]]/);
      assert.doesNotMatch(name, /^'|'$/);
    }
    // Single quotes inside sheet names are doubled in Excel definedName formulas.
    assert.match(workbook, /'Job''s/);
  });
});
