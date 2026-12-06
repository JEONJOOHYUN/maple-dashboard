import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { useHydrated, useNow, useToday, useWeek } from "./use-now.ts";

function Probe() {
  return createElement("p", null, [useNow(), useToday(), useWeek(), String(useHydrated())].join("|"));
}

test("the server render keeps the first values the pages hydrate with (no new mismatch)", () => {
  // useToday / useWeek give what kstDate(useNow()) / weekId(useNow()) gave on the server: the clock is 0 there.
  assert.equal(renderToString(createElement(Probe)), "<p>0|1970-01-01|1970-01-01|false</p>");
});
