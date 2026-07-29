import { Specimen } from '../types';
import voidVesselImg from '../assets/images/void_vessel_ceramic_1785332315327.jpg';
import austereCylinderImg from '../assets/images/austere_cylinder_ceramic_1785332329683.jpg';
import tectonicBasinImg from '../assets/images/tectonic_basin_ceramic_1785332341287.jpg';

export const SPECIMENS: Specimen[] = [
  {
    id: "001",
    title: "VOID VESSEL",
    subtitle: "Heavy Slag Stoneware Vessel",
    year: 2025,
    category: "Vessel",
    material: "Dark Slag Shale Clay",
    clayBody: "Raw Heavy Grogged Iron Stoneware",
    firingProcess: "Gas Atmospheric Reduction & Slow Cool",
    firingTemperature: "1280°C / Cone 10",
    atmosphere: "CO2 Deprived Heavy Reduction",
    dimensions: { width: 240, depth: 240, height: 320, unit: "MM" },
    weight: "5.8 KG",
    provenance: "Mark Kim Studio Archive, Toronto",
    infoLine: "DARK SLAG SHALE CLAY — CO2 DEPRIVED REDUCTION — 240 x 240 x 320 MM",
    description: "Formed using raw heavily grogged iron stoneware sourced from southern Ontario shale deposits. Fired in a gas kiln under extreme reduction, pulling metallic iron compounds to the unglazed outer skin. The interior features a deep matte manganese-cobalt wash that absorbs incoming light.",
    images: [
      voidVesselImg,
      "https://images.unsplash.com/photo-1612196808214-b8e1d6145a8c?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1576016770956-debb63d900fe?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1606744824163-985d376605aa?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1565192647048-f997ded879f0?auto=format&fit=crop&q=80&w=1400"
    ],
    glazeDetails: {
      type: "Self-Glazuring Iron Slip & Manganese Wash",
      finish: "Matte Tactile Brutalist Skin",
      texture: "Coarse Coiled Grain",
      colorPalette: ["#1e1e1e", "#2a2825", "#413d39", "#0e0e0e"]
    },
    exhibitionHistory: [
      "Brutalist Ceramics Triennial, Montreal (2025)",
      "Material Memory Exhibition, Design Gallery Toronto (2025)"
    ]
  },
  {
    id: "002",
    title: "AUSTERE CYLINDER",
    subtitle: "Monolithic Kaolin Monolith",
    year: 2024,
    category: "Cylinder",
    material: "Raw Refined White Kaolin",
    clayBody: "High-Purity English Kaolin Porcelain",
    firingProcess: "Electric Oxidation Static Air",
    firingTemperature: "1300°C / Cone 11",
    atmosphere: "Clean Stationary Neutral Air",
    dimensions: { width: 120, depth: 120, height: 400, unit: "MM" },
    weight: "3.4 KG",
    provenance: "Acquired by the Art Gallery of Ontario Permanent Craft Collection",
    infoLine: "RAW REFINED WHITE KAOLIN — STATIONARY STATIC AIR — 120 x 120 x 400 MM",
    description: "An unadorned vertical cylinder produced from pure unpigmented white kaolin. Coiled by hand and turned on a slow wheel to preserve faint finger ridges. Fired in neutral atmosphere to retain pristine alabaster tones without flash marks.",
    images: [
      austereCylinderImg,
      "https://images.unsplash.com/photo-1578749556568-bc2c40e68b61?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1506084868230-bb9d95c24759?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1447069387593-a5de0862481e?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1520408222757-6f9f95d87d5d?auto=format&fit=crop&q=80&w=1400"
    ],
    glazeDetails: {
      type: "Unglazed Polished Bisque",
      finish: "Silky Satin Matte",
      texture: "Micro-ribbed",
      colorPalette: ["#f5f4f0", "#e8e6e1", "#d8d5cd"]
    },
    exhibitionHistory: [
      "Modern Monoliths, AGO Toronto (2024)",
      "International Porcelain Triennial, Kyoto (2024)"
    ]
  },
  {
    id: "003",
    title: "TECTONIC BASIN",
    subtitle: "Cracked Slate-Silt Vessel",
    year: 2025,
    category: "Basin",
    material: "Slate-Silt Stoneore Matrix",
    clayBody: "Wild Mined Quarry Silt + 30% Coarse Grog",
    firingProcess: "Wood Fired Anagama Kiln",
    firingTemperature: "1320°C / Cone 12",
    atmosphere: "Heavy Ash Reduction & Sudden Cool",
    dimensions: { width: 300, depth: 300, height: 150, unit: "MM" },
    weight: "7.1 KG",
    provenance: "Mark Kim Studio Archive, Toronto",
    infoLine: "SLATE-SILT STONEORE MATRIX — REDUCTION SLOW-COOL — 300 x 300 x 150 MM",
    description: "Inspired by rift valleys and seismic geological stress. The thick rim is torn before firing, allowing natural thermal shock fracture lines to crystallize during the 72-hour wood firing cycle. Natural wood fly-ash creates localized glass rivulets across the interior basin.",
    images: [
      tectonicBasinImg,
      "https://images.unsplash.com/photo-1535401991746-da3d9065f69a?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1507646227500-4d389b0012be?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1595225476474-87563907a212?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1518156677180-95a2893f3e9f?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1502219680111-9a997ef2c6e1?auto=format&fit=crop&q=80&w=1400"
    ],
    glazeDetails: {
      type: "Natural Wood Fly Ash Glaze",
      finish: "Crystalline Melt & Raw Fractured Edge",
      texture: "Rough Crustaceous",
      colorPalette: ["#3b3632", "#5c5248", "#24201d", "#8c7b6c"]
    },
    exhibitionHistory: [
      "Earth & Fire Solo Survey, Craft Ontario Gallery (2025)"
    ]
  },
  {
    id: "004",
    title: "OBSIDIAN MONOLITH",
    subtitle: "High Iron Sintered Block",
    year: 2024,
    category: "Monolith",
    material: "High Iron Sintered Sediment",
    clayBody: "Iron-Rich Fireclay & Volcanic Basalt Powder",
    firingProcess: "Gas Carborundum Down-Draft Kiln",
    firingTemperature: "1260°C / Cone 9",
    atmosphere: "Neutral Instant Transition",
    dimensions: { width: 180, depth: 180, height: 280, unit: "MM" },
    weight: "6.5 KG",
    provenance: "Private Collection, Vancouver",
    infoLine: "HIGH IRON SINTERED SEDIMENT — NEUTRAL INSTANT TRANSITION — 180 x 180 x 280 MM",
    description: "A geometric slab-constructed monolith reminiscent of brutalist concrete facades. The surface is hand-scraped using steel serrated ribs before firing, creating horizontal linear striations that trap metallic shadows.",
    images: [
      "https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1518156677180-95a2893f3e9f?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1610701596007-11502861afab?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1500353391678-d7b57979d6d2?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1549490349-8643362247b5?auto=format&fit=crop&q=80&w=1400"
    ],
    glazeDetails: {
      type: "Basalt Frit Wash",
      finish: "Semi-Metallic Dark Satin",
      texture: "Serrated Striated",
      colorPalette: ["#141414", "#262626", "#3d3835"]
    },
    exhibitionHistory: [
      "Architectural Ceramics Biennial, Chicago (2024)"
    ]
  },
  {
    id: "005",
    title: "ASH GLAZE AMPHORA",
    subtitle: "Wood Fired Porcelain Vessel",
    year: 2025,
    category: "Vessel",
    material: "Wood Fired Porcelain & Pine Ash",
    clayBody: "Translucent Kaolin Body",
    firingProcess: "Single-Fired Wood Kiln (Noborigama)",
    firingTemperature: "1310°C / Cone 11",
    atmosphere: "High Temperature Heavy Wood Flash",
    dimensions: { width: 160, depth: 160, height: 280, unit: "MM" },
    weight: "3.9 KG",
    provenance: "Mark Kim Studio Archive, Toronto",
    infoLine: "WOOD FIRED PORCELAIN — HIGH TEMPERATURE REDUCTION — 160 x 160 x 280 MM",
    description: "Thrown on a kick wheel using translucent porcelain, then placed in the throat flues of a wood kiln for 4 days. Natural pine fly ash deposits accumulate on the windward shoulder, creating a glass dripping phenomenon that cascades down the vessel's unglazed foot.",
    images: [
      "https://images.unsplash.com/photo-1606744837616-56c9a5c6a90d?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1507646227500-4d389b0012be?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1549490349-8643362247b5?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1506084868230-bb9d95c24759?auto=format&fit=crop&q=80&w=1400"
    ],
    glazeDetails: {
      type: "Pine Wood Ash Melt",
      finish: "Amber-Green Vitrified Glass Drops",
      texture: "Smooth Vitrified Body",
      colorPalette: ["#6b614b", "#a39775", "#332d20", "#d1c7ad"]
    },
    exhibitionHistory: [
      "Atmospheric Firing Invitational, New York (2025)"
    ]
  },
  {
    id: "006",
    title: "CARBON TRAP BOWL",
    subtitle: "High Reduction Stoneware Dish",
    year: 2024,
    category: "Basin",
    material: "Iron Rich Stoneware & Shino Frit",
    clayBody: "High-Temperature Red Stoneware",
    firingProcess: "Heavy Carbon Trapping Gas Firing",
    firingTemperature: "1280°C / Cone 10",
    atmosphere: "Heavy Carbon Deposition",
    dimensions: { width: 220, depth: 220, height: 120, unit: "MM" },
    weight: "2.8 KG",
    provenance: "Institutional Collection",
    infoLine: "IRON RICH STONEWARE — HEAVY REDUCTION COOLING — 220 x 220 x 120 MM",
    description: "Formed with an expanded shallow rim that traps carbon soot during the early reduction phase at 980°C. As the soda-rich shino glaze melts at peak temperature, it seals grey-black carbon swirls under a translucent milky glass matrix.",
    images: [
      "https://images.unsplash.com/photo-1520408222757-6f9f95d87d5d?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1502219680111-9a997ef2c6e1?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1525964015543-eb3b55029471?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1612196808214-b8e1d6145a8c?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1595225476474-87563907a212?auto=format&fit=crop&q=80&w=1400"
    ],
    glazeDetails: {
      type: "Soda-Shino Carbon Trap Glaze",
      finish: "Craquelure Opaline Matte",
      texture: "Smooth Crinkled Glass",
      colorPalette: ["#d9d4cc", "#2b2a28", "#8a8275"]
    },
    exhibitionHistory: [
      "Contemporary Vessel Triennial, Toronto (2024)"
    ]
  },
  {
    id: "007",
    title: "SLIP CAST PITCHER",
    subtitle: "Fluid Form Architectural Pitcher",
    year: 2025,
    category: "Sculpture",
    material: "White Liquid Kaolin Slip",
    clayBody: "Molded Liquid Porcelain",
    firingProcess: "Oxidation Electric Firing",
    firingTemperature: "1240°C / Cone 6",
    atmosphere: "Clean Electric Oxidation",
    dimensions: { width: 140, depth: 180, height: 260, unit: "MM" },
    weight: "2.1 KG",
    provenance: "Mark Kim Studio Archive, Toronto",
    infoLine: "WHITE LIQUID KAOLIN — OXIDATION ELECTRIC FIRING — 140 x 180 x 260 MM",
    description: "Created by casting liquid porcelain into custom plaster molds CNC-milled from digital 3D scans of eroded river stones. The spout is hand-carved with a single swift incision while leather-hard.",
    images: [
      "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1535401991746-da3d9065f69a?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1565192647048-f997ded879f0?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1447069387593-a5de0862481e?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1576016770956-debb63d900fe?auto=format&fit=crop&q=80&w=1400"
    ],
    glazeDetails: {
      type: "Clear Satin Zinc Slip",
      finish: "Eggshell Soft Glow",
      texture: "Seamless Smooth",
      colorPalette: ["#f2f1ed", "#dcdad3", "#aba89e"]
    },
    exhibitionHistory: [
      "Digital Craft Futures, Montreal Museum of Fine Arts (2025)"
    ]
  },
  {
    id: "008",
    title: "FRACTURED CRUCIBLE",
    subtitle: "Thermal Shock Pit-Fired Vessel",
    year: 2024,
    category: "Architectural",
    material: "Thermal Shock Grog Mix",
    clayBody: "50% Coarse Kyanite Grog Clay",
    firingProcess: "Sawdust Pit Firing with Seaweed & Copper Oxide",
    firingTemperature: "950°C / Low Pit Fire",
    atmosphere: "Smothered Sawdust Organic Smoke",
    dimensions: { width: 200, depth: 200, height: 240, unit: "MM" },
    weight: "4.8 KG",
    provenance: "Private Collection, London, UK",
    infoLine: "THERMAL SHOCK GROG MIX — PIT FIRED WITH ORGANICS — 200 x 200 x 240 MM",
    description: "Surrounded by dry hardwood shavings, dried kelp, and copper carbonates inside a subterranean pit kiln. The intense local fire leaves dramatic cloud-like smoky flushes and iridescent copper blushes across the raw grogged body.",
    images: [
      "https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1500353391678-d7b57979d6d2?auto=format&fit=crop&q=80&w=1400",
      "https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&q=80&w=1400"
    ],
    glazeDetails: {
      type: "Pit Fired Smoke & Copper Flash",
      finish: "Raw Tactile Crust",
      texture: "Porous Sanded",
      colorPalette: ["#2d2720", "#8c5638", "#4f6352", "#12100d"]
    },
    exhibitionHistory: [
      "Pit Firing & Elemental Forces, Craft Council UK (2024)"
    ]
  }
];
