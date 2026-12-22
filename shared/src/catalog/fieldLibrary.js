/**
 * Building blocks for the built-in listing forms. Each function returns a fresh field definition, so a
 * form can change its copy without affecting others.
 */

export const L = (en, bn) => ({ en, bn });
export const opt = (value, en, bn) => ({ value, label: L(en, bn) });

const FACILITY = {
  gas_line: opt('gas_line', 'Gas line', 'গ্যাস লাইন'),
  generator: opt('generator', 'Generator', 'জেনারেটর'),
  ips: opt('ips', 'IPS', 'আইপিএস'),
  lift: opt('lift', 'Lift', 'লিফট'),
  parking: opt('parking', 'Parking', 'পার্কিং'),
  cctv: opt('cctv', 'CCTV', 'সিসিটিভি'),
  security_guard: opt('security_guard', 'Security guard', 'নিরাপত্তারক্ষী'),
  water_reserve: opt('water_reserve', 'Water reserve tank', 'পানির রিজার্ভ ট্যাংক'),
  rooftop: opt('rooftop', 'Rooftop access', 'ছাদে যাওয়ার সুবিধা'),
  wifi: opt('wifi', 'Wi-Fi', 'ওয়াই-ফাই'),
  ac: opt('ac', 'Air conditioning', 'এসি'),
  laundry: opt('laundry', 'Laundry', 'লন্ড্রি'),
  study_room: opt('study_room', 'Study room', 'পড়ার রুম'),
  dining: opt('dining', 'Dining space', 'খাবারের জায়গা'),
  garden: opt('garden', 'Garden', 'বাগান'),
  servant_room: opt('servant_room', 'Servant room', 'কাজের লোকের রুম'),
  washroom: opt('washroom', 'Washroom', 'ওয়াশরুম'),
  water_supply: opt('water_supply', 'Water supply', 'পানি সরবরাহ'),
  shutter: opt('shutter', 'Shutter', 'শাটার'),
  conference_room: opt('conference_room', 'Conference room', 'কনফারেন্স রুম'),
  internet: opt('internet', 'Internet line', 'ইন্টারনেট লাইন'),
  reception: opt('reception', 'Reception area', 'রিসেপশন'),
  fire_safety: opt('fire_safety', 'Fire safety', 'অগ্নি নিরাপত্তা'),
  office_room: opt('office_room', 'Office room', 'অফিস রুম'),
  stage: opt('stage', 'Stage', 'মঞ্চ'),
  sound_system: opt('sound_system', 'Sound system', 'সাউন্ড সিস্টেম'),
  bride_room: opt('bride_room', 'Bride room', 'কনের রুম'),
  prayer_room: opt('prayer_room', 'Prayer room', 'নামাজের জায়গা'),
  kitchen: opt('kitchen', 'Kitchen', 'রান্নাঘর'),
  projector: opt('projector', 'Projector', 'প্রজেক্টর'),
};

export const facilities = (...keys) => ({
  key: 'facilities',
  label: L('Facilities', 'সুবিধাসমূহ'),
  type: 'multiselect',
  section: 'facilities',
  options: keys.map((k) => {
    if (!FACILITY[k]) throw new Error(`Unknown facility: ${k}`);
    return { ...FACILITY[k] };
  }),
});

export const int = (key, en, bn, min, max, extra = {}) => ({
  key,
  label: L(en, bn),
  type: 'number',
  integer: true,
  min,
  max,
  ...extra,
});

export const yesNo = (key, en, bn, section = 'details') => ({
  key,
  label: L(en, bn),
  type: 'boolean',
  section,
});

export const choice = (key, en, bn, options, extra = {}) => ({
  key,
  label: L(en, bn),
  type: 'select',
  options,
  ...extra,
});

export const multi = (key, en, bn, options, extra = {}) => ({
  key,
  label: L(en, bn),
  type: 'multiselect',
  options,
  ...extra,
});

// A required field the platform relies on (search filters, cards) is locked: admins cannot remove it.
const essential = { required: true, locked: true };

export const bedrooms = () => int('bedrooms', 'Bedrooms', 'শোবার ঘর', 1, 20, essential);
export const bathrooms = () => int('bathrooms', 'Bathrooms', 'বাথরুম', 1, 20, essential);
export const balconies = () => int('balconies', 'Balconies', 'বারান্দা', 0, 10);
export const sizeSqft = (required = true) => ({
  key: 'size_sqft',
  label: L('Size', 'আয়তন'),
  type: 'number',
  unit: 'sq ft',
  min: 20,
  max: 1000000,
  ...(required ? essential : {}),
});
export const floorNumber = () =>
  int('floor_number', 'Floor', 'তলা', 0, 150, { help: '0 means ground floor' });
export const totalFloors = () =>
  int('total_floors', 'Total floors in building', 'ভবনের মোট তলা', 1, 150);
export const floorCount = (min = 1, max = 20) =>
  int('floor_count', 'Floors in the house', 'বাড়ির তলা', min, max);

export const furnishing = (required = true) =>
  choice(
    'furnishing',
    'Furnishing',
    'আসবাবপত্র',
    [
      opt('unfurnished', 'Unfurnished', 'আসবাবহীন'),
      opt('semi_furnished', 'Semi-furnished', 'আংশিক আসবাবসহ'),
      opt('furnished', 'Furnished', 'সম্পূর্ণ আসবাবসহ'),
    ],
    { required },
  );

