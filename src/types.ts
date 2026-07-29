export type SpecimenCategory = 'Vessel' | 'Monolith' | 'Basin' | 'Cylinder' | 'Sculpture' | 'Architectural';

export interface Dimensions {
  width: number;
  depth: number;
  height: number;
  unit: 'MM';
}

export interface GlazeDetails {
  type: string;
  finish: string;
  texture: string;
  colorPalette: string[];
}

export interface Specimen {
  id: string; // e.g., "001"
  title: string;
  subtitle: string;
  year: number;
  category: SpecimenCategory;
  material: string;
  clayBody: string;
  firingProcess: string;
  firingTemperature: string;
  atmosphere: string;
  dimensions: Dimensions;
  weight: string;
  provenance: string;
  infoLine: string;
  description: string;
  images: string[];
  glazeDetails: GlazeDetails;
  exhibitionHistory?: string[];
}

export interface MaterialProcessInfo {
  id: string;
  name: string;
  category: 'Clay Body' | 'Atmosphere' | 'Glaze / Surface' | 'Firing Method';
  summary: string;
  details: string;
  associatedSpecimenIds: string[];
  technicalData: {
    shrinkageRate?: string;
    firingPeak?: string;
    ironContent?: string;
    grogSize?: string;
  };
}

export type ActiveOverlay = 'none' | 'grid' | 'bio' | 'specimen' | 'materialLab';
