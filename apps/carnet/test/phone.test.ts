import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildScrubber } from "~/ai/privacy";
import {
  COUNTRIES,
  countryForNumber,
  countryFromLanguages,
  countryOf,
  formatNational,
  formatPhone,
  isInternational,
  normalizePhone,
  parsePhone,
  readPhone,
  settlePhone,
} from "~/lib/phone";
import { emptyStore } from "~/lib/store";

describe("lib/phone", () => {
  it("lists each country once, with a calling code and Belgium's trunk 0", () => {
    const isos = COUNTRIES.map((c) => c.iso);
    assert.equal(new Set(isos).size, isos.length);
    assert.ok(COUNTRIES.every((c) => /^[A-Z]{2}$/.test(c.iso)));
    assert.ok(COUNTRIES.every((c) => /^\d{1,3}$/.test(c.dial)));
    assert.deepEqual(countryOf("be"), { iso: "BE", dial: "32", trunk: "0" });
    assert.equal(countryOf("IT")?.trunk, undefined);
  });

  it("reads international numbers, with +, 00 or a written (0)", () => {
    for (const text of [
      "+32 470 12 34 56",
      "0032 470 12 34 56",
      "+32 (0)470 12 34 56",
      "+32470123456",
      "+32-470-12-34-56",
    ])
      assert.deepEqual(parsePhone(text, "FR"), {
        country: "BE",
        national: "470123456",
        detected: true,
      });
    assert.deepEqual(parsePhone("+33 6 12 34 56 78"), {
      country: "FR",
      national: "612345678",
      detected: true,
    });
    // Italy keeps its leading 0 abroad.
    assert.equal(parsePhone("+39 06 1234 5678").national, "0612345678");
  });

  it("starts a new number in the browser's region, else by interface language", () => {
    assert.equal(countryFromLanguages(["fr-BE", "fr"], "fr"), "BE");
    assert.equal(countryFromLanguages(["en-GB"], "en"), "GB");
    assert.equal(countryFromLanguages(["en-US", "fr-FR"], "fr"), "US");
    // The first language without a region doesn't hide a later one.
    assert.equal(countryFromLanguages(["fr", "fr-CH"], "fr"), "CH");
    assert.equal(countryFromLanguages(["nl", "en-CA"], "en"), "CA");
    // Bare languages name no country: no France or United States guessed.
    assert.equal(countryFromLanguages(["fr"], "en"), "GB");
    assert.equal(countryFromLanguages(["en"], "fr"), "BE");
    assert.equal(countryFromLanguages([], "fr"), "BE");
    // Regions that aren't countries, and malformed tags, are skipped.
    assert.equal(countryFromLanguages(["es-419", "not a tag"], "en"), "GB");
  });

  it("drops the trunk prefix of national numbers, for their country only", () => {
    assert.deepEqual(parsePhone("0470 12 34 56", "BE"), {
      country: "BE",
      national: "470123456",
    });
    assert.equal(parsePhone("06 12 34 56 78", "FR").national, "612345678");
    assert.equal(parsePhone("06 1234 5678", "IT").national, "0612345678");
    assert.equal(parsePhone("1 212 555 0123", "US").national, "2125550123");
    assert.equal(parsePhone("8 912 345 67 89", "RU").national, "9123456789");
  });

  it("knows a calling code only once it is complete, and prefers the current country", () => {
    assert.equal(isInternational(" +3"), true);
    assert.equal(isInternational("0032"), true);
    assert.equal(isInternational("0470"), false);
    assert.equal(parsePhone("+3", "BE").detected, undefined);
    assert.equal(parsePhone("+35", "BE").detected, undefined);
    assert.equal(parsePhone("+352", "BE").country, "LU");
    // +1 is shared: Canada stays Canada, anyone else gets the US.
    assert.equal(parsePhone("+1 416 555 0123", "CA").country, "CA");
    assert.equal(parsePhone("+1 212 555 0123", "BE").country, "US");
    assert.equal(parsePhone("+44 7700 900123", "BE").country, "GB");
  });

  it("tells countries sharing a code apart by how the number starts", () => {
    // What is stored carries only "+1": the area code says the rest.
    assert.equal(parsePhone("+1 416 555 0123").country, "CA");
    assert.equal(parsePhone("+1 604 555 0123", "BE").country, "CA");
    assert.equal(parsePhone("+1 212 555 0123", "CA").country, "US");
    assert.equal(parsePhone("+1 876 555 0123").country, "JM");
    assert.equal(parsePhone("+1 (787) 555-0123").country, "PR");
    assert.equal(parsePhone("+7 701 123 45 67").country, "KZ");
    assert.equal(parsePhone("+7 912 345 67 89").country, "RU");
    assert.equal(parsePhone("+44 1534 123456").country, "JE");
    assert.equal(parsePhone("+44 7700 900123").country, "GB");
    assert.equal(parsePhone("+262 269 61 23 45").country, "YT");
    assert.equal(parsePhone("+39 06 698 12345").country, "VA");
    assert.equal(parsePhone("+39 06 1234 5678").country, "IT");
    // While typing, the choice holds until the leading digits decide.
    assert.equal(countryForNumber("US", "4165550123"), "CA");
    assert.equal(countryForNumber("CA", "2125550123"), "US");
    assert.equal(countryForNumber("CA", "41"), "CA");
    assert.equal(countryForNumber("US", "41"), "US");
    assert.equal(countryForNumber("GB", "7"), "GB");
    assert.equal(countryForNumber("BE", "470"), "BE");
  });

  it("groups digits the way each country reads them", () => {
    assert.equal(formatNational("BE", "470123456"), "470 12 34 56");
    assert.equal(formatNational("BE", "21234567"), "2 123 45 67");
    assert.equal(formatNational("BE", "71123456"), "71 12 34 56");
    assert.equal(formatNational("FR", "612345678"), "6 12 34 56 78");
    assert.equal(formatNational("NL", "612345678"), "6 12345678");
    assert.equal(formatNational("GB", "7700900123"), "7700 900123");
    assert.equal(formatNational("GB", "2079460958"), "20 7946 0958");
    assert.equal(formatNational("US", "2125550123"), "212 555 0123");
    assert.equal(formatNational("CH", "791234567"), "79 123 45 67");
    assert.equal(formatNational("DE", "15123456789"), "151 23456789");
    assert.equal(formatNational("LU", "621123456"), "621 123 456");
    // Elsewhere: pairs, led by three digits when the count is odd.
    assert.equal(formatNational("AT", "6641234567"), "66 41 23 45 67");
    assert.equal(formatNational("AT", "123"), "123");
  });

  it("stores one readable international form", () => {
    assert.equal(formatPhone("BE", "470123456"), "+32 470 12 34 56");
    assert.equal(formatPhone("BE", ""), "");
    assert.equal(normalizePhone("0470/12.34.56", "BE"), "+32 470 12 34 56");
    assert.equal(
      normalizePhone("+33 (0)6 12 34 56 78", "BE"),
      "+33 6 12 34 56 78",
    );
    assert.equal(normalizePhone("0032470123456", "FR"), "+32 470 12 34 56");
    assert.equal(normalizePhone("  on request ", "BE"), "on request");
    // Stays within the profile schema's 40 characters.
    assert.ok(normalizePhone("+999 123456789012345", "BE").length <= 40);
  });

  it("shows the number saved when a field is left on an unfinished code", () => {
    const saved = "+32 470 12 34 56";
    const shown = { country: "BE", text: "470 12 34 56" };
    assert.deepEqual(readPhone(saved, "FR"), shown);
    assert.deepEqual(settlePhone("+3", "BE", saved), shown);
    assert.deepEqual(settlePhone("00", "FR", saved), shown);
    assert.deepEqual(settlePhone("+", "BE", saved), shown);
    // Nothing saved: an empty field, in the country shown.
    assert.deepEqual(settlePhone("+3", "FR", ""), { country: "FR", text: "" });
    // A number cleared on purpose stays empty; a typed one is grouped.
    assert.deepEqual(settlePhone("", "BE", ""), { country: "BE", text: "" });
    assert.deepEqual(settlePhone("0470123456", "BE", ""), shown);
  });
});

describe("ai/privacy with stored phone forms", () => {
  const scrubbed = (stored: string, text: string) => {
    const store = emptyStore("fr");
    store.profile.contact.phone = stored;
    return buildScrubber(store).scrub(text);
  };

  it("hides every way of writing the international number it stores", () => {
    for (const written of [
      "+32 470 12 34 56",
      "0032 470 12 34 56",
      "+32 (0)470 12 34 56",
      "0470 12 34 56",
      "0470/12.34.56",
      "470 12 34 56",
    ])
      assert.equal(
        scrubbed("+32 470 12 34 56", `Tél. ${written}.`),
        "Tél. {{phone}}.",
        written,
      );
  });

  it("hides an older national number written the international way too", () => {
    for (const written of [
      "0470 12 34 56",
      "+32 470 12 34 56",
      "0032470123456",
    ])
      assert.equal(
        scrubbed("0470 12 34 56", `Tél. ${written}.`),
        "Tél. {{phone}}.",
        written,
      );
  });

  it("leaves longer digit runs and other numbers alone", () => {
    const text = "Réf. 99047012345688, 2021-2024, +32 2 555 01 23";
    assert.equal(scrubbed("+32 470 12 34 56", text), text);
  });
});
