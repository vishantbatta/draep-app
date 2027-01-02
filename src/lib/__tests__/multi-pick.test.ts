import { describe, expect, it } from "vitest";

import {
  componentPicks,
  hasPick,
  isComponentMulti,
  multiDoneLabel,
  multiPickSummary,
  pickTypeId,
  removePick,
  setPick,
  togglePick,
} from "../multi-pick";
import {
  computeSelectionPrice,
  type DesignStep,
  type StepComponent,
} from "../myod-steps";

// "Jeans alteration"-style item: three areas, each with exact alterations.
function jeans(mode: "single" | "multi" | undefined): StepComponent {
  return {
    id: "c-jeans",
    label: "Jeans alteration",
    selectionMode: mode,
    options: [
      {
        id: "v-len",
        label: "Length",
        price: 49,
        subOptions: [
          { id: "t-short", label: "Shortening", price: 149 },
          { id: "t-long", label: "Lengthening", price: 199 },
        ],
      },
      {
        id: "v-waist",
        label: "Waist",
        price: 49,
        subOptions: [{ id: "t-tight", label: "Tightening", price: 149 }],
      },
      { id: "v-zip", label: "Zip", price: 99 },
    ],
  } as StepComponent;
}

describe("isComponentMulti", () => {
  it("is true only for a plain choice item set to multi", () => {
    expect(isComponentMulti(jeans("multi"))).toBe(true);
    expect(isComponentMulti(jeans("single"))).toBe(false);
    expect(isComponentMulti(jeans(undefined))).toBe(false);
  });

  it("leaves toggle and placement add-ons on their own flows", () => {
    expect(isComponentMulti({ ...jeans("multi"), kind: "toggle" })).toBe(false);
    expect(
      isComponentMulti({ ...jeans("multi"), placements: ["Front", "Back"] }),
    ).toBe(false);
  });
});

describe("multi picker: add, remove, one alteration per area", () => {
  it("tapping an area adds it; tapping again removes it", () => {
    let sel = togglePick(null, "v-zip");
    expect(componentPicks(sel).map((p) => p.variationId)).toEqual(["v-zip"]);
    sel = togglePick(sel, "v-zip");
    expect(sel).toBeNull();
  });

  it("adds areas with their exact alteration and keeps the others", () => {
    let sel = setPick(null, "v-len", "t-short");
    sel = setPick(sel, "v-waist", "t-tight");
    expect(componentPicks(sel)).toEqual([
      { variationId: "v-len", variationTypeId: "t-short" },
      { variationId: "v-waist", variationTypeId: "t-tight" },
    ]);
    // First pick mirrored for single-selection readers.
    expect(sel.variationId).toBe("v-len");
    expect(sel.variationTypeId).toBe("t-short");
    expect(hasPick(sel, "v-waist")).toBe(true);
    expect(hasPick(sel, "v-zip")).toBe(false);
  });

  it("a second alteration in the same area replaces, never adds", () => {
    let sel = setPick(null, "v-len", "t-short");
    sel = setPick(sel, "v-waist", "t-tight");
    sel = setPick(sel, "v-len", "t-long");
    expect(componentPicks(sel)).toHaveLength(2);
    expect(pickTypeId(sel, "v-len")).toBe("t-long");
    expect(pickTypeId(sel, "v-waist")).toBe("t-tight");
  });

  it("removing one area keeps the rest and re-mirrors the first", () => {
    let sel = setPick(null, "v-len", "t-short");
    sel = setPick(sel, "v-waist", "t-tight");
    sel = setPick(sel, "v-zip");
    const after = removePick(sel, "v-len");
    expect(componentPicks(after).map((p) => p.variationId)).toEqual([
      "v-waist",
      "v-zip",
    ]);
    expect(after?.variationId).toBe("v-waist");
    expect(after?.variationTypeId).toBe("t-tight");
    expect(removePick(removePick(after, "v-waist"), "v-zip")).toBeNull();
  });

  it("reads an old single selection as one pick", () => {
    expect(
      componentPicks({ variationId: "v-len", variationTypeId: "t-short" }),
    ).toEqual([{ variationId: "v-len", variationTypeId: "t-short" }]);
    expect(componentPicks({ variationId: "__toggle_on__" })).toEqual([]);
    expect(componentPicks(undefined)).toEqual([]);
  });
});

describe("Done label and row summary", () => {
  it("shows the count for multi pickers only", () => {
    expect(multiDoneLabel("Done", 2, true)).toBe("Done (2 selected)");
    expect(multiDoneLabel("Done", 0, true)).toBe("Done");
    expect(multiDoneLabel("Done", 1, false)).toBe("Done");
  });

  it("names every chosen area on the item row", () => {
    let sel = setPick(null, "v-len", "t-short");
    sel = setPick(sel, "v-waist", "t-tight");
    expect(multiPickSummary(jeans("multi"), sel)).toBe("Length, Waist");
  });
});

describe("estimated total", () => {
  const steps = (comp: StepComponent): DesignStep[] => [
    { id: "extras", title: "Fit, details & add-ons", isExtras: true, components: [comp] },
  ];

  it("adds area price + exact alteration price for every pick", () => {
    let sel = setPick(null, "v-len", "t-short"); // 49 + 149
    let total = computeSelectionPrice(steps(jeans("multi")), { "c-jeans": sel }, 0).total;
    expect(total).toBe(198);
    sel = setPick(sel, "v-waist", "t-tight"); // + 49 + 149
    total = computeSelectionPrice(steps(jeans("multi")), { "c-jeans": sel }, 0).total;
    expect(total).toBe(396);
    sel = setPick(sel, "v-zip"); // + 99
    total = computeSelectionPrice(steps(jeans("multi")), { "c-jeans": sel }, 0).total;
    expect(total).toBe(495);
    const less = removePick(sel, "v-len")!; // − 198
    total = computeSelectionPrice(steps(jeans("multi")), { "c-jeans": less }, 0).total;
    expect(total).toBe(297);
  });

  it("single items price exactly as before", () => {
    const total = computeSelectionPrice(
      steps(jeans("single")),
      { "c-jeans": { variationId: "v-len", variationTypeId: "t-long" } },
      100,
    ).total;
    expect(total).toBe(100 + 49 + 199);
  });
});
