export type BottleFinishId = 'steel' | 'graphite' | 'cloud';

export interface BottleFinish {
  id: BottleFinishId;
  name: string;
  label: string;
  swatchHex: string;
  bodyHex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  capHex: string;
  capMetalness: number;
  capRoughness: number;
  etchColor: string;
  etchOpacity: number;
  sealHex: string;
}

export const BOTTLE_FINISHES: Record<BottleFinishId, BottleFinish> = {
  steel: {
    id: 'steel',
    name: 'Brushed 304',
    label: 'Stainless Steel',
    swatchHex: '#C8CDD2',
    bodyHex: '#D5D9DE',
    metalness: 0.94,
    roughness: 0.24,
    clearcoat: 0.15,
    clearcoatRoughness: 0.2,
    capHex: '#CFD4DA',
    capMetalness: 0.96,
    capRoughness: 0.2,
    etchColor: '#1E2126',
    etchOpacity: 0.38,
    sealHex: '#315CFF',
  },
  graphite: {
    id: 'graphite',
    name: 'Graphite Black',
    label: 'Matte Powder Coat',
    swatchHex: '#1D1F22',
    bodyHex: '#202327',
    metalness: 0.22,
    roughness: 0.56,
    clearcoat: 0.08,
    clearcoatRoughness: 0.45,
    capHex: '#C6CBD1',
    capMetalness: 0.95,
    capRoughness: 0.22,
    etchColor: '#ECEFF2',
    etchOpacity: 0.32,
    sealHex: '#315CFF',
  },
  cloud: {
    id: 'cloud',
    name: 'Cloud White',
    label: 'Ceramic Satin',
    swatchHex: '#EAEBE8',
    bodyHex: '#F0F1EE',
    metalness: 0.06,
    roughness: 0.36,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
    capHex: '#9FA5AE',
    capMetalness: 0.92,
    capRoughness: 0.25,
    etchColor: '#1B1D21',
    etchOpacity: 0.34,
    sealHex: '#315CFF',
  },
};

export interface ProductItem {
  id: string;
  name: string;
  edition: string;
  finishId: BottleFinishId;
  colorName: string;
  swatchHex: string;
  capacityMl: number;
  mrpInr: number;
  priceInr: number;
  defaultStock: number;
  weightGrams: number;
  coldHours: number;
  hotHours: number;
  diameterMm: number;
  heightMm: number;
  imageUrl: string;
  imageObjectClass: string;
  angles: Array<{ label: string; src: string; objectClass: string }>;
  tagline: string;
  description: string;
}

