// What a block is, for the racers (can they pass, land, splash or burn) and for the
// picture (its shape and, without a texture pack, its colour).

const short = (name) => (name.startsWith("minecraft:") ? name.slice(10) : name.replace(/^.*:/, ""));

const NONE = new Set(["air", "cave_air", "void_air", "structure_void", "barrier", "invisible_bedrock", "border_block", "light_block", "moving_block", "piston_arm_collision", "sticky_piston_arm_collision"]);
const WATER = /^(flowing_)?water$|^bubble_column$|^kelp$|^seagrass$/;
const LAVA = /^(flowing_)?lava$|^(soul_)?fire$/;
const CROSS = /(^|_)(sapling|tulip|orchid|allium|azure_bluet|oxeye_daisy|dandelion|poppy|cornflower|lily_of_the_valley|wither_rose|torchflower|pitcher_plant|red_flower|yellow_flower|fern|short_grass|tall_grass|tallgrass|double_plant|dead_bush|deadbush|sugar_cane|reeds|wheat|carrots|potatoes|beetroot|nether_wart|sweet_berry_bush|web|cobweb|roots|sprouts|kelp|seagrass|bamboo_sapling|crimson_fungus|warped_fungus|hanging_roots|cave_vines.*|glow_berries|spore_blossom|sea_pickle|small_dripleaf_block|pink_petals|wildflowers|leaf_litter|bush|firefly_bush|short_dry_grass|tall_dry_grass|cactus_flower|eyeblossom|open_eyeblossom|closed_eyeblossom)$|^(brown|red)_mushroom$|coral(_fan)?(_hang\d?)?$|^grass$/;
const PASS_EXTRA = /(_|^)(sign|banner|button|pressure_plate|rail|lever|tripwire|tripwire_hook|redstone_wire|ladder|vine|vines|lichen|sculk_vein|frame|glow_frame|portal|end_portal|end_gateway|powder_snow|resin_clump)$|^(redstone|unlit_redstone|soul|colored|underwater)?_?torch|torch$|^light_block_\d+$|_wall_sign$|_hanging_sign$|^standing_banner$|^wall_banner$/;
const TORCH = /torch$/;
const THIN = /(_carpet|^carpet|pressure_plate|^snow_layer|^lily_pad|^waterlily|rail$|^redstone_wire|repeater$|comparator$|^moss_carpet)/;
const PANE = /(glass_pane|^iron_bars|_bars$)/;
const FENCE = /(fence$|_wall$|^cobblestone_wall$|^border_block$)/;
const TRANSLUCENT = /(stained_glass$|^ice$|^frosted_ice$|^slime$|^slime_block$|^honey_block$|^tinted_glass$)/;
const CUTOUT = /(leaves|^glass$|mob_spawner|^spawner$|^trial_spawner$|^vault$|^azalea$|^flowering_azalea$|^mangrove_roots$|^scaffolding$)/;

/** "air" | "water" | "lava" | "solid" for the physics. waterlogged = layer-2 water. */
export function physicsClass(name, states, waterlogged) {
  const n = short(name);
  if (NONE.has(n)) return n === "barrier" || n === "invisible_bedrock" || n === "border_block" ? "solid" : "air";
  if (WATER.test(n)) return "water";
  if (LAVA.test(n)) return "lava";
  if (CROSS.test(n) || PASS_EXTRA.test(n)) return waterlogged ? "water" : "air";
  return "solid";
}

/**
 * shape for drawing: none, cube, cutout, translucent, liquid, cross, torch, thin, slabB,
 * slabT, stairs, pane, fence
 */
export function renderShape(name, states = {}) {
  const n = short(name);
  if (NONE.has(n) || /^light_block/.test(n)) return "none";
  if (WATER.test(n) && !/kelp|seagrass/.test(n)) return "liquid";
  if (/^(flowing_)?lava$/.test(n)) return "liquid";
  if (/^(soul_)?fire$/.test(n)) return "cross";
  if (TORCH.test(n) && !/_wall_torch/.test(n)) return "torch";
  if (CROSS.test(n)) return "cross";
  if (THIN.test(n)) return "thin";
  if (/slab/.test(n) && !/double/.test(n)) {
    const top = states["minecraft:vertical_half"] === "top" || states.top_slot_bit === 1 || states.top_slot_bit === true;
    return top ? "slabT" : "slabB";
  }
  if (/stairs$/.test(n)) return "stairs";
  if (PANE.test(n)) return "pane";
  if (FENCE.test(n) && !/gate$/.test(n)) return "fence";
  if (/(_|^)(sign|banner|button|lever|ladder|vine|lichen|frame|tripwire|sculk_vein|portal|wall_torch)/.test(n)) return "none";
  if (TRANSLUCENT.test(n)) return "translucent";
  if (CUTOUT.test(n)) return "cutout";
  return "cube";
}

