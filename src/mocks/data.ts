import type { Category, Goods, GoodsDetail } from '@/types/goods'

// 本地开发用的假数据：没有配置 JAVA_API_BASE_URL 时 services 会读这里
// 部分数据取自线上商品页 /diesel-heater-c_44649/…-p_010268148330（2026-12 抓取）

export const CATEGORIES: Category[] = [
  { id: '10321', slug: 'diesel-heater', name: 'Diesel Heater' },
  { id: '44649', slug: 'diesel-heater', name: 'Diesel Heater' },
  { id: '10050', slug: 'ice-maker', name: 'Ice Maker' },
]

/** 分类层级（面包屑用）：Heating, Venting & Cooling > Heaters > Space Heaters > Gas Heaters > Diesel Heater */
export const CATEGORY_PATH: Record<string, Category[]> = {
  '44649': [
    { id: '40012', slug: 'heating-venting-cooling', name: 'Heating, Venting & Cooling' },
    { id: '40166', slug: 'heaters', name: 'Heaters' },
    { id: '40989', slug: 'space-heaters', name: 'Space Heaters' },
    { id: '42855', slug: 'gas-heaters', name: 'Gas Heaters' },
    { id: '44649', slug: 'diesel-heater', name: 'Diesel Heater' },
  ],
}

const [heater10321, heater44649, ice] = CATEGORIES

export const GOODS: Goods[] = [
  {
    id: '010268148330',
    slug: 'vevor-diesel-heater-dc-12-24v-1-98-gal-7-5-l-fuel-tank-aluminum-element-for-outdoor-camping-fast-heating-at-max-18045-ft-with-bluetooth-app-control-remote-control-and-lcd-panel-co-alarm',
    title:
      'VEVOR Diesel Heater DC 12-24V 1.98 Gal / 7.5 L Fuel Tank Aluminum Element, For Outdoor Camping, Fast Heating at Max 18045 ft, with Bluetooth App Control, Remote Control, and LCD Panel, CO Alarm',
    price: 255.9,
    category: heater44649,
  },
  {
    id: '010474297362',
    slug: 'vevor-diesel-heater-dc-12-24v-1-32-gal-5-l-fuel-tank-for-max-18045-ft-for-outdoor-camping-aluminum-element-fast-heating-with-bluetooth-app-control-remote-control-and-lcd-panel-co-alarm',
    title: 'VEVOR Diesel Heater DC 12-24V 1.32 Gal / 5 L Fuel Tank (Green)',
    price: 229.9,
    category: heater44649,
  },
  {
    id: '010713926018',
    slug: 'vevor-diesel-heater-dc-12-24v-1-85-gal-7-l-fuel-tank-diesel-air-heater-for-outdoor-camping-aluminum-element-fast-heating-with-bluetooth-app-control-remote-control-and-lcd-panel-co-alarm',
    title: 'VEVOR Diesel Heater DC 12-24V 1.85 Gal / 7 L Fuel Tank (Orange)',
    price: 239.9,
    category: heater44649,
  },
  {
    id: '010918716540',
    slug: 'vevor-diesel-air-heater-diesel-parking-heater-8-kw-dc-12-24v-with-remote-control',
    title: 'VEVOR Diesel Air Heater 8KW DC 12V/24V with Remote Control',
    price: 129.99,
    category: heater10321,
  },
  { id: '020100001001', slug: 'vevor-ice-maker-33lbs', title: 'VEVOR Ice Maker 33lbs/24H', price: 129.99, category: ice },
  { id: '020100001002', slug: 'vevor-commercial-ice-machine-100lbs', title: 'VEVOR Commercial Ice Machine 100lbs', price: 459.0, category: ice },
]

const ref = (id: string) => {
  const g = GOODS.find((x) => x.id === id)!
  return { id: g.id, slug: g.slug, category: g.category }
}