export const PRODUCTS: ProductItem[] = [
  {
    id: 'botcap-core-650',
    name: 'BotCap Core',
    edition: '650 ml',
    finishId: 'graphite',
    colorName: 'Graphite Black',
    swatchHex: '#1D1F22',
    capacityMl: 650,
    mrpInr: 599,
    priceInr: 499,
    defaultStock: 24,
    weightGrams: 292,
    coldHours: 24,
    hotHours: 12,
    diameterMm: 72,
    heightMm: 238,
    imageUrl: '/src/assets/images/bottle_graphite_650_1798622405169.jpg',
    imageObjectClass: 'object-cover object-center',
    angles: [
      { label: 'Front', src: '/src/assets/images/bottle_graphite_650_1798622405169.jpg', objectClass: 'object-cover object-center' },
      { label: 'Cap Detail', src: '/src/assets/images/bottle_graphite_650_1798622405169.jpg', objectClass: 'object-cover object-[50%_20%] scale-[1.85]' },
      { label: 'Threads', src: '/src/assets/images/botcap_story_macro_1798622406451.jpg', objectClass: 'object-cover object-center' },
    ],
    tagline: 'Compact everyday steel with bead-blasted matte grip.',
    description:
      'Machined from food-grade 304 stainless steel and finished in scratch-resistant Graphite powder coat. Engineered for gym bags, car cup holders, and studio desks.',
  },
  {
    id: 'botcap-steel-750',
    name: 'BotCap Steel',
    edition: '750 ml',
    finishId: 'steel',
    colorName: 'Brushed 304',
    swatchHex: '#C4C9CE',
    capacityMl: 750,
    mrpInr: 799,
    priceInr: 649,
    defaultStock: 18,
    weightGrams: 318,
    coldHours: 24,
    hotHours: 12,
    diameterMm: 74,
    heightMm: 256,
    imageUrl: '/src/assets/images/bottle_silver_750_1798622405681.jpg',
    imageObjectClass: 'object-cover object-[50%_74%] scale-[1.18]',
    angles: [
      { label: 'Front', src: '/src/assets/images/bottle_silver_750_1798622405681.jpg', objectClass: 'object-cover object-[50%_74%] scale-[1.18]' },
      { label: 'Cap Detail', src: '/src/assets/images/bottle_silver_750_1798622405681.jpg', objectClass: 'object-cover object-[50%_35%] scale-[2.15]' },
      { label: 'Threads', src: '/src/assets/images/botcap_story_macro_1798622406451.jpg', objectClass: 'object-cover object-center' },
    ],
    tagline: 'Unpainted radial-brushed steel. Pure industrial finish.',
    description:
      'Our signature architectural silhouette with micro-brushed stainless grain that catches ambient light cleanly and resists chips over years of daily use.',
  },
  {
    id: 'botcap-air-750',
    name: 'BotCap Air',
    edition: '750 ml',
    finishId: 'cloud',
    colorName: 'Cloud White',
    swatchHex: '#EAEBE8',
    capacityMl: 750,
    mrpInr: 999,
    priceInr: 799,
    defaultStock: 9,
    weightGrams: 304,
    coldHours: 26,
    hotHours: 14,
    diameterMm: 74,
    heightMm: 256,
    imageUrl: '/src/assets/images/bottle_cloud_750_1798622406173.jpg',
    imageObjectClass: 'object-cover object-center',
    angles: [
      { label: 'Front', src: '/src/assets/images/bottle_cloud_750_1798622406173.jpg', objectClass: 'object-cover object-center' },
      { label: 'Seal Collar', src: '/src/assets/images/bottle_cloud_750_1798622406173.jpg', objectClass: 'object-cover object-[50%_22%] scale-[2.1]' },
      { label: 'Threads', src: '/src/assets/images/botcap_story_macro_1798622406451.jpg', objectClass: 'object-cover object-center' },
    ],
    tagline: 'Ceramic-satin exterior with electric cobalt gasket seal.',
    description:
      'Ultra-lightweight double-wall construction with a satin ceramic glaze, titanium-grey machined cap, and signature dual-lip leak-proof silicone seal.',
  },
];

export interface EngineeringCallout {
  id: string;
  index: string;
  title: string;
  spec: string;
  description: string;
  positionClass: string;
  align: 'left' | 'right';
  revealStart: number;
  revealEnd: number;
}

export const ENGINEERING_CALLOUTS: EngineeringCallout[] = [
  {
    id: 'cap',
    index: '01',
    title: 'CNC-Machined Cap',
    spec: '±0.02 mm tolerance',
    description: 'Solid stainless crown with diamond-knurled band for effortless one-hand opening.',
    positionClass: 'top-[19%] right-[5%] lg:right-[8%]',
    align: 'right',
    revealStart: 0.44,
    revealEnd: 0.84,
  },
  {
    id: 'seal',
    index: '02',
    title: 'Leak-Proof Seal',
    spec: 'Dual-lip silicone · 3.2 turns',
    description: 'Food-grade compression gasket locks flush against the helical neck rim under full tilt.',
    positionClass: 'top-[38%] left-[5%] lg:left-[8%]',
    align: 'left',
    revealStart: 0.5,
    revealEnd: 0.86,
  },
  {
    id: 'material',
    index: '03',
    title: '304 Stainless Steel',
    spec: 'Double-wall vacuum · 24h cold',
    description: 'Copper-lined inner wall eliminates exterior condensation and preserves neutral taste.',
    positionClass: 'top-[58%] right-[5%] lg:right-[8%]',
    align: 'right',
    revealStart: 0.54,
    revealEnd: 0.88,
  },
  {
    id: 'grip',
    index: '04',
    title: 'Tactile Grip',
    spec: '72–74 mm · 292 g base',
    description: 'Chamfered silhouette and recessed silicone base ring sit quietly on every surface.',
    positionClass: 'bottom-[15%] left-[5%] lg:left-[8%]',
    align: 'left',
    revealStart: 0.58,
    revealEnd: 0.9,
  },
];