// approximate colours of common blocks (average of the face), used without a texture pack
const COLORS = {
  stone: "#7d7d7d", cobblestone: "#7a7a7a", mossy_cobblestone: "#6e7a5f", stone_bricks: "#7a7a7a", stonebrick: "#7a7a7a",
  smooth_stone: "#9e9e9e", granite: "#956756", diorite: "#bcbcbc", andesite: "#888889", deepslate: "#505053",
  cobbled_deepslate: "#4d4d51", tuff: "#6c6d66", calcite: "#dfe0dc", bedrock: "#555555", gravel: "#837f7e",
  dirt: "#866043", coarse_dirt: "#77553b", podzol: "#5b3f1d", mud: "#3c3a3d", clay: "#a1a6b3", sand: "#dbcfa3",
  red_sand: "#be6721", sandstone: "#d8cb9b", red_sandstone: "#b5621f", grass_block: "#6f9e4a", grass: "#6f9e4a",
  mycelium: "#6f6265", snow: "#f9fefe", ice: "#91b7fd", packed_ice: "#8db4fa", blue_ice: "#74a7fd",
  oak_planks: "#a2834f", spruce_planks: "#735531", birch_planks: "#c0af79", jungle_planks: "#a07351",
  acacia_planks: "#a85a32", dark_oak_planks: "#432b14", mangrove_planks: "#773632", cherry_planks: "#e2b2ac",
  bamboo_planks: "#c3ad54", crimson_planks: "#653046", warped_planks: "#2b6963", planks: "#a2834f",
  oak_log: "#6d5533", spruce_log: "#3a2716", birch_log: "#d8d7d2", jungle_log: "#554419", acacia_log: "#676157",
  dark_oak_log: "#3c2e1a", log: "#6d5533", oak_leaves: "#4a7a2a", leaves: "#4a7a2a", birch_leaves: "#5f8a3a",
  spruce_leaves: "#3d5e3d", jungle_leaves: "#3e8a1a", glass: "#c0dbe0", bookshelf: "#755f3c", crafting_table: "#7a5e3b",
  iron_block: "#dcdcdc", gold_block: "#f6d03d", diamond_block: "#62ede4", emerald_block: "#2ad04f",
  lapis_block: "#1f438c", redstone_block: "#af1906", coal_block: "#101010", netherite_block: "#423d3f",
  copper_block: "#c06c50", quartz_block: "#ece6df", smooth_quartz: "#ece6df", purpur_block: "#a97ea9",
  obsidian: "#0f0a18", crying_obsidian: "#200a3c", netherrack: "#6f3534", nether_bricks: "#2c1519",
  soul_sand: "#513e32", soul_soil: "#4b3a2e", basalt: "#4f4f55", blackstone: "#2a2429", glowstone: "#ab8654",
  sea_lantern: "#acc7be", prismarine: "#63a297", dark_prismarine: "#335b4b", end_stone: "#dbde9e",
  magma: "#8e3f20", slime: "#6fc05b", honey_block: "#f9bc3c", hay_block: "#a68b0c", melon_block: "#6f9123",
  pumpkin: "#c6761c", tnt: "#b2412f", bricks: "#966153", brick_block: "#966153", mud_bricks: "#89674f",
  terracotta: "#985e43", hardened_clay: "#985e43", water: "#3f76e4", flowing_water: "#3f76e4", lava: "#d4600d",
  flowing_lava: "#d4600d", bubble_column: "#3f76e4", sponge: "#c3c04a", target: "#e5b0a2", note_block: "#593b29",
  jukebox: "#593b29", furnace: "#6e6e6e", chest: "#a2782e", barrel: "#866440", beacon: "#79dcd6",
  amethyst_block: "#8562bf", moss_block: "#596d2d", dripstone_block: "#866b5c", sculk: "#0d1e24", reinforced_deepslate: "#525853",
  torch: "#ffd860", cobweb: "#e5e8ea", web: "#e5e8ea", cactus: "#5c8b2c", bamboo: "#5d8f24", scaffolding: "#ac8a4b",
  chain: "#3a3f4a", iron_bars: "#8d8f8f", lantern: "#6a5a3c", end_rod: "#e8e2d6", fire: "#e0a01c", soul_fire: "#40c6cd",
};
const DYES = { white: "#e9ecec", orange: "#f07613", magenta: "#bd44b3", light_blue: "#3aafd9", yellow: "#f8c627", lime: "#70b919", pink: "#ed8dac", gray: "#3e4447", light_gray: "#8e8e86", silver: "#8e8e86", cyan: "#158991", purple: "#792aac", blue: "#35399d", brown: "#724728", green: "#546d1b", red: "#a12722", black: "#141519" };

