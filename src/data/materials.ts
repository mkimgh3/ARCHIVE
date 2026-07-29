import { MaterialProcessInfo } from '../types';

export const MATERIAL_PROCESSES: MaterialProcessInfo[] = [
  {
    id: "mat-slag",
    name: "Dark Slag Shale Clay",
    category: "Clay Body",
    summary: "Iron-rich shale harvested from Ontario quarries, heavily blended with coarse fireclay grog.",
    details: "The raw shale is crushed and weathered outdoors for six months to break down rigid plate structures. When fired to Cone 10 (1280°C) under heavy reduction, bound iron oxide melts into dark metallic slag nodules that break through the surface skin.",
    associatedSpecimenIds: ["001", "004"],
    technicalData: {
      shrinkageRate: "12.4%",
      firingPeak: "1280°C (Cone 10)",
      ironContent: "7.8% Fe2O3",
      grogSize: "20-40 Mesh Granular"
    }
  },
  {
    id: "mat-kaolin",
    name: "English Kaolin Porcelain",
    category: "Clay Body",
    summary: "Refined primary kaolin with extreme purity and zero iron contaminants.",
    details: "Sourced from Cornwall primary kaolin beds, this body offers remarkable structural purity. Un-glazed surfaces achieve an alabaster-like satin feel when wet-polished with diamond pads post-bisque.",
    associatedSpecimenIds: ["002", "007"],
    technicalData: {
      shrinkageRate: "14.8%",
      firingPeak: "1300°C (Cone 11)",
      ironContent: "< 0.1% Fe2O3",
      grogSize: "Ultra-fine Sub-micron"
    }
  },
  {
    id: "mat-reduction",
    name: "CO2 Deprived Reduction Firing",
    category: "Atmosphere",
    summary: "Restricting oxygen in the gas kiln flame to force combustion gases to extract oxygen from clay minerals.",
    details: "At 950°C, air dampers are closed to create an oxygen-starved kiln atmosphere. The flame seeks oxygen atoms directly from iron oxide (Fe2O3) in the clay, converting it to black ferrous iron (FeO), creating grey-black core bodies and metallic slag surfaces.",
    associatedSpecimenIds: ["001", "003", "005", "006"],
    technicalData: {
      firingPeak: "1280°C - 1320°C",
      ironContent: "Active Reduction State"
    }
  },
  {
    id: "mat-wood-ash",
    name: "Natural Pine Wood Fly Ash",
    category: "Glaze / Surface",
    summary: "Melting pine wood ash swept through wood kiln flues during 72-hour continuous burns.",
    details: "Fly ash particles carried by wood kiln draft land on sticky clay shoulders at high temperature. Silica, alumina, and calcium in the ash fuse at 1300°C into a natural wood-ash glaze with rich olive and amber rivulets.",
    associatedSpecimenIds: ["003", "005"],
    technicalData: {
      firingPeak: "1310°C (Cone 11)",
      grogSize: "Wood Fly Ash Particles"
    }
  },
  {
    id: "mat-pit-smoke",
    name: "Organic Sawdust Pit Firing",
    category: "Firing Method",
    summary: "Subterranean pit kiln smothered with hardwood shavings, seaweed, and minerals.",
    details: "Pieces are placed directly in an earth pit surrounded by combustible organic material. As the fire burns down, the pit is capped with corrugated steel and dirt, trapping carbon smoke and metallic vapors directly into the porous clay matrix.",
    associatedSpecimenIds: ["008"],
    technicalData: {
      shrinkageRate: "8.2%",
      firingPeak: "950°C (Pit Fire)",
      grogSize: "50% Kyanite Grog"
    }
  }
];