export const WHY_PILLARS = [
  {
    index: '01',
    title: 'Premium Design',
    metric: '74 mm profile',
    description:
      'Every proportion is stripped back to essentials. A continuous chamfered cylinder, flush cap seam, and micro-brushed finish built to belong anywhere.',
  },
  {
    index: '02',
    title: 'Durability',
    metric: '18/8 Grade 304',
    description:
      'Zero interior plastic liners or painted seams that flake over time. Impact-tested stainless walls hold up through years of travel, training, and daily drops.',
  },
  {
    index: '03',
    title: 'Leak Protection',
    metric: '360° airtight lock',
    description:
      'Precision 3.2-turn helical steel threads compress a replaceable dual-lip silicone ring evenly around the rim. Toss it horizontally next to your laptop without worry.',
  },
  {
    index: '04',
    title: 'Everyday Comfort',
    metric: 'Zero condensation',
    description:
      'Balanced weight distribution and a quiet silicone footing make every lift natural, while vacuum insulation keeps palms dry from ice water or hot coffee.',
  },
];

export const STORY_IMAGE = '/src/assets/images/botcap_story_macro_1798622406451.jpg';

export type InfoModalTopic = 'about' | 'contact' | 'privacy' | 'terms' | 'warranty';

export const INFO_MODAL_CONTENT: Record<
  InfoModalTopic,
  { title: string; subtitle: string; sections: Array<{ heading: string; body: string }> }
> = {
  about: {
    title: 'About BOTCAP',
    subtitle: 'Industrial design applied to daily hydration.',
    sections: [
      {
        heading: 'Our Standard',
        body: 'BOTCAP was founded in Bengaluru to strip noise out of everyday carry. We obsess over thread pitch, silicone durometer, and brushed steel grain so the simplest object in your bag feels precision-made.',
      },
      {
        heading: 'Materials',
        body: 'Every vessel uses certified food-grade 304 (18/8) stainless steel paired with BPA-free medical-grade silicone seals. No interior epoxy coatings, no disposable plastic caps.',
      },
    ],
  },
  contact: {
    title: 'Contact',
    subtitle: 'Direct support from our design studio.',
    sections: [
      {
        heading: 'Support & Orders',
        body: 'Email studio@botcap.in for sizing help, corporate gifting, or replacement silicone seals. Responses within one business day, Monday to Saturday.',
      },
      {
        heading: 'Studio Address',
        body: 'Indiranagar 100 Feet Road, Bengaluru 560038, Karnataka, India.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'Minimal data. Zero ad trackers.',
    sections: [
      {
        heading: 'What We Collect',
        body: 'We collect only the details needed to fulfill orders or answer studio inquiries. We never sell or rent personal contact details to third-party brokers.',
      },
      {
        heading: 'Local Preferences',
        body: 'Your shopping bag and finish selection remain stored privately inside your browser session.',
      },
    ],
  },
  terms: {
    title: 'Terms of Use',
    subtitle: 'Transparent terms for BOTCAP releases.',
    sections: [
      {
        heading: 'Pricing & Taxes',
        body: 'All prices are displayed in Indian Rupees (INR) inclusive of applicable GST. Orders ship within 48 hours from Bengaluru.',
      },
      {
        heading: 'Returns',
        body: 'Unused bottles in original packaging may be exchanged or refunded within 14 days of delivery.',
      },
    ],
  },
  warranty: {
    title: '5-Year Structural Warranty',
    subtitle: 'Built to outlast disposable bottles.',
    sections: [
      {
        heading: 'Coverage',
        body: 'Every BOTCAP bottle is covered for five years against vacuum insulation failure, thread deformation, and cap seal defects under normal daily use.',
      },
      {
        heading: 'Care',
        body: 'Hand-wash with warm mild soap to preserve powder-coat and brushed finishes. Spare silicone seal rings are available on request.',
      },
    ],
  },
};
