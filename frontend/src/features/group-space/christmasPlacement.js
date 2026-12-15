import { z } from "zod";
import { moundHeightAt, moundSurfaces } from "./moundSurface.js";

export const CHRISTMAS_TEMPLATE = "startrack-christmas";
export const WANTED_SNOWMAN = "snowman-wanted";
const WANTED_CLUES = ["빨간 귀마개", "파란 목도리", "손에 든 금빛 별"];

const point = z.object({ x: z.number(), z: z.number(), y: z.number().default(0), rotation: z.number().default(0) });
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const clue = z.string().trim().min(1).max(160).optional();
const wantedPoster = z.object({
  title: z.string().trim().min(1).max(40),
  clues: z.array(clue.unwrap()).min(1).max(3),
  portrait: z.string().regex(/^wanted-snowman-[a-z0-9-]+\.png$/),
  sighting: clue
});
const isAdditionalWanted = (id) => /^snowman-wanted-[a-z0-9][a-z0-9-]*$/.test(id);
const gift = point.extend({ id: z.string().regex(/^gift-[1-9][0-9]?$/), hint: clue });
const snowman = point.extend({
  id: z.string().regex(/^snowman-[a-z0-9-]{1,32}$/),
  body: z.enum(["round", "tall"]).optional(),
  hat: z.enum(["earmuffs", "top", "beanie", "none"]).optional(),
  hatColor: color.optional(),
  scarf: color.optional(),
  prop: z.enum(["star", "cane", "none"]).optional(),
  wantedPoster: wantedPoster.optional()
}).refine(({ id, wantedPoster: poster }) => id === WANTED_SNOWMAN || isAdditionalWanted(id) === Boolean(poster));
const uniqueIds = (objects) => new Set(objects.map(({ id }) => id)).size === objects.length;
const placementSchema = z.object({
  tree: point.extend({ height: z.number().min(3).max(18).optional() }),
  noticeBoard: point.optional(),
  treeSign: point.optional(),
  treeGifts: z.array(point.extend({ height: z.number().min(.25).max(1.5) })).max(12).default([]),
  wantedSighting: clue,
  gifts: z.array(gift).min(10).max(40).refine((gifts) =>
    uniqueIds(gifts) && gifts.every(({ id }) => Number(id.slice("gift-".length)) <= gifts.length)),
  snowmen: z.array(snowman).min(2).max(400).refine(uniqueIds)
    .refine((entries) => entries.some(({ id }) => id === WANTED_SNOWMAN))
});

const wanted = { hat: "earmuffs", hatColor: "#e33d50", scarf: "#3f92e7", prop: "star" };
const hats = ["earmuffs", "beanie", "top", "none"];
const colors = ["#e33d50", "#3f92e7", "#e5aa38", "#38adaa", "#a885dc"];
const props = ["star", "cane", "none"];
const expressions = ["smile", "grin", "wink", "surprised", "sleepy", "grumpy", "worried", "laughing", "smirk", "shiver"];
const forestOutfits = [
  ["stacked", "pointed", "#ac314e", "#2b8169", "lantern"],
  ["wide", "bucket", "#80716b", "#bd573f", "broom"],
  ["compact", "beret", "#d59236", "#583879", "present"],
  ["tall", "top", "#323b53", "#a54168", "bell"],
  ["round", "beanie", "#614592", "#3aa8a0", "cocoa"],
  ["wide", "helmet", "#d59236", "#426ca2", "shovel"],
  ["stacked", "visor", "#4f7e83", "#853960", "camera"],
  ["compact", "pointed", "#325d92", "#c57942", "star"],
  ["wide", "beret", "#7f3c56", "#80a156", "palette"],
  ["stacked", "none", "#245e78", "#245e78", "backpack"],
  ["compact", "beanie", "#4e7749", "#ba4f59", "sled"],
  ["tall", "chef", "#edf6fa", "#b73847", "whisk"],
  ["round", "visor", "#ae5645", "#245e78", "letter"],
  ["wide", "earmuffs", "#d59236", "#426ca2", "drum"],
  ["round", "goggles", "#323b53", "#3aa8a0", "skis"],
  ["compact", "top", "#323b53", "#c57942", "book"],
  ["stacked", "helmet", "#a54168", "#4e7749", "flag"],
  ["round", "bucket", "#426ca2", "#d59236", "fishing"],
  ["wide", "goggles", "#459b91", "#7f3c56", "hockey"],
  ["compact", "chef", "#edf6fa", "#4e7749", "cocoa"],
  ["stacked", "beret", "#614592", "#d59236", "book"],
  ["tall", "bucket", "#4e7749", "#ae5645", "wateringCan"],
  ["compact", "visor", "#287ac5", "#853960", "binoculars"],
  ["wide", "beanie", "#a54168", "#4f7e83", "fishing"],
  ["tall", "none", "#853960", "#853960", "cane"],
  ["round", "top", "#614592", "#3aa8a0", "star"],
  ["compact", "goggles", "#323b53", "#ba4f59", "sled"],
  ["stacked", "earmuffs", "#426ca2", "#d59236", "lantern"],
  ["round", "helmet", "#d59236", "#245e78", "backpack"],
  ["wide", "pointed", "#ac314e", "#2b8169", "bell"]
].map(([body, hat, hatColor, scarf, prop]) => ({ body, hat, hatColor, scarf, prop }));

