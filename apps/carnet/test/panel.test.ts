import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampPanelWidth,
  effectiveMaxWidth,
  parsePanelState,
  serializePanelState,
  stepPanelWidth,
} from "~/lib/panel";

describe("lib/panel helpers", () => {
  const sidebarConfig = {
    defaultWidth: 240,
    min: 200,
    max: 340,
    maxViewportRatio: 0.3,
    defaultCollapsed: false,
    persistCollapsed: true,
  };

  it("clamps panel widths within min, max, and viewport ratio caps", () => {
    assert.equal(effectiveMaxWidth(200, 340, 1440, 0.3), 340);
    assert.equal(effectiveMaxWidth(200, 340, 900, 0.3), 270);
    // Viewport ratio never drops the ceiling below min.
    assert.equal(effectiveMaxWidth(200, 340, 500, 0.3), 200);

    assert.equal(clampPanelWidth(120, 200, 340), 200);
    assert.equal(clampPanelWidth(420, 200, 340), 340);
    assert.equal(clampPanelWidth(265.4, 200, 340), 265);
    assert.equal(clampPanelWidth(Number.NaN, 200, 340), 200);
    assert.equal(clampPanelWidth(310, 200, 340, 900, 0.3), 270);
  });

  it("parses JSON, numeric, missing, out-of-range, and corrupted prefs safely", () => {
    assert.deepEqual(parsePanelState(null, sidebarConfig), {
      width: 240,
      collapsed: false,
    });
    assert.deepEqual(
      parsePanelState('{"width":280,"collapsed":true}', sidebarConfig),
      { width: 280, collapsed: true },
    );
    assert.deepEqual(
      parsePanelState('{"width":999,"collapsed":false}', sidebarConfig),
      { width: 340, collapsed: false },
    );
    assert.deepEqual(parsePanelState("295", sidebarConfig), {
      width: 295,
      collapsed: false,
    });
    assert.deepEqual(parsePanelState("{bad json", sidebarConfig), {
      width: 240,
      collapsed: false,
    });
    // Width-only panels ignore persisted collapsed flags.
    assert.deepEqual(
      parsePanelState('{"width":420,"collapsed":true}', {
        defaultWidth: 384,
        min: 300,
        max: 640,
        persistCollapsed: false,
      }),
      { width: 420, collapsed: false },
    );
  });

  it("serializes state compactly and steps cleanly for keyboard resizing", () => {
    assert.equal(
      serializePanelState({ width: 260.4, collapsed: true }, true),
      '{"width":260,"collapsed":true}',
    );
    assert.equal(
      serializePanelState({ width: 412.6, collapsed: false }, false),
      "413",
    );
    assert.equal(stepPanelWidth(240, 16, sidebarConfig, 1440), 256);
    assert.equal(stepPanelWidth(204, -16, sidebarConfig, 1440), 200);
    assert.equal(stepPanelWidth(260, 48, sidebarConfig, 900), 270);
  });
});
