// Checks data/credit-unions.json is well formed and that the check script's
// matching does what the fortnightly rate check relies on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pageText, hasFigure, aprFigures } from "../check-credit-unions.mjs";

const data = JSON.parse(readFileSync(new URL("../../data/credit-unions.json", import.meta.url), "utf8"));

test("every credit union has what the page and the check need", () => {
  assert.match(data.meta.checked, /^\d{4}-\d{2}-\d{2}$/);
  const ids = new Set();
  for (const c of data.creditUnions) {
    assert.ok(c.id && !ids.has(c.id), `unique id: ${c.id}`); ids.add(c.id);
    assert.ok(c.name && c.area, `${c.id}: name and area`);
    assert.ok(c.apr > 0 && c.apr <= 12.68, `${c.id}: APR within the legal cap`);
    assert.match(c.url, /^https:\/\//, `${c.id}: https source`);
    assert.ok(c.match && c.match.includes(String(c.apr)), `${c.id}: match contains the APR`);
  }
});

test("figures are found despite markup and spacing", () => {
  const text = pageText('<p>Personal loan <strong>8.9%</strong> (9.28%&nbsp;APR)</p><script>var x="1% APR"</script>');
  assert.ok(hasFigure(text, "9.28% APR"));
  assert.ok(!hasFigure(text, "9.82% APR"));
  assert.deepEqual(aprFigures(text), ["9.28% APR"]);
  assert.ok(hasFigure(pageText("rate of *9&#37; (9.42&#37; APR)."), "9.42% APR"), "numeric entities");
  assert.ok(hasFigure(pageText("10&#x25;&nbsp;APR"), "10% APR"), "hex entities");
});