// colour for a block, with a different top/side for a few
export function blockColor(name, states = {}, face = "side") {
  const n = short(name);
  if (n === "grass_block" || n === "grass") return face === "up" ? "#79c05a" : face === "down" ? "#866043" : "#7a8a4a";
  if (/(_log|_wood|_stem|^log2?$)/.test(n) && face !== "side") return "#b29360";
  if (n === "sandstone" && face === "up") return "#e0d6aa";
  if (n === "tnt" && face !== "side") return "#a0a0a0";
  if (COLORS[n]) return COLORS[n];
  for (const [dye, c] of Object.entries(DYES)) {
    if (n.startsWith(dye + "_") || states.color === dye) {
      if (/concrete_powder/.test(n)) return mix(c, "#ffffff", 0.15);
      if (/terracotta|clay/.test(n)) return mix(c, "#985e43", 0.55);
      if (/glass/.test(n)) return c;
      return c;
    }
  }
  if (/planks|_door|trapdoor|fence|_slab|_stairs|sign/.test(n)) {
    for (const k of ["spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "bamboo", "crimson", "warped", "oak"]) if (n.includes(k)) return COLORS[k + "_planks"];
  }
  if (/leaves/.test(n)) return COLORS.leaves;
  if (/stone_brick|stonebrick/.test(n)) return COLORS.stone_bricks;
  if (/deepslate/.test(n)) return COLORS.deepslate;
  if (/quartz/.test(n)) return COLORS.quartz_block;
  if (/sandstone/.test(n)) return n.includes("red") ? COLORS.red_sandstone : COLORS.sandstone;
  if (/copper/.test(n)) return n.includes("oxidized") ? "#52a385" : n.includes("weathered") ? "#6c9c74" : n.includes("exposed") ? "#a17e68" : COLORS.copper_block;
  if (/blackstone/.test(n)) return COLORS.blackstone;
  if (/prismarine/.test(n)) return COLORS.prismarine;
  if (/nether_brick/.test(n)) return COLORS.nether_bricks;
  if (/brick/.test(n)) return COLORS.bricks;
  if (/purpur/.test(n)) return COLORS.purpur_block;
  if (/end_stone/.test(n)) return COLORS.end_stone;
  if (/ore$/.test(n)) return "#7f7f7f";
  if (/cobble/.test(n)) return COLORS.cobblestone;
  if (/stone/.test(n)) return COLORS.stone;
  if (/glass/.test(n)) return COLORS.glass;
  if (/coral/.test(n)) return "#d65a8d";
  if (/flower|tulip|poppy|orchid|allium|daisy|dandelion|rose|bluet/.test(n)) return "#d84a3a";
  if (/grass|fern|sapling|bush|vine|kelp|seagrass|roots|sprouts/.test(n)) return "#5f9a3a";
  return hashColor(n);
}

function hashColor(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  const hue = (h >>> 0) % 360;
  return `hsl(${hue} 22% 52%)`;
}

function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return "#" + ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0");
}

// grayscale vanilla textures that the game tints green or blue
export function tintFor(name, textureName = "") {
  const n = short(name);
  if (/water|bubble_column/.test(n)) return "#3f76e4";
  if (n === "grass_block" || n === "grass") return /top|carried/.test(textureName) || textureName === "" ? "#79c05a" : null;
  if (/^(short_grass|tall_grass|tallgrass|fern|large_fern|double_plant)$/.test(n)) return "#79c05a";
  if (/leaves/.test(n) && !/cherry|azalea|pale/.test(n)) return n.includes("spruce") ? "#619961" : n.includes("birch") ? "#80a755" : "#59ae30";
  if (/^vine$|^vines$/.test(n)) return "#59ae30";
  if (n === "waterlily" || n === "lily_pad") return "#208030";
  return null;
}

export { short as shortName };
