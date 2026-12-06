import assert from "node:assert/strict";
import test from "node:test";
import { ART_PARTS, artRect, artSrc, artVersion, latestArt } from "./art.ts";
import { SUNDAYS } from "./history.ts";
import { mergeStored } from "./stored.ts";

test("the pieces are cut where NEXON draws them, scaled with the picture", () => {
  assert.deepEqual(artRect("hero", 876, 2181), ART_PARTS.hero);
  assert.deepEqual(artRect("ground", 876, 2181), ART_PARTS.ground);
  assert.deepEqual(artRect("ground", 438, 1100), { left: 0, top: 193, width: 438, height: 61 });
  // A picture too short for the banner is not cut.
  assert.equal(artRect("ground", 876, 400), null);
});

test("the tile shows the newest week's picture up to its Sunday, and its address follows the picture", () => {
  const png = "https://lwi.nexon.com/maplestory/2026/1122_sundaymaple/261206_3DKA03JDKG.png";
  const weeks = mergeStored(SUNDAYS, [
    { sunday: "2026-11-29", notice_id: 1421, special: false, items: [{ name: "주문의 흔적 강화 비용 50% 할인" }], images: ["https://lwi.nexon.com/a.png"] },
    { sunday: "2026-12-06", notice_id: 1424, special: false, items: [{ name: "룬 경험치 버프 효과 +100%" }], images: ["https://example.com/x.png", png] },
  ]);
  // Only NEXON's addresses count: 12-06's own one, not the example.com one.
  assert.deepEqual(latestArt(weeks, "2026-12-06"), { week: "2026-12-06", v: artVersion(png) });
  // Before 12-06 is the coming Sunday's: the week before.
  assert.equal(latestArt(weeks, "2026-11-29")?.week, "2026-11-29");
  // The bundled history has no pictures.
  assert.equal(latestArt(SUNDAYS, "2026-11-08"), null);
  assert.notEqual(artVersion(png), artVersion(png.replace("3DKA", "3DKB")));
  assert.equal(artSrc({ week: "2026-12-06", v: "abc" }, "hero"), "/api/sunday/art?week=2026-12-06&part=hero&v=abc");
});