/** 详情数据：主推商品给完整数据，其他商品给最少数据 */
export function goodsDetailOf(g: Goods): GoodsDetail {
  const base: GoodsDetail = {
    ...g,
    skuCode: `SKU${g.id}`,
    brand: 'VEVOR',
    currency: 'USD',
    badges: [],
    images: [{ url: '', alt: g.title }],
    variants: [],
    bullets: [],
    specs: [],
    descriptionHtml: `<p>${g.title}</p>`,
    breadcrumb: CATEGORY_PATH[g.category.id] ?? [g.category],
    manuals: [],
    qa: { count: 0, top: [] },
    inStock: true,
  }
  if (g.id !== '010268148330') return base
  return {
    ...base,
    skuCode: '26NKCYJRQFCKJ54FL001V1',
    seoTitle: 'VEVOR Portable Diesel-Fired Heater – 12-24V, 1.98 Gal Tank',
    seoDescription:
      'Cold nights ruining your trip? VEVOR portable diesel-fired heater brings 5-minute heat, low fuel use, and Bluetooth app control for RVs and tents. Shop now!',
    originalPrice: 299.99,
    badges: ['Deals'],
    images: Array.from({ length: 19 }, (_, i) => ({ url: '', alt: `${g.title} – image ${i + 1}` })),
    rating: {
      value: 4.4,
      count: 76,
      distribution: { 5: 70, 4: 17, 3: 4, 2: 5, 1: 4 },
      summary:
        'The diesel heater is praised for its strong heat output, fuel efficiency, quiet operation, and durable build, though some users noted issues with vent hoses, temperature control, and outdoor durability.',
    },
    variants: [
      {
        name: 'Color',
        options: [
          { label: 'Black', selected: true, available: true, goods: ref('010268148330') },
          { label: 'Green', selected: false, available: true, goods: ref('010474297362') },
          { label: 'Orange', selected: false, available: false, goods: ref('010713926018') },
        ],
      },
      {
        name: 'Fuel Tank Capacity',
        options: [
          { label: '5L', selected: false, available: true, goods: ref('010474297362') },
          { label: '7L', selected: false, available: false, goods: ref('010713926018') },
          { label: '7.5L', selected: true, available: true, goods: ref('010268148330') },
        ],
      },
    ],
    bullets: [
      'Fast Heating: upgraded aluminum heating body, warm air in about 5 minutes, DC 12-24V, covers 161-194 ft² / 15-18 m²',
      'Low Fuel Consumption: only 0.05-0.1 gal/h (0.18-0.34 L/h), with a 1.98 gal / 7.5 L fuel tank',
      'Multiple Protective Features: side exhaust, dual-layer insulated exhaust pipe, leak-proof fuel cap, CO alarm',
      'Bluetooth App Control: up to 98 ft / 30 m, timing, preheating, 32-104°F / 0-40°C; remote control or LCD panel',
      'Wide Applications: RVs, tents, camping, ice fishing; works below 18045 ft / 5500 m; installs in about 1 minute',
    ],
    specs: [
      { name: 'Item Model Number', value: 'CY5006' },
      { name: 'Operating Voltage', value: 'DC 12-24V' },
      { name: 'Temperature Adjustment Range', value: '32-104℉ / 0-40℃' },
      { name: 'Fuel Consumption', value: '0.05 - 0.1 gal / h (0.18 - 0.34 L/h)' },
      { name: 'Power', value: '4.46 kW' },
      { name: 'Net Weight', value: '28.2 lbs / 12.8 kg' },
      { name: 'Product Dimensions', value: '16.54 x 11.02 x 12.99 in / 420 x 280 x 330 mm' },
    ],
    descriptionHtml: `
      <h2>Upgraded Aluminum Heating Element for Faster, Higher Heat Output</h2>
      <p>The upgraded aluminum heating body produces more heat and warms the air faster. Warm air in about 5 minutes.</p>
      <h2>Side Exhaust Layout and CO Alarm for Safer Everyday Operation</h2>
      <p>The side exhaust layout keeps combustion gases out of your living space; a built-in CO alarm checks for dangerous levels of carbon monoxide.</p>
      <img src="" alt="Diesel heater safety design" onerror="alert(1)">
      <script>alert('xss')</script>`,
    manuals: [{ name: 'User manual-en (PDF)', url: '/pages/contact-us/26NKCYJRQFCKJ54FL001V1' }],
    qa: {
      count: 4,
      top: [
        { q: 'Can this adequately heat a 24ft x 12ft box truck?', a: 'It covers an area of about 10 square meters.' },
        {
          q: 'Can this heater run indoors and vented to outdoors?',
          a: 'Yes, provided the exhaust pipe is properly routed outdoors. Never discharge exhaust gases inside the room.',
        },
      ],
    },
  }
}
