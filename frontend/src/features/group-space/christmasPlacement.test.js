import { CHRISTMAS_TEMPLATE, christmasPlacement, visibleSpaceTemplates, WANTED_SNOWMAN } from "./christmasPlacement.js";

const tree = { x: -12, z: 13 };
const gifts = Array.from({ length: 10 }, (_, index) => ({ id: `gift-${index + 1}`, x: index, z: 8 }));
const wantedOutfit = { hat: "earmuffs", hatColor: "#e33d50", scarf: "#3f92e7", prop: "star" };
const snowmen = [
  { id: WANTED_SNOWMAN, x: 8, z: 18, hat: "top" },
  { id: "snowman-1", x: 9, z: 19, ...wantedOutfit, scarf: "#3F92E7" }
];

function blueprint(placement = {}, templateKey = CHRISTMAS_TEMPLATE) {
  return { blueprintRef: { templateKey }, geometry: { christmasEvent: { tree, gifts, snowmen, ...placement } } };
}

test("only the event blueprint activates games and keeps the wanted outfit unique", () => {
  expect(christmasPlacement(blueprint({}, "startrack"))).toBeNull();
  const placement = christmasPlacement(blueprint());
  expect(placement.tree).toEqual({ ...tree, y: 0, rotation: 0 });
  expect(placement.snowmen[0]).toMatchObject(wantedOutfit);
  expect(placement.snowmen[1].prop).toBe("cane");
  expect(placement.gifts.map(({ id }) => id)).toEqual(gifts.map(({ id }) => id));
});

test("map coordinates can add a notice board to an existing event", () => {
  expect(christmasPlacement(blueprint()).noticeBoard).toBeUndefined();
  const placement = christmasPlacement(blueprint({
    noticeBoard: { x: 7.25, z: 24.9, rotation: Math.PI },
    gifts: [{ ...gifts[0], hint: " 마당 입구 " }, ...gifts.slice(1)],
    wantedSighting: "연못 건너 숲에서 봤대요."
  }));
  expect(placement.noticeBoard).toEqual({ x: 7.25, y: 0, z: 24.9, rotation: Math.PI });
  expect(placement.gifts[0].hint).toBe("마당 입구");
  expect(placement.wantedSighting).toBe("연못 건너 숲에서 봤대요.");
});

test("entrance decorations are separate from hunt placements", () => {
  const treeSign = { x: -3.6, z: 19.1, rotation: .52 };
  const treeGift = { x: -9.2, z: 17.1, height: 1.02 };
  const placement = christmasPlacement(blueprint({ treeSign, treeGifts: [treeGift] }));

  expect(placement.treeSign).toEqual({ ...treeSign, y: 0 });
  expect(placement.treeGifts).toEqual([{ ...treeGift, y: 0, rotation: 0 }]);
  expect(placement.gifts.map(({ id }) => id)).toEqual(gifts.map(({ id }) => id));
  expect(christmasPlacement(blueprint()).treeGifts).toEqual([]);
});

test("an unfinished map stays inactive", () => {
  expect(christmasPlacement(blueprint({ gifts: gifts.slice(1) }))).toBeNull();
  expect(christmasPlacement(blueprint({ gifts: [...gifts.slice(1), gifts[1]] }))).toBeNull();
  expect(christmasPlacement(blueprint({ snowmen: [...snowmen, snowmen[0]] }))).toBeNull();
  expect(christmasPlacement(blueprint({ snowmen: [{ ...snowmen[0], id: "snowman-2" }, snowmen[1]] }))).toBeNull();
});

test("the expanded map accepts forty contiguous gifts without changing the existing placements", () => {
  const originalGifts = [...gifts, ...Array.from({ length: 10 }, (_, index) => ({
    id: `gift-${index + 11}`, x: index, z: 20
  }))];
  const expandedGifts = [...originalGifts, ...Array.from({ length: 20 }, (_, index) => ({
    id: `gift-${index + 21}`, x: index, z: 40
  }))];
  const original = christmasPlacement(blueprint({ gifts: originalGifts }));
  const expanded = christmasPlacement(blueprint({ gifts: expandedGifts }));

  expect(expanded.gifts).toHaveLength(40);
  expect(expanded.gifts.slice(0, 20)).toEqual(original.gifts);
  expect(expanded.gifts.at(-1).id).toBe("gift-40");
  expect(christmasPlacement(blueprint({ gifts: [...expandedGifts.slice(1), { ...gifts[0], id: "gift-41" }] }))).toBeNull();
});

test("extra wanted snowmen keep their authored outfit and poster", () => {
  const other = {
    id: "snowman-wanted-silk-hat", x: 4, z: 9, hat: "top", scarf: "#377f5a", prop: "cane",
    wantedPoster: {
      title: "실크햇 눈사람", clues: ["초록 목도리"], portrait: "wanted-snowman-silk-hat.png", sighting: "마당"
    }
  };
  const placement = christmasPlacement(blueprint({ snowmen: [...snowmen, other] }));
  expect(placement.wantedSnowmen.map(({ id }) => id)).toEqual([WANTED_SNOWMAN, other.id]);
  expect(placement.wantedSnowmen[1]).toMatchObject(other);
  expect(christmasPlacement(blueprint({ snowmen: [...snowmen, { ...other, wantedPoster: undefined }] }))).toBeNull();
});

test("the 219 forest snowmen use 30 outfits and 10 expressions without repeating an appearance", () => {
  const forest = Array.from({ length: 219 }, (_, index) => ({
    id: `snowman-forest-${index}`, x: index, z: 24, rotation: 1
  }));
  const placement = christmasPlacement(blueprint({ snowmen: [snowmen[0], ...forest] }));
  const woodland = placement.snowmen.slice(1);
  const outfits = woodland.map(({ body, hat, prop }) => [body, hat, prop].join("/"));
  const expressions = woodland.map(({ expression }) => expression);
  const wanted = placement.wantedSnowmen[0];

  expect(new Set(outfits).size).toBe(30);
  expect(new Set(expressions).size).toBe(10);
  expect(new Set(outfits.map((outfit, index) => `${outfit}/${expressions[index]}`)).size).toBe(forest.length);
  expect(outfits).not.toContain([wanted.body, wanted.hat, wanted.prop].join("/"));
  expect(woodland.map(({ id, x, z, rotation }) => ({ id, x, z, rotation }))).toEqual(forest);
  expect(wanted).toMatchObject(wantedOutfit);
  expect(wanted.expression).toBeUndefined();
});

test("the event card is only shown to the Startrack organizer, after the regular cards", () => {
  const event = { id: CHRISTMAS_TEMPLATE };
  const regular = [{ id: "lounge" }, { id: "startrack" }];
  const templates = [event, ...regular];
  expect(visibleSpaceTemplates(templates, "https://avatars.githubusercontent.com/u/33351653")).toEqual([...regular, event]);
  expect(visibleSpaceTemplates(templates, "https://avatars.githubusercontent.com/u/33351654")).toEqual(regular);
  expect(visibleSpaceTemplates(templates)).toEqual(regular);
});