const TENANTS = {
  family: opt('family', 'Family', 'পরিবার'),
  small_family: opt('small_family', 'Small family', 'ছোট পরিবার'),
  bachelor_male: opt('bachelor_male', 'Bachelor (male)', 'ব্যাচেলর (ছেলে)'),
  bachelor_female: opt('bachelor_female', 'Bachelor (female)', 'ব্যাচেলর (মেয়ে)'),
  any: opt('any', 'Anyone', 'যে কেউ'),
};
export const tenantType = (...values) =>
  choice(
    'tenant_type',
    'Preferred tenant',
    'পছন্দের ভাড়াটিয়া',
    values.map((v) => ({ ...TENANTS[v] })),
    { required: true, section: 'rules' },
  );

export const gender = () =>
  choice(
    'gender',
    'For',
    'কাদের জন্য',
    [opt('male', 'Male', 'ছেলে'), opt('female', 'Female', 'মেয়ে')],
    essential,
  );

export const bathroomType = () =>
  choice('bathroom_type', 'Bathroom', 'বাথরুম', [
    opt('attached', 'Attached', 'সংযুক্ত'),
    opt('shared', 'Shared', 'শেয়ার্ড'),
  ]);

export const mealSystem = (required = false) =>
  choice(
    'meal_system',
    'Meals',
    'খাবার',
    [
      opt('included', 'Included in rent', 'ভাড়ার সাথে'),
      opt('optional', 'Available, paid separately', 'আলাদা খরচে পাওয়া যায়'),
      opt('none', 'Not provided', 'নেই'),
    ],
    { required },
  );

export const occupation = () =>
  choice(
    'occupation',
    'Suitable for',
    'উপযুক্ত',
    [
      opt('students', 'Students', 'ছাত্র/ছাত্রী'),
      opt('job_holders', 'Job holders', 'চাকরিজীবী'),
      opt('any', 'Anyone', 'যে কেউ'),
    ],
    { section: 'rules' },
  );

export const houseRules = () => ({
  key: 'house_rules',
  label: L('House rules', 'বাসার নিয়ম'),
  type: 'textarea',
  section: 'rules',
  maxLength: 1000,
});

export const advanceMonths = () =>
  int('advance_months', 'Advance', 'অগ্রিম', 0, 36, { unit: 'months', section: 'rules' });

export const serviceCharge = () => ({
  key: 'service_charge',
  label: L('Service charge', 'সার্ভিস চার্জ'),
  type: 'number',
  unit: 'BDT/month',
  min: 0,
  max: 1000000,
  section: 'rules',
});

export const frontage = () => ({
  key: 'frontage_ft',
  label: L('Front width', 'সামনের প্রস্থ'),
  type: 'number',
  unit: 'ft',
  min: 1,
  max: 1000,
});

export const roadFacing = () => yesNo('road_facing', 'Faces the main road', 'মূল রাস্তার পাশে');

export const ceilingHeight = () => ({
  key: 'ceiling_height_ft',
  label: L('Ceiling height', 'ছাদের উচ্চতা'),
  type: 'number',
  unit: 'ft',
  min: 6,
  max: 100,
});

export const parkingCapacity = () =>
  int('parking_capacity', 'Parking capacity', 'পার্কিং ধারণক্ষমতা', 0, 5000, { unit: 'vehicles' });

export const airConditioning = () =>
  choice('air_conditioning', 'Air conditioning', 'এসি', [
    opt('full', 'Fully air-conditioned', 'সম্পূর্ণ এসি'),
    opt('partial', 'Partly air-conditioned', 'আংশিক এসি'),
    opt('none', 'No AC', 'এসি নেই'),
  ]);

export const bookableShifts = () =>
  multi(
    'available_shifts',
    'Bookable shifts',
    'যে শিফটে ভাড়া দেওয়া হয়',
    [
      opt('morning', 'Morning', 'সকাল'),
      opt('afternoon', 'Afternoon', 'দুপুর'),
      opt('evening', 'Evening', 'সন্ধ্যা'),
      opt('full_day', 'Full day', 'সারা দিন'),
    ],
    { required: true },
  );

export const facingDirection = () =>
  choice('facing_direction', 'Facing direction', 'কোন দিকে মুখ করা', [
    opt('north', 'North', 'উত্তর'),
    opt('south', 'South', 'দক্ষিণ'),
    opt('east', 'East', 'পূর্ব'),
    opt('west', 'West', 'পশ্চিম'),
  ]);

export const trafficLevel = () =>
  choice('traffic_level', 'Traffic', 'যানবাহন ও মানুষের চলাচল', [
    opt('low', 'Low', 'কম'),
    opt('medium', 'Medium', 'মাঝারি'),
    opt('high', 'High', 'বেশি'),
  ]);

export const siteType = () =>
  choice(
    'site_type',
    'Site',
    'জায়গার ধরন',
    [
      opt('main_road', 'Main road', 'প্রধান সড়ক'),
      opt('intersection', 'Intersection', 'মোড়'),
      opt('highway', 'Highway', 'মহাসড়ক'),
      opt('market', 'Market area', 'বাজার এলাকা'),
      opt('building_top', 'Building top', 'ভবনের ছাদ'),
    ],
    { required: true },
  );

const boardSide = (key, en, bn) => ({
  key,
  label: L(en, bn),
  type: 'number',
  unit: 'ft',
  min: 1,
  max: 500,
  ...essential,
});
export const boardWidth = () => boardSide('width_ft', 'Width', 'প্রস্থ');
export const boardHeight = () => boardSide('height_ft', 'Height', 'উচ্চতা');

export { essential };