export function findSnowmanWinner(state, id) {
  return state?.snowmanWinners?.[id] ?? (id === WANTED_SNOWMAN ? state?.snowmanWinner : undefined);
}

export function findChristmasDiscoveryPlacement({ gifts, wantedSnowmen }, id) {
  return gifts.find(gift => gift.id === id) ?? wantedSnowmen.find(snowman => snowman.id === id);
}

export function christmasPlacement(blueprint) {
  if (blueprint?.blueprintRef?.templateKey !== CHRISTMAS_TEMPLATE) return null;
  const parsed = placementSchema.safeParse(blueprint.geometry?.christmasEvent);
  if (!parsed.success) return null;
  const placement = parsed.data;
  const mounds = moundSurfaces(blueprint.geometry);
  const onGround = (point) => ({ ...point, y: Math.max(point.y, ...mounds.map(mound => moundHeightAt(point, mound))) });
  let forestIndex = 0;
  const snowmen = placement.snowmen.map((entry, index) => {
    let forestOutfit;
    if (entry.id.startsWith("snowman-forest-")) {
      const outfitIndex = forestIndex % forestOutfits.length;
      const round = Math.floor(forestIndex / forestOutfits.length);
      forestOutfit = {
        ...forestOutfits[outfitIndex],
        expression: expressions[(outfitIndex + round) % expressions.length]
      };
      forestIndex += 1;
    }
    const snow = {
      body: index % 3 === 0 ? "tall" : "round",
      hat: hats[index % hats.length],
      hatColor: colors[Math.floor(index / hats.length) % colors.length],
      scarf: colors[(index + 1) % colors.length],
      prop: props[index % props.length],
      ...forestOutfit,
      ...onGround(entry)
    };
    if (snow.id !== WANTED_SNOWMAN) return snow;
    return { ...snow, ...wanted, wantedPoster: snow.wantedPoster ?? {
      title: "금빛 별 눈사람", clues: WANTED_CLUES, portrait: `wanted-snowman-${snow.body}.png`, sighting: placement.wantedSighting
    } };
  });
  const wantedSnowmen = snowmen.filter(({ wantedPoster: poster }) => Boolean(poster));
  for (const snow of snowmen) {
    if (snow.wantedPoster) continue;
    const matchingProps = wantedSnowmen.filter((target) => snow.hat === target.hat &&
      snow.hatColor.toLowerCase() === target.hatColor.toLowerCase() &&
      snow.scarf.toLowerCase() === target.scarf.toLowerCase()).map(({ prop }) => prop);
    if (matchingProps.includes(snow.prop)) {
      const differentProp = ["cane", "none", "star"].find((prop) => !matchingProps.includes(prop));
      if (differentProp) snow.prop = differentProp;
      else snow.scarf = "#263b52";
    }
  }
  return { ...placement, gifts: placement.gifts.map(onGround), treeGifts: placement.treeGifts.map(onGround),
    snowmen, wantedSnowmen,
    proximityHighlights: blueprint.geometry.proximityHighlights };
}

export function isStartrackOrganizer(avatarUrl) {
  // The existing profile uses the numeric GitHub account ID in avatarUrl.
  return avatarUrl === "https://avatars.githubusercontent.com/u/33351653";
}

export function visibleSpaceTemplates(templates, avatarUrl) {
  const regular = templates.filter(({ id }) => id !== CHRISTMAS_TEMPLATE);
  return isStartrackOrganizer(avatarUrl)
    ? [...regular, ...templates.filter(({ id }) => id === CHRISTMAS_TEMPLATE)]
    : regular;
}
