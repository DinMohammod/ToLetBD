/**
 * Seeds demo owners and realistic sample listings (development only).
 * Usage: npm run seed:listings
 * Needs SEED_DEMO_OWNER_PASSWORD and SEED_DEMO_USER_PASSWORD in server/.env (never hard-code them).
 * Refuses a remote database (e.g. Atlas) unless SEED_ALLOW_REMOTE=true is set.
 * Safe to run multiple times: existing accounts and listings (matched by owner + title) are skipped.
 */
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import {
  AVAILABILITY,
  DEFAULT_CATALOG,
  LISTING_STATUS,
  ROLES,
  USER_STATUS,
  buildDetailsSchema,
  compactDetails,
  listingCompleteSchema,
  listingDraftSchema,
  listingPrivateSchema,
  normalizeBdPhone,
  passwordSchema,
} from '@pp/shared';
import { getEnv } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { encryptField } from '../lib/fieldCrypto.js';
import { getStockPhotos } from './stock-photos.js';
import { Subcategory } from '../modules/catalog/catalog.model.js';
import { ensureCatalogSeeded, getCurrentForm } from '../modules/catalog/catalog.service.js';
import { ensurePricingSeeded } from '../modules/pricing/pricing.service.js';
import { Location } from '../modules/locations/location.model.js';
import {
  ensureLocationsSeeded,
  resolveListingLocation,
} from '../modules/locations/location.service.js';
import { Listing, ListingPrivate } from '../modules/listings/listing.model.js';
import { User } from '../modules/users/user.model.js';

/**
 * Demo passwords come from the environment (server/.env, git-ignored), never from source code.
 * Each account says which of the two it uses.
 */
const PASSWORD_ENV = {
  owner: 'SEED_DEMO_OWNER_PASSWORD',
  user: 'SEED_DEMO_USER_PASSWORD',
};

/** Reads and checks both demo passwords; stops with a clear message if one is missing or weak. */
function demoPasswords() {
  const out = {};
  const problems = [];
  for (const [kind, name] of Object.entries(PASSWORD_ENV)) {
    const value = process.env[name];
    if (!value) {
      problems.push(`${name} is not set`);
      continue;
    }
    const check = passwordSchema.safeParse(value);
    if (!check.success) problems.push(`${name}: ${check.error.issues[0].message}`);
    else out[kind] = value;
  }
  if (problems.length) {
    throw new Error(
      `Demo account passwords are missing or invalid:\n  - ${problems.join('\n  - ')}\n` +
        'Add SEED_DEMO_OWNER_PASSWORD and SEED_DEMO_USER_PASSWORD to server/.env (see .env.example).',
    );
  }
  return out;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * True only for a database on this machine. mongodb+srv:// (Atlas and other hosted clusters) and
 * any other host count as remote. Parsing errors also count as remote, to fail safe.
 */
function isLocalDatabase(uri) {
  if (!uri || uri.startsWith('mongodb+srv://')) return false;
  const match = /^mongodb:\/\/(?:[^@/]*@)?([^/?]+)/.exec(uri);
  if (!match) return false;
  return match[1].split(',').every((hostPort) => {
    const host = hostPort.startsWith('[')
      ? hostPort.slice(0, hostPort.indexOf(']') + 1)
      : hostPort.split(':')[0];
    return LOCAL_HOSTS.has(host.toLowerCase());
  });
}

/** Host part of the address, without the username and password, for messages. */
function databaseHost(uri) {
  const match = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/.exec(uri ?? '');
  return match ? match[1] : 'unknown host';
}

/** The seed writes demo accounts and listings: a remote database must be chosen on purpose. */
function assertDatabaseAllowed(uri) {
  if (isLocalDatabase(uri)) return;
  if (process.env.SEED_ALLOW_REMOTE === 'true') {
    console.warn(
      `Seeding a REMOTE database (${databaseHost(uri)}) because SEED_ALLOW_REMOTE=true.`,
    );
    return;
  }
  throw new Error(
    `Refusing to seed a remote database (${databaseHost(uri)}). ` +
      'This script creates demo accounts and listings. If you really mean to, set SEED_ALLOW_REMOTE=true.',
  );
}

const DEMO_USERS = [
  {
    key: 'kamrul',
    name: 'Kamrul Hasan',
    phone: '01711000001',
    email: 'kamrul@tolet.demo',
    roles: [ROLES.USER, ROLES.OWNER],
    status: USER_STATUS.ACTIVE,
    passwordKind: 'owner',
  },
  {
    key: 'farzana',
    name: 'Farzana Akter',
    phone: '01811000002',
    email: 'farzana@tolet.demo',
    roles: [ROLES.USER, ROLES.OWNER],
    status: USER_STATUS.ACTIVE,
    passwordKind: 'owner',
  },
  {
    key: 'tanvir',
    name: 'Tanvir Ahmed',
    phone: '01911000003',
    email: 'tanvir@tolet.demo',
    roles: [ROLES.USER, ROLES.AGENT],
    status: USER_STATUS.ACTIVE,
    passwordKind: 'owner',
  },
  {
    key: 'nusrat',
    name: 'Nusrat Jahan',
    phone: '01611000004',
    email: 'nusrat@tolet.demo',
    roles: [ROLES.USER],
    status: USER_STATUS.ACTIVE,
    passwordKind: 'user',
  },
  {
    key: 'mahmudul',
    name: 'Mahmudul Islam',
    phone: '01511000005',
    email: 'mahmudul@tolet.demo',
    roles: [ROLES.USER],
    status: USER_STATUS.SUSPENDED,
    passwordKind: 'user',
  },
  {
    key: 'sadia',
    name: 'Sadia Rahman',
    phone: undefined,
    email: 'sadia@tolet.demo',
    roles: [ROLES.USER],
    status: USER_STATUS.ACTIVE,
    passwordKind: 'user',
  },
];

const SAMPLE_LISTINGS = [
  // ---- Published (11) ----
  {
    ownerKey: 'kamrul',
    subcategoryKey: 'apartment',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Three bedroom family flat in Kandirpar',
    description:
      'Spacious south-facing apartment on the fourth floor with lift, generator backup, and continuous water supply. Two attached bathrooms, wide drawing-dining space, and dedicated motorcycle parking. Walking distance to schools and local market.',
    rent: { amount: 18000, unit: 'month' },
    availableFrom: '2027-01-01',
    locationKey: 'chattogram.cumilla.adarsha_sadar.kandirpar',
    details: {
      bedrooms: 3,
      bathrooms: 3,
      balconies: 2,
      floor_number: 4,
      total_floors: 7,
      size_sqft: 1350,
      furnishing: 'semi_furnished',
      facilities: [
        'gas_line',
        'generator',
        'lift',
        'parking',
        'cctv',
        'security_guard',
        'water_reserve',
      ],
      tenant_type: 'family',
      service_charge: 2000,
      house_rules: 'Family only. Gate closes at 11:30 PM.',
    },
    private: {
      phones: [
        { number: '01711000001', whatsapp: true },
        { number: '01911000101', whatsapp: false },
      ],
      address: 'House 14, Road 2, Kandirpar, Cumilla Adarsha Sadar',
      geo: { lat: 23.4618, lng: 91.1806 },
    },
    photos: ['Living Area', 'Front Elevation'],
  },
  {
    ownerKey: 'farzana',
    subcategoryKey: 'family_house',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Quiet two bedroom family house in Racecourse',
    description:
      'Independent ground-floor unit inside a gated compound in Racecourse residential area. Calm neighborhood suitable for small families looking for privacy, natural light, and easy access to rickshaws and main roads.',
    rent: { amount: 14500, unit: 'month' },
    availableFrom: '2027-01-15',
    locationKey: 'chattogram.cumilla.adarsha_sadar.racecourse',
    details: {
      bedrooms: 2,
      bathrooms: 2,
      balconies: 1,
      floor_count: 1,
      size_sqft: 1050,
      furnishing: 'unfurnished',
      facilities: ['gas_line', 'ips', 'parking', 'water_reserve', 'garden'],
      tenant_type: 'small_family',
      pets_allowed: false,
      house_rules: 'Keep courtyard clean. No loud gatherings after 10 PM.',
    },
    private: {
      phones: [
        { number: '01811000002', whatsapp: true },
        { number: '01611000102', whatsapp: false },
      ],
      address: 'House 7, Lane 4, Racecourse, Cumilla',
      geo: { lat: 23.4648, lng: 91.1742 },
    },
    photos: ['Exterior View', 'Drawing Room'],
  },
  {
    ownerKey: 'kamrul',
    subcategoryKey: 'bachelor',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Single room for male bachelor near Kotbari',
    description:
      'Clean and airy single room with attached bathroom close to Comilla University road in Kotbari. Ideal for senior students or young job holders who prefer a quiet study environment with high-speed broadband and backup power.',
    rent: { amount: 5500, unit: 'month' },
    availableFrom: '2027-01-01',
    locationKey: 'chattogram.cumilla.sadar_dakshin.kotbari',
    details: {
      gender: 'male',
      room_type: 'single',
      rooms: 1,
      bathroom_type: 'attached',
      floor_number: 2,
      furnishing: 'semi_furnished',
      meal_system: 'optional',
      facilities: ['wifi', 'ips', 'water_reserve', 'rooftop'],
      occupation: 'students',
      house_rules: 'No smoking indoors. Visitors leave before 9 PM.',
    },
    private: {
      phones: [
        { number: '01711000001', whatsapp: true },
        { number: '01511000103', whatsapp: false },
      ],
      address: 'Holding 22, Salmanpur Road, Kotbari, Cumilla Sadar Dakshin',
      geo: { lat: 23.4198, lng: 91.1376 },
    },
    photos: ['Bedroom View', 'Study Corner'],
  },
  {
    ownerKey: 'farzana',
    subcategoryKey: 'mess_hostel',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.UNDER_DISCUSSION,
    title: 'Student mess seats available in Jhawtola',
    description:
      'Well-managed male student mess near Jhawtola main road with three daily meals, dedicated study room, dining space, and CCTV security. Walking distance to coaching centers and bus stops.',
    rent: { amount: 3200, unit: 'month' },
    availableFrom: '2027-01-05',
    locationKey: 'chattogram.cumilla.adarsha_sadar.jhawtola',
    details: {
      gender: 'male',
      total_seats: 24,
      available_seats: 4,
      seats_per_room: 3,
      bathroom_type: 'shared',
      meal_system: 'included',
      facilities: ['wifi', 'generator', 'study_room', 'dining', 'water_reserve', 'cctv'],
      occupation: 'students',
      gate_closing_time: '10:30 PM',
      house_rules: 'Quiet hours from 9 PM to 6 AM for exam preparation.',
    },
    private: {
      phones: [
        { number: '01811000002', whatsapp: true },
        { number: '01711000104', whatsapp: false },
      ],
      address: 'House 31, Jhawtola Link Road, Cumilla',
      geo: { lat: 23.4573, lng: 91.1795 },
    },
    photos: ['Shared Room', 'Dining Hall'],
  },
  {
    ownerKey: 'kamrul',
    subcategoryKey: 'duplex',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Four bedroom duplex home in Bagichagaon',
    description:
      'Modern two-level duplex residence featuring four spacious bedrooms, internal wooden staircase, servant room, private garden area, and covered car parking. Suitable for large families or executive accommodation.',
    rent: { amount: 38000, unit: 'month' },
    availableFrom: '2027-02-01',
    locationKey: 'chattogram.cumilla.adarsha_sadar.bagichagaon',
    details: {
      bedrooms: 4,
      bathrooms: 4,
      balconies: 3,
      floor_count: 2,
      size_sqft: 2400,
      furnishing: 'semi_furnished',
      facilities: [
        'gas_line',
        'generator',
        'parking',
        'cctv',
        'security_guard',
        'garden',
        'servant_room',
        'rooftop',
      ],
      tenant_type: 'family',
      service_charge: 3500,
    },
    private: {
      phones: [
        { number: '01711000001', whatsapp: true },
        { number: '01811000105', whatsapp: true },
      ],
      address: 'House 5, Block B, Bagichagaon, Cumilla',
      geo: { lat: 23.4551, lng: 91.1684 },
    },
    photos: ['Duplex Facade', 'Staircase Lounge'],
  },
  {
    ownerKey: 'farzana',
    subcategoryKey: 'shared',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.RENTED,
    title: 'Private room in shared flat in Dhanmondi',
    description:
      'Bright private bedroom available in a tidy three-bedroom shared apartment in Dhanmondi. Shared kitchen access, high-speed internet, lift, and friendly flatmates working in nearby offices.',
    rent: { amount: 11000, unit: 'month' },
    availableFrom: '2027-01-01',
    locationKey: 'dhaka.dhaka.dhanmondi',
    details: {
      gender: 'female',
      room_type: 'private_room',
      people_sharing: 2,
      bathroom_type: 'attached',
      kitchen_access: true,
      furnishing: 'semi_furnished',
      facilities: ['gas_line', 'wifi', 'generator', 'lift', 'water_reserve'],
      occupation: 'job_holders',
      house_rules: 'Working women only. Shared utility bills split equally.',
    },
    private: {
      phones: [
        { number: '01811000002', whatsapp: true },
        { number: '01711000106', whatsapp: false },
      ],
      address: 'House 42, Road 9A, Dhanmondi, Dhaka',
      geo: { lat: 23.7461, lng: 90.3742 },
    },
    photos: ['Private Room', 'Shared Kitchen'],
  },
  {
    ownerKey: 'kamrul',
    subcategoryKey: 'shop',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Roadside retail shop in Chawkbazar market',
    description:
      'Ground-floor roadside shop with wide rolling shutter and strong foot traffic throughout the day in Chawkbazar. Ideal for pharmacy, mobile accessories, clothing boutique, or daily grocery retail.',
    rent: { amount: 22000, unit: 'month' },
    availableFrom: '2027-01-01',
    locationKey: 'chattogram.cumilla.adarsha_sadar.chawkbazar',
    details: {
      size_sqft: 320,
      floor_number: 0,
      frontage_ft: 14,
      road_facing: true,
      market_type: 'roadside',
      suitable_for: ['pharmacy', 'clothing', 'electronics', 'grocery'],
      facilities: ['generator', 'shutter', 'cctv', 'security_guard'],
      advance_months: 6,
    },
    private: {
      phones: [
        { number: '01711000001', whatsapp: true },
        { number: '01911000107', whatsapp: false },
      ],
      address: 'Shop 8, Main Bazar Road, Chawkbazar, Cumilla',
      geo: { lat: 23.4655, lng: 91.1904 },
    },
    photos: ['Shop Front', 'Interior Space'],
  },
  {
    ownerKey: 'farzana',
    subcategoryKey: 'office',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Semi-furnished office space on Nazrul Avenue',
    description:
      'Corporate floor ready for immediate move-in on Nazrul Avenue. Includes manager cabins, open workstation hall, reception desk area, two washrooms, air conditioning points, lift, and standby generator.',
    rent: { amount: 45000, unit: 'month' },
    availableFrom: '2027-01-10',
    locationKey: 'chattogram.cumilla.adarsha_sadar.nazrul_avenue',
    details: {
      size_sqft: 1650,
      floor_number: 3,
      total_floors: 6,
      furnishing: 'semi_furnished',
      rooms: 3,
      washrooms: 2,
      workstations: 18,
      facilities: [
        'lift',
        'generator',
        'ac',
        'internet',
        'parking',
        'cctv',
        'reception',
        'fire_safety',
      ],
      service_charge: 4000,
      advance_months: 6,
    },
    private: {
      phones: [
        { number: '01811000002', whatsapp: true },
        { number: '01911000108', whatsapp: false },
      ],
      address: 'Level 3, Commercial Plaza, Nazrul Avenue, Cumilla',
      geo: { lat: 23.4602, lng: 91.1783 },
    },
    photos: ['Workstation Floor', 'Conference Room'],
  },
  {
    ownerKey: 'kamrul',
    subcategoryKey: 'restaurant_space',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.UNDER_DISCUSSION,
    title: 'Main road restaurant space at Tomsom Bridge',
    description:
      'Open-plan commercial floor overlooking the main intersection at Tomsom Bridge. Fitted with basic kitchen layout, exhaust ducting provision, cylinder gas bay, customer washrooms, and roadside signage visibility.',
    rent: { amount: 55000, unit: 'month' },
    availableFrom: '2027-02-01',
    locationKey: 'chattogram.cumilla.adarsha_sadar.tomsom_bridge',
    details: {
      size_sqft: 1900,
      floor_number: 1,
      seating_capacity: 70,
      kitchen_setup: 'basic',
      gas_connection: 'cylinder',
      exhaust_ventilation: true,
      road_facing: true,
      facilities: ['washroom', 'parking', 'generator', 'fire_safety'],
      advance_months: 6,
    },
    private: {
      phones: [
        { number: '01711000001', whatsapp: true },
        { number: '01611000109', whatsapp: false },
      ],
      address: 'First Floor, Corner Tower, Tomsom Bridge, Cumilla',
      geo: { lat: 23.4496, lng: 91.1818 },
    },
    photos: ['Dining Floor', 'Kitchen Bay'],
  },
  {
    ownerKey: 'farzana',
    subcategoryKey: 'community_center',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Air-conditioned community center at Paduar Bazar',
    description:
      'Fully air-conditioned convention hall near Paduar Bazar ideal for weddings, holud nights, corporate seminars, and family programs. Features large stage, bride room, prayer room, catering kitchen, and ample parking.',
    rent: { amount: 65000, unit: 'shift' },
    availableFrom: '2027-01-01',
    locationKey: 'chattogram.cumilla.sadar_dakshin.paduar_bazar',
    details: {
      capacity_persons: 400,
      halls: 2,
      air_conditioning: 'full',
      parking_capacity: 35,
      available_shifts: ['afternoon', 'evening', 'full_day'],
      catering: 'outside_allowed',
      decoration_included: false,
      facilities: [
        'stage',
        'sound_system',
        'bride_room',
        'prayer_room',
        'lift',
        'generator',
        'kitchen',
        'washroom',
      ],
      event_types: ['wedding', 'holud', 'birthday', 'corporate', 'religious'],
    },
    private: {
      phones: [
        { number: '01811000002', whatsapp: true },
        { number: '01711000110', whatsapp: false },
      ],
      address: 'Plot 19, Highway Link, Paduar Bazar, Cumilla Sadar Dakshin',
      geo: { lat: 23.4314, lng: 91.1812 },
    },
    photos: ['Main Hall', 'Stage Setup'],
  },
  {
    ownerKey: 'kamrul',
    subcategoryKey: 'digital_billboard',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'LED digital billboard at Bishwa Road crossing',
    description:
      'High-brightness outdoor LED display facing busy Dhaka-Chattogram highway traffic at Bishwa Road crossing. Supports still image and video ads with reliable daily uptime and strong daytime visibility.',
    rent: { amount: 28000, unit: 'month' },
    availableFrom: '2027-01-01',
    locationKey: 'chattogram.cumilla.sadar_dakshin.bishwa_road',
    details: {
      width_ft: 24,
      height_ft: 12,
      screen_type: 'led',
      slot_duration_seconds: 15,
      slots_per_hour: 12,
      operating_hours: '6 AM - 12 AM',
      site_type: 'highway',
      facing_direction: 'west',
      traffic_level: 'high',
      content_format: ['image', 'video'],
    },
    private: {
      phones: [
        { number: '01711000001', whatsapp: true },
        { number: '01811000111', whatsapp: false },
      ],
      address: 'Pole 4, North Overpass Side, Bishwa Road, Cumilla',
      geo: { lat: 23.4425, lng: 91.1745 },
    },
    photos: ['Screen Angle', 'Traffic View'],
  },

  // ---- Pending admin review (2) ----
  {
    ownerKey: 'farzana',
    subcategoryKey: 'showroom',
    status: LISTING_STATUS.PENDING,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Corner glass-front showroom in Ranir Bazar',
    description:
      'Modern double-height showroom featuring tempered glass facade, dedicated customer parking in front, air conditioning readiness, and full generator backup. Great fit for electronics, furniture, or fashion brands.',
    rent: { amount: 85000, unit: 'month' },
    availableFrom: '2027-02-01',
    locationKey: 'chattogram.cumilla.adarsha_sadar.ranir_bazar',
    details: {
      size_sqft: 2200,
      floor_number: 0,
      frontage_ft: 32,
      glass_front: true,
      ceiling_height_ft: 14,
      parking_capacity: 8,
      suitable_for: ['electronics', 'furniture', 'clothing'],
      facilities: ['generator', 'lift', 'washroom', 'security_guard', 'cctv', 'ac'],
      advance_months: 6,
    },
    private: {
      phones: [
        { number: '01811000002', whatsapp: true },
        { number: '01511000112', whatsapp: false },
      ],
      address: 'Holding 88, Ranir Bazar Main Road, Cumilla',
      geo: { lat: 23.4589, lng: 91.1862 },
    },
    photos: ['Glass Frontage', 'Showroom Floor'],
  },
  {
    ownerKey: 'kamrul',
    subcategoryKey: 'warehouse',
    status: LISTING_STATUS.PENDING,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Storage warehouse with truck access near Cumilla EPZ',
    description:
      'High-ceiling industrial godown with two loading bays, reinforced floor, wide compound turning radius for covered vans and trucks, office room, and round-the-clock security guard.',
    rent: { amount: 95000, unit: 'month' },
    availableFrom: '2027-01-20',
    locationKey: 'chattogram.cumilla.sadar_dakshin.cumilla_epz',
    details: {
      size_sqft: 5500,
      ceiling_height_ft: 22,
      loading_docks: 2,
      vehicle_access: 'truck',
      power_supply_kva: 50,
      facilities: ['security_guard', 'cctv', 'fire_safety', 'office_room', 'generator', 'washroom'],
      advance_months: 4,
    },
    private: {
      phones: [
        { number: '01711000001', whatsapp: true },
        { number: '01911000113', whatsapp: false },
      ],
      address: 'Plot 12, Industrial Access Road, Cumilla EPZ',
      geo: { lat: 23.4288, lng: 91.1791 },
    },
    photos: ['Loading Bay', 'Storage Floor'],
  },

  // ---- Rejected (1) ----
  {
    ownerKey: 'kamrul',
    subcategoryKey: 'manual_billboard',
    status: LISTING_STATUS.REJECTED,
    availability: AVAILABILITY.AVAILABLE,
    rejectionReason: 'Please upload a clearer daytime photo of the board structure.',
    title: 'Highway hoarding space near Alekharchar',
    description:
      'Large double-sided steel billboard structure positioned along the busy Alekharchar highway stretch. Illuminated at night for clear long-distance visibility to intercity commuters.',
    rent: { amount: 35000, unit: 'month' },
    availableFrom: '2027-01-15',
    locationKey: 'chattogram.cumilla.adarsha_sadar.alekharchar',
    details: {
      width_ft: 30,
      height_ft: 15,
      panel_type: 'double_sided',
      illuminated: true,
      site_type: 'highway',
      facing_direction: 'north',
      traffic_level: 'high',
      printing_included: false,
      mounting_included: true,
    },
    private: {
      phones: [
        { number: '01711000001', whatsapp: true },
        { number: '01611000114', whatsapp: false },
      ],
      address: 'East Service Lane, Alekharchar More, Cumilla',
      geo: { lat: 23.4731, lng: 91.1489 },
    },
    photos: ['Night View', 'Road Angle'],
  },

  // ---- Additional published listings to cover all 16 subcategories, Dhaka & Chattogram (4) ----
  {
    ownerKey: 'tanvir',
    subcategoryKey: 'cold_storage',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Multi-chamber vegetable cold storage in Nimshar',
    description:
      'Well-maintained four-chamber cold storage facility near Nimshar wholesale bazar. Designed for potato, vegetable, and fruit traders with reliable backup generator and wide truck unloading bay.',
    rent: { amount: 140000, unit: 'month' },
    availableFrom: '2027-01-01',
    locationKey: 'chattogram.cumilla.burichang.nimshar',
    details: {
      capacity_tons: 250,
      temperature_min_c: 2,
      temperature_max_c: 8,
      chambers: 4,
      suitable_for: ['potato', 'vegetables', 'fruits'],
      power_backup: true,
      advance_months: 3,
    },
    private: {
      phones: [
        { number: '01911000003', whatsapp: true },
        { number: '01711000115', whatsapp: false },
      ],
      address: 'Plot 6, Nimshar Wholesale Road, Burichang, Cumilla',
      geo: { lat: 23.5162, lng: 91.1194 },
    },
    photos: ['Storage Chambers', 'Loading Area'],
  },
  {
    ownerKey: 'tanvir',
    subcategoryKey: 'apartment',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Three bedroom family flat in Uttara Sector 7',
    description:
      'Well-ventilated fifth-floor family apartment in a quiet residential lane of Uttara Sector 7. Features three bedrooms, three bathrooms, two balconies, lift, full generator support, and dedicated parking.',
    rent: { amount: 34000, unit: 'month' },
    availableFrom: '2027-01-10',
    locationKey: 'dhaka.dhaka.uttara',
    details: {
      bedrooms: 3,
      bathrooms: 3,
      balconies: 2,
      floor_number: 5,
      total_floors: 9,
      size_sqft: 1450,
      furnishing: 'semi_furnished',
      facilities: [
        'gas_line',
        'generator',
        'lift',
        'parking',
        'cctv',
        'security_guard',
        'water_reserve',
      ],
      tenant_type: 'family',
      service_charge: 4500,
    },
    private: {
      phones: [
        { number: '01911000003', whatsapp: true },
        { number: '01811000116', whatsapp: false },
      ],
      address: 'House 19, Road 14, Sector 7, Uttara, Dhaka',
      geo: { lat: 23.8696, lng: 90.4001 },
    },
    photos: ['Living Space', 'Balcony View'],
  },
  {
    ownerKey: 'tanvir',
    subcategoryKey: 'office',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Furnished corporate office in Agrabad commercial area',
    description:
      'Ready-to-move executive office suite on the sixth floor of a modern tower in Agrabad commercial area. Equipped with workstations, conference room, reception desk, central AC, fire safety, and parking.',
    rent: { amount: 75000, unit: 'month' },
    availableFrom: '2027-01-15',
    locationKey: 'chattogram.chattogram.agrabad',
    details: {
      size_sqft: 2100,
      floor_number: 6,
      total_floors: 12,
      furnishing: 'furnished',
      rooms: 4,
      washrooms: 2,
      workstations: 24,
      facilities: [
        'lift',
        'generator',
        'ac',
        'conference_room',
        'internet',
        'parking',
        'cctv',
        'reception',
        'fire_safety',
      ],
      service_charge: 6000,
      advance_months: 6,
    },
    private: {
      phones: [
        { number: '01911000003', whatsapp: true },
        { number: '01711000117', whatsapp: true },
      ],
      address: 'Suite 6B, Commerce Tower, Agrabad C/A, Chattogram',
      geo: { lat: 22.3239, lng: 91.8123 },
    },
    photos: ['Office Hall', 'Reception Area'],
  },
  {
    ownerKey: 'farzana',
    subcategoryKey: 'bachelor',
    status: LISTING_STATUS.PUBLISHED,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Female bachelor single room in Mirpur',
    description:
      'Safe and quiet single room for female students or working women in Mirpur. Includes attached bathroom, gas line access, broadband internet, lift, and regular water supply.',
    rent: { amount: 7500, unit: 'month' },
    availableFrom: '2027-01-01',
    locationKey: 'dhaka.dhaka.mirpur',
    details: {
      gender: 'female',
      room_type: 'single',
      rooms: 1,
      bathroom_type: 'attached',
      floor_number: 3,
      furnishing: 'semi_furnished',
      meal_system: 'optional',
      facilities: ['gas_line', 'wifi', 'lift', 'water_reserve'],
      occupation: 'any',
    },
    private: {
      phones: [
        { number: '01811000002', whatsapp: true },
        { number: '01611000118', whatsapp: false },
      ],
      address: 'House 11, Road 5, Block C, Mirpur, Dhaka',
      geo: { lat: 23.8069, lng: 90.3687 },
    },
    photos: ['Room Interior', 'Building Front'],
  },

  // ---- Archived (1 — previously published, currently hidden) ----
  {
    ownerKey: 'kamrul',
    subcategoryKey: 'apartment',
    status: LISTING_STATUS.ARCHIVED,
    availability: AVAILABILITY.RENTED,
    title: 'Two bedroom family flat near Police Line',
    description:
      'Second-floor unfurnished family flat in a peaceful lane near Police Line. Includes two bedrooms, two bathrooms, one balcony, gas line, IPS connection, and continuous water reserve.',
    rent: { amount: 14000, unit: 'month' },
    availableFrom: '2027-01-01',
    locationKey: 'chattogram.cumilla.adarsha_sadar.police_line',
    details: {
      bedrooms: 2,
      bathrooms: 2,
      balconies: 1,
      floor_number: 2,
      total_floors: 5,
      size_sqft: 1000,
      furnishing: 'unfurnished',
      facilities: ['gas_line', 'ips', 'water_reserve'],
      tenant_type: 'family',
      service_charge: 1500,
    },
    private: {
      phones: [
        { number: '01711000001', whatsapp: true },
        { number: '01911000119', whatsapp: false },
      ],
      address: 'House 9, Police Line Road, Cumilla Adarsha Sadar',
      geo: { lat: 23.4628, lng: 91.1758 },
    },
    photos: ['Front View', 'Room View'],
  },

  // ---- Draft (1 — intentionally incomplete so owner sees remaining steps) ----
  {
    ownerKey: 'farzana',
    subcategoryKey: 'auditorium',
    status: LISTING_STATUS.DRAFT,
    availability: AVAILABILITY.AVAILABLE,
    title: 'Seminar auditorium near Cantonment',
    description:
      'Mid-sized air-conditioned auditorium suited for conferences, workshops, cultural programs, and institutional events.',
    rent: { amount: 40000, unit: 'shift' },
    availableFrom: '2027-02-15',
    locationKey: 'chattogram.cumilla.adarsha_sadar.cantonment',
    details: {
      seats: 250,
      available_shifts: ['morning', 'afternoon'],
    },
    private: null,
    photos: [],
  },
];

const TARGET_PUBLISHED_PER_SUBCATEGORY = 10;

const LOCATION_POOL = [
  {
    key: 'chattogram.cumilla.adarsha_sadar.kandirpar',
    label: 'Kandirpar, Cumilla',
    city: 'cumilla',
    lat: 23.4618,
    lng: 91.1806,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.jhawtola',
    label: 'Jhawtola, Cumilla',
    city: 'cumilla',
    lat: 23.4573,
    lng: 91.1795,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.racecourse',
    label: 'Racecourse, Cumilla',
    city: 'cumilla',
    lat: 23.4648,
    lng: 91.1742,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.shasongacha',
    label: 'Shasongacha, Cumilla',
    city: 'cumilla',
    lat: 23.4682,
    lng: 91.1695,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.bagichagaon',
    label: 'Bagichagaon, Cumilla',
    city: 'cumilla',
    lat: 23.4551,
    lng: 91.1684,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.dharmapur',
    label: 'Dharmapur, Cumilla',
    city: 'cumilla',
    lat: 23.4712,
    lng: 91.1782,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.chawkbazar',
    label: 'Chawkbazar, Cumilla',
    city: 'cumilla',
    lat: 23.4655,
    lng: 91.1904,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.ranir_bazar',
    label: 'Ranir Bazar, Cumilla',
    city: 'cumilla',
    lat: 23.4589,
    lng: 91.1862,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.monoharpur',
    label: 'Monoharpur, Cumilla',
    city: 'cumilla',
    lat: 23.4611,
    lng: 91.1852,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.thakurpara',
    label: 'Thakurpara, Cumilla',
    city: 'cumilla',
    lat: 23.4534,
    lng: 91.1835,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.kaliajuri',
    label: 'Kaliajuri, Cumilla',
    city: 'cumilla',
    lat: 23.4561,
    lng: 91.1738,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.tomsom_bridge',
    label: 'Tomsom Bridge, Cumilla',
    city: 'cumilla',
    lat: 23.4496,
    lng: 91.1818,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.police_line',
    label: 'Police Line, Cumilla',
    city: 'cumilla',
    lat: 23.4628,
    lng: 91.1758,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.badurtola',
    label: 'Badurtola, Cumilla',
    city: 'cumilla',
    lat: 23.4624,
    lng: 91.1821,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.mogultuli',
    label: 'Mogultuli, Cumilla',
    city: 'cumilla',
    lat: 23.4641,
    lng: 91.1873,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.nazrul_avenue',
    label: 'Nazrul Avenue, Cumilla',
    city: 'cumilla',
    lat: 23.4602,
    lng: 91.1783,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.chottoara',
    label: 'Chottoara, Cumilla',
    city: 'cumilla',
    lat: 23.4519,
    lng: 91.1765,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.alekharchar',
    label: 'Alekharchar, Cumilla',
    city: 'cumilla',
    lat: 23.4731,
    lng: 91.1489,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.cantonment',
    label: 'Cantonment, Cumilla',
    city: 'cumilla',
    lat: 23.4748,
    lng: 91.1292,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.shaktola',
    label: 'Shaktola, Cumilla',
    city: 'cumilla',
    lat: 23.4461,
    lng: 91.1859,
  },
  {
    key: 'chattogram.cumilla.adarsha_sadar.dharmasagar_par',
    label: 'Dharmasagar Par, Cumilla',
    city: 'cumilla',
    lat: 23.4613,
    lng: 91.1768,
  },
  {
    key: 'chattogram.cumilla.sadar_dakshin.kotbari',
    label: 'Kotbari, Cumilla',
    city: 'cumilla',
    lat: 23.4198,
    lng: 91.1376,
  },
  {
    key: 'chattogram.cumilla.sadar_dakshin.paduar_bazar',
    label: 'Paduar Bazar, Cumilla',
    city: 'cumilla',
    lat: 23.4314,
    lng: 91.1812,
  },
  {
    key: 'chattogram.cumilla.sadar_dakshin.bishwa_road',
    label: 'Bishwa Road, Cumilla',
    city: 'cumilla',
    lat: 23.4425,
    lng: 91.1745,
  },
  {
    key: 'chattogram.cumilla.sadar_dakshin.cumilla_epz',
    label: 'Cumilla EPZ',
    city: 'cumilla',
    lat: 23.4288,
    lng: 91.1791,
  },
  {
    key: 'chattogram.cumilla.burichang.moynamoti',
    label: 'Moynamoti, Cumilla',
    city: 'cumilla',
    lat: 23.4892,
    lng: 91.1268,
  },
  {
    key: 'chattogram.cumilla.burichang.nimshar',
    label: 'Nimshar, Cumilla',
    city: 'cumilla',
    lat: 23.5162,
    lng: 91.1194,
  },
  {
    key: 'chattogram.cumilla.laksam.laksam_bazar',
    label: 'Laksam Bazar, Cumilla',
    city: 'cumilla',
    lat: 23.2371,
    lng: 91.1219,
  },
  {
    key: 'chattogram.cumilla.daudkandi.gouripur',
    label: 'Gouripur, Cumilla',
    city: 'cumilla',
    lat: 23.5305,
    lng: 90.8224,
  },
  {
    key: 'dhaka.dhaka.dhanmondi',
    label: 'Dhanmondi, Dhaka',
    city: 'dhaka',
    lat: 23.7461,
    lng: 90.3742,
  },
  {
    key: 'dhaka.dhaka.gulshan',
    label: 'Gulshan, Dhaka',
    city: 'dhaka',
    lat: 23.7925,
    lng: 90.4078,
  },
  { key: 'dhaka.dhaka.banani', label: 'Banani, Dhaka', city: 'dhaka', lat: 23.7937, lng: 90.4066 },
  { key: 'dhaka.dhaka.uttara', label: 'Uttara, Dhaka', city: 'dhaka', lat: 23.8696, lng: 90.4001 },
  { key: 'dhaka.dhaka.mirpur', label: 'Mirpur, Dhaka', city: 'dhaka', lat: 23.8069, lng: 90.3687 },
  {
    key: 'dhaka.dhaka.mohammadpur',
    label: 'Mohammadpur, Dhaka',
    city: 'dhaka',
    lat: 23.7658,
    lng: 90.3587,
  },
  { key: 'dhaka.dhaka.badda', label: 'Badda, Dhaka', city: 'dhaka', lat: 23.7805, lng: 90.4267 },
  {
    key: 'dhaka.dhaka.motijheel',
    label: 'Motijheel, Dhaka',
    city: 'dhaka',
    lat: 23.733,
    lng: 90.4172,
  },
  {
    key: 'dhaka.dhaka.bashundhara',
    label: 'Bashundhara, Dhaka',
    city: 'dhaka',
    lat: 23.8191,
    lng: 90.4526,
  },
  { key: 'dhaka.dhaka.savar', label: 'Savar, Dhaka', city: 'dhaka', lat: 23.8583, lng: 90.2667 },
  {
    key: 'chattogram.chattogram.agrabad',
    label: 'Agrabad, Chattogram',
    city: 'chattogram',
    lat: 22.3239,
    lng: 91.8123,
  },
  {
    key: 'chattogram.chattogram.nasirabad',
    label: 'Nasirabad, Chattogram',
    city: 'chattogram',
    lat: 22.3612,
    lng: 91.8198,
  },
  {
    key: 'chattogram.chattogram.panchlaish',
    label: 'Panchlaish, Chattogram',
    city: 'chattogram',
    lat: 22.3645,
    lng: 91.8321,
  },
  {
    key: 'chattogram.chattogram.khulshi',
    label: 'Khulshi, Chattogram',
    city: 'chattogram',
    lat: 22.3568,
    lng: 91.8087,
  },
  {
    key: 'chattogram.chattogram.halishahar',
    label: 'Halishahar, Chattogram',
    city: 'chattogram',
    lat: 22.3264,
    lng: 91.7745,
  },
  {
    key: 'chattogram.chattogram.kotwali',
    label: 'Kotwali, Chattogram',
    city: 'chattogram',
    lat: 22.3374,
    lng: 91.8364,
  },
];

const OWNER_ROTATION = [
  { key: 'kamrul', phone: '01711000001' },
  { key: 'farzana', phone: '01811000002' },
  { key: 'tanvir', phone: '01911000003' },
];

const AVAILABLE_DATES = [
  '2027-01-01',
  '2027-01-05',
  '2027-01-10',
  '2027-01-15',
  '2027-02-01',
  '2027-02-15',
  '2027-03-01',
  '2027-03-15',
  '2027-04-01',
];

const AVAILABILITY_CYCLE = [
  AVAILABILITY.AVAILABLE,
  AVAILABILITY.AVAILABLE,
  AVAILABILITY.AVAILABLE,
  AVAILABILITY.AVAILABLE,
  AVAILABILITY.UNDER_DISCUSSION,
  AVAILABILITY.AVAILABLE,
  AVAILABILITY.RENTED,
];

const CITY_SCALE = { cumilla: 1, chattogram: 1.35, dhaka: 1.75 };
const roundRent = (base, city, step = 500) =>
  Math.max(step, Math.round((base * CITY_SCALE[city]) / step) * step);
const roundCoord = (n) => Math.round(n * 1e6) / 1e6;
const secondPhone = (subIdx, i) => `016${String(20000000 + subIdx * 1000 + i).slice(-8)}`;
const pick = (arr, i) => arr[i % arr.length];

const SUBCATEGORY_SPECS = {
  family_house: (loc, i) => {
    const beds = [2, 3, 3, 4, 2, 3, 4, 3, 2, 3][i % 10];
    const furnishing = pick(['unfurnished', 'semi_furnished', 'furnished'], i);
    const tenant = pick(['family', 'small_family', 'any'], i);
    return {
      title: `${beds} bed ${furnishing.replace('_', ' ')} family house in ${loc.label}`,
      description: `Independent ${beds}-bedroom residential house unit in ${loc.label} with bright rooms, private veranda, dedicated kitchen, and reliable utility supply. Ideal for tenants seeking a peaceful neighborhood close to schools, mosques, and daily markets.`,
      rent: { amount: roundRent(10500 + beds * 3200 + i * 400, loc.city), unit: 'month' },
      details: {
        bedrooms: beds,
        bathrooms: Math.max(1, beds - (i % 2)),
        balconies: (i % 3) + 1,
        floor_count: (i % 2) + 1,
        size_sqft: 850 + beds * 260,
        furnishing,
        facilities: [
          'gas_line',
          'ips',
          'water_reserve',
          ...(i % 2 === 0 ? ['parking', 'cctv'] : ['rooftop', 'garden']),
        ],
        tenant_type: tenant,
        pets_allowed: i % 4 === 0,
        house_rules: 'Clean premises required. Quiet hours after 10:30 PM.',
      },
      photos: ['House Exterior', 'Family Lounge'],
    };
  },
  apartment: (loc, i) => {
    const beds = [2, 3, 3, 2, 4, 3, 2, 3, 3, 2][i % 10];
    const floor = (i % 6) + 2;
    const furnishing = pick(['semi_furnished', 'unfurnished', 'furnished'], i);
    return {
      title: `${beds} bedroom modern flat on floor ${floor} in ${loc.label}`,
      description: `Well-ventilated ${beds}-bedroom apartment located on floor ${floor} in ${loc.label}. Includes wide drawing-dining layout, attached bathrooms, lift access, standby generator backup, and secure gated entry.`,
      rent: { amount: roundRent(11000 + beds * 3500 + floor * 300, loc.city), unit: 'month' },
      details: {
        bedrooms: beds,
        bathrooms: Math.min(beds, 2 + (i % 2)),
        balconies: (i % 2) + 1,
        floor_number: floor,
        total_floors: Math.max(floor + 2, 7),
        size_sqft: 920 + beds * 280,
        furnishing,
        facilities: [
          'gas_line',
          'generator',
          'lift',
          'cctv',
          'security_guard',
          'water_reserve',
          ...(i % 2 === 0 ? ['parking'] : ['ips']),
        ],
        tenant_type: pick(['family', 'small_family', 'any'], i),
        service_charge: roundRent(1500 + (i % 4) * 500, loc.city, 100),
      },
      photos: ['Apartment Living', 'Kitchen & Dining'],
    };
  },
  bachelor: (loc, i) => {
    const gender = i % 3 === 0 ? 'female' : 'male';
    const roomType = i % 2 === 0 ? 'single' : 'shared';
    return {
      title: `${gender === 'female' ? 'Female' : 'Male'} ${roomType} bachelor room in ${loc.label}`,
      description: `Comfortable ${roomType} room arranged for ${gender} students and job holders in ${loc.label}. Easy public transport access, clean kitchen facility, reliable broadband internet, and uninterrupted water supply.`,
      rent: {
        amount: roundRent(roomType === 'single' ? 5200 + i * 250 : 3400 + i * 180, loc.city, 100),
        unit: 'month',
      },
      details: {
        gender,
        room_type: roomType,
        rooms: 1,
        bathroom_type: i % 2 === 0 ? 'attached' : 'shared',
        floor_number: (i % 4) + 1,
        furnishing: pick(['unfurnished', 'semi_furnished'], i),
        meal_system: pick(['optional', 'included', 'none'], i),
        facilities: ['wifi', 'water_reserve', 'gas_line', ...(i % 2 === 0 ? ['ips'] : ['rooftop'])],
        occupation: pick(['students', 'job_holders', 'any'], i),
      },
      photos: ['Bachelor Room', 'Corridor View'],
    };
  },
  mess_hostel: (loc, i) => {
    const gender = i % 3 === 0 ? 'female' : 'male';
    const totalSeats = 16 + (i % 5) * 8;
    const availSeats = (i % 5) + 1;
    return {
      title: `${gender === 'female' ? 'Ladies' : 'Boys'} student mess seat in ${loc.label}`,
      description: `Organized ${gender} mess and hostel near coaching centers and bus stands in ${loc.label}. Offers ${totalSeats} total seats with ${availSeats} available right now, dining hall, study environment, and daily meal management.`,
      rent: { amount: roundRent(2800 + (i % 4) * 450, loc.city, 100), unit: 'month' },
      details: {
        gender,
        total_seats: totalSeats,
        available_seats: availSeats,
        seats_per_room: (i % 3) + 2,
        bathroom_type: i % 3 === 0 ? 'attached' : 'shared',
        meal_system: pick(['included', 'optional'], i),
        facilities: [
          'wifi',
          'dining',
          'study_room',
          'water_reserve',
          'cctv',
          ...(i % 2 === 0 ? ['generator'] : ['laundry']),
        ],
        occupation: pick(['students', 'any', 'job_holders'], i),
        gate_closing_time: i % 2 === 0 ? '10:30 PM' : '11:00 PM',
      },
      photos: ['Hostel Room', 'Dining Space'],
    };
  },
  duplex: (loc, i) => {
    const beds = [3, 4, 4, 5, 4, 3, 5, 4, 4, 3][i % 10];
    return {
      title: `${beds} bedroom private duplex villa in ${loc.label}`,
      description: `Elegant two-story duplex residence in ${loc.label} offering open living lounges, private garden courtyard, servant quarters, rooftop terrace, and covered parking space for family living.`,
      rent: { amount: roundRent(28000 + beds * 6000 + i * 1000, loc.city, 1000), unit: 'month' },
      details: {
        bedrooms: beds,
        bathrooms: beds,
        balconies: (i % 3) + 2,
        floor_count: (i % 2) + 2,
        size_sqft: 2000 + beds * 280,
        furnishing: pick(['semi_furnished', 'furnished', 'unfurnished'], i),
        facilities: [
          'gas_line',
          'generator',
          'parking',
          'cctv',
          'security_guard',
          'garden',
          'rooftop',
          ...(i % 2 === 0 ? ['servant_room'] : ['ips']),
        ],
        tenant_type: pick(['family', 'small_family', 'any'], i),
        service_charge: roundRent(3000 + (i % 3) * 1000, loc.city, 500),
      },
      photos: ['Duplex Exterior', 'Internal Staircase'],
    };
  },
  shared: (loc, i) => {
    const gender = i % 2 === 0 ? 'female' : 'male';
    const roomType = i % 2 === 0 ? 'private_room' : 'shared_room';
    return {
      title: `${roomType === 'private_room' ? 'Private room' : 'Bed'} in shared flat in ${loc.label}`,
      description: `Friendly shared apartment space for ${gender} residents in ${loc.label}. Well-maintained flat with kitchen sharing, broadband internet, regular cleaning, and easy access to offices and universities.`,
      rent: {
        amount: roundRent(
          roomType === 'private_room' ? 6800 + i * 350 : 3900 + i * 220,
          loc.city,
          100,
        ),
        unit: 'month',
      },
      details: {
        gender,
        room_type: roomType,
        people_sharing: (i % 3) + 1,
        bathroom_type: i % 2 === 0 ? 'attached' : 'shared',
        kitchen_access: true,
        furnishing: pick(['semi_furnished', 'unfurnished'], i),
        facilities: [
          'wifi',
          'gas_line',
          'water_reserve',
          ...(i % 2 === 0 ? ['lift', 'generator'] : ['ips']),
        ],
        occupation: pick(['job_holders', 'students', 'any'], i),
      },
      photos: ['Shared Living', 'Bedroom Setup'],
    };
  },
  shop: (loc, i) => {
    const size = 180 + (i % 6) * 80;
    const market = pick(['roadside', 'market', 'shopping_mall', 'residential_area'], i);
    return {
      title: `${size} sqft ${market.replace('_', ' ')} retail shop in ${loc.label}`,
      description: `Prime commercial retail shop space in ${loc.label} with strong pedestrian movement and clear signboard visibility. Suitable for pharmacy, grocery, clothing boutique, mobile shop, or service point.`,
      rent: { amount: roundRent(12000 + size * 32 + i * 600, loc.city), unit: 'month' },
      details: {
        size_sqft: size,
        floor_number: i % 3 === 0 ? 1 : 0,
        frontage_ft: 10 + (i % 4) * 3,
        road_facing: i % 3 !== 2,
        market_type: market,
        suitable_for:
          i % 2 === 0 ? ['grocery', 'pharmacy', 'clothing'] : ['electronics', 'food', 'salon'],
        facilities: [
          'shutter',
          'cctv',
          'security_guard',
          ...(i % 2 === 0 ? ['generator', 'parking'] : ['water_supply', 'washroom']),
        ],
        advance_months: 4 + (i % 4) * 2,
      },
      photos: ['Shop Frontage', 'Retail Interior'],
    };
  },
  showroom: (loc, i) => {
    const size = 1200 + (i % 5) * 450;
    return {
      title: `${size} sqft glass-front showroom in ${loc.label}`,
      description: `High-visibility commercial showroom space facing the main road in ${loc.label}. Features wide glass facade, tall ceiling, dedicated front parking, generator backup, and easy customer accessibility.`,
      rent: { amount: roundRent(48000 + size * 18, loc.city, 1000), unit: 'month' },
      details: {
        size_sqft: size,
        floor_number: i % 4 === 0 ? 1 : 0,
        frontage_ft: 24 + (i % 4) * 6,
        glass_front: true,
        ceiling_height_ft: 12 + (i % 4) * 2,
        parking_capacity: 5 + (i % 6) * 2,
        suitable_for:
          i % 2 === 0 ? ['electronics', 'furniture', 'clothing'] : ['vehicles', 'electronics'],
        facilities: [
          'generator',
          'washroom',
          'security_guard',
          'cctv',
          'ac',
          ...(i % 2 === 0 ? ['lift'] : []),
        ],
        advance_months: 6 + (i % 3) * 2,
      },
      photos: ['Glass Facade', 'Display Floor'],
    };
  },
  office: (loc, i) => {
    const size = 900 + (i % 6) * 350;
    const furnishing = pick(['semi_furnished', 'furnished', 'unfurnished'], i);
    return {
      title: `${size} sqft ${furnishing.replace('_', ' ')} office space in ${loc.label}`,
      description: `Professional commercial office floor in ${loc.label} with reception space, executive cabins, open workstation zone, high-speed internet readiness, standby generator, lift, and fire safety compliance.`,
      rent: { amount: roundRent(25000 + size * 16, loc.city, 1000), unit: 'month' },
      details: {
        size_sqft: size,
        floor_number: (i % 6) + 2,
        total_floors: 8 + (i % 5),
        furnishing,
        rooms: (i % 4) + 2,
        washrooms: (i % 2) + 2,
        workstations: 10 + (i % 5) * 6,
        facilities: [
          'lift',
          'generator',
          'internet',
          'parking',
          'cctv',
          'fire_safety',
          ...(i % 2 === 0 ? ['ac', 'conference_room'] : ['reception']),
        ],
        service_charge: roundRent(2500 + (i % 4) * 1000, loc.city, 500),
        advance_months: 4 + (i % 3) * 2,
      },
      photos: ['Office Floor', 'Meeting Room'],
    };
  },
  restaurant_space: (loc, i) => {
    const size = 1000 + (i % 5) * 320;
    const kitchen = pick(['basic', 'full', 'none'], i);
    return {
      title: `${size} sqft restaurant and cafe space in ${loc.label}`,
      description: `Attractive dining and takeaway floor in a busy neighborhood of ${loc.label}. Features street-facing signage, washroom bays, exhaust duct provision, backup power, and convenient customer parking.`,
      rent: { amount: roundRent(32000 + size * 15, loc.city, 1000), unit: 'month' },
      details: {
        size_sqft: size,
        floor_number: i % 3,
        seating_capacity: 35 + (i % 5) * 15,
        kitchen_setup: kitchen,
        gas_connection: pick(['cylinder', 'line', 'none'], i),
        exhaust_ventilation: i % 3 !== 2,
        road_facing: true,
        facilities: [
          'washroom',
          'generator',
          'fire_safety',
          ...(i % 2 === 0 ? ['parking'] : ['rooftop']),
        ],
        advance_months: 6,
      },
      photos: ['Dining Layout', 'Front Entrance'],
    };
  },
  warehouse: (loc, i) => {
    const size = 2500 + (i % 6) * 1000;
    const access = pick(['truck', 'covered_van', 'van', 'container'], i);
    return {
      title: `${size} sqft ${access.replace('_', ' ')} warehouse in ${loc.label}`,
      description: `Heavy-duty storage godown in ${loc.label} with wide entry gates, reinforced concrete floor, loading space, office room, continuous security guard, and easy access for commercial freight vehicles.`,
      rent: { amount: roundRent(38000 + size * 11, loc.city, 1000), unit: 'month' },
      details: {
        size_sqft: size,
        ceiling_height_ft: 16 + (i % 4) * 3,
        loading_docks: (i % 3) + 1,
        vehicle_access: access,
        power_supply_kva: 20 + (i % 4) * 15,
        facilities: [
          'security_guard',
          'cctv',
          'fire_safety',
          'office_room',
          'washroom',
          ...(i % 2 === 0 ? ['generator'] : []),
        ],
        advance_months: 3 + (i % 3),
      },
      photos: ['Godown Space', 'Entry Gate'],
    };
  },
  cold_storage: (loc, i) => {
    const tons = 120 + (i % 6) * 80;
    const chambers = 2 + (i % 4);
    return {
      title: `${tons} ton multi-chamber cold storage in ${loc.label}`,
      description: `Temperature-controlled cold storage facility in ${loc.label} built for wholesale agricultural produce, fish, dairy, and medicine storage. Equipped with automatic generator backup and wide vehicle unloading zone.`,
      rent: { amount: roundRent(75000 + tons * 280, loc.city, 1000), unit: 'month' },
      details: {
        capacity_tons: tons,
        temperature_min_c: i % 3 === 0 ? -18 : 2,
        temperature_max_c: i % 3 === 0 ? -4 : 8,
        chambers,
        suitable_for: i % 3 === 0 ? ['fish', 'meat', 'dairy'] : ['potato', 'vegetables', 'fruits'],
        power_backup: true,
        advance_months: 3 + (i % 3),
      },
      photos: ['Chiller Bay', 'Storage Unit'],
    };
  },
  community_center: (loc, i) => {
    const cap = 200 + (i % 6) * 100;
    const unit = i % 3 === 0 ? 'day' : 'shift';
    return {
      title: `${cap} guest air-conditioned community center in ${loc.label}`,
      description: `Well-decorated convention and wedding venue in ${loc.label} accommodating up to ${cap} guests. Includes dedicated stage, bride room, prayer room, catering kitchen, generator backup, and convenient parking.`,
      rent: {
        amount: roundRent((unit === 'day' ? 75000 : 42000) + cap * 60, loc.city, 1000),
        unit,
      },
      details: {
        capacity_persons: cap,
        halls: (i % 2) + 1,
        air_conditioning: pick(['full', 'partial'], i),
        parking_capacity: 20 + (i % 5) * 10,
        available_shifts: unit === 'day' ? ['full_day'] : ['afternoon', 'evening', 'full_day'],
        catering: pick(['outside_allowed', 'in_house_only'], i),
        decoration_included: i % 2 === 0,
        facilities: [
          'stage',
          'sound_system',
          'bride_room',
          'prayer_room',
          'generator',
          'kitchen',
          'washroom',
        ],
        event_types: ['wedding', 'holud', 'birthday', 'corporate', 'religious'],
      },
      photos: ['Convention Hall', 'Decorated Stage'],
    };
  },
  auditorium: (loc, i) => {
    const seats = 180 + (i % 6) * 90;
    const unit = i % 3 === 0 ? 'day' : 'shift';
    return {
      title: `${seats} seat seminar auditorium venue in ${loc.label}`,
      description: `Acoustic-treated auditorium hall in ${loc.label} ideal for corporate conferences, academic seminars, cultural evenings, and award ceremonies. Fitted with projector, sound system, green rooms, and reliable backup power.`,
      rent: {
        amount: roundRent((unit === 'day' ? 58000 : 32000) + seats * 50, loc.city, 1000),
        unit,
      },
      details: {
        seats,
        stage_size: `${24 + (i % 3) * 6}ft x ${14 + (i % 2) * 4}ft`,
        air_conditioning: pick(['full', 'partial'], i),
        green_rooms: (i % 3) + 1,
        parking_capacity: 15 + (i % 4) * 10,
        available_shifts: unit === 'day' ? ['full_day'] : ['morning', 'afternoon', 'evening'],
        facilities: ['sound_system', 'projector', 'stage', 'generator', 'washroom', 'prayer_room'],
        event_types: ['seminar', 'conference', 'cultural', 'convocation'],
      },
      photos: ['Auditorium Seating', 'Main Stage'],
    };
  },
  digital_billboard: (loc, i) => {
    const width = 16 + (i % 4) * 6;
    const height = 8 + (i % 3) * 4;
    const unit = pick(['month', 'week', 'day'], i);
    const baseAmount =
      unit === 'month'
        ? 24000 + width * 300
        : unit === 'week'
          ? 8500 + width * 100
          : 2200 + width * 40;
    return {
      title: `${width}x${height}ft LED digital billboard at ${loc.label}`,
      description: `High-brightness digital outdoor LED screen positioned at a prime traffic spot in ${loc.label}. Supports both static image and video brand campaigns with crisp visibility across morning and evening rush hours.`,
      rent: { amount: roundRent(baseAmount, loc.city, unit === 'day' ? 100 : 500), unit },
      details: {
        width_ft: width,
        height_ft: height,
        screen_type: i % 4 === 0 ? 'lcd' : 'led',
        slot_duration_seconds: pick([10, 15, 20, 30], i),
        slots_per_hour: pick([12, 15, 20], i),
        operating_hours: '6 AM - 12 AM',
        site_type: pick(['main_road', 'intersection', 'highway', 'market', 'building_top'], i),
        facing_direction: pick(['north', 'south', 'east', 'west'], i),
        traffic_level: pick(['high', 'medium'], i),
        content_format: ['image', 'video'],
      },
      photos: ['LED Display', 'Roadside Visibility'],
    };
  },
  manual_billboard: (loc, i) => {
    const width = 20 + (i % 4) * 5;
    const height = 10 + (i % 3) * 5;
    const unit = i % 3 === 0 ? 'week' : 'month';
    const baseAmount = unit === 'month' ? 18000 + width * 450 : 6500 + width * 150;
    return {
      title: `${width}x${height}ft illuminated hoarding board at ${loc.label}`,
      description: `Sturdy outdoor steel hoarding positioned above heavy commuter traffic in ${loc.label}. Well-maintained frame ready for vinyl branding with clear long-range sightlines from both directions.`,
      rent: { amount: roundRent(baseAmount, loc.city, 500), unit },
      details: {
        width_ft: width,
        height_ft: height,
        panel_type: pick(['single_sided', 'double_sided', 'triple_sided'], i),
        illuminated: i % 3 !== 2,
        site_type: pick(['highway', 'main_road', 'intersection', 'market', 'building_top'], i),
        facing_direction: pick(['north', 'south', 'east', 'west'], i),
        traffic_level: pick(['high', 'medium'], i),
        printing_included: i % 2 === 0,
        mounting_included: true,
      },
      photos: ['Billboard Frame', 'Approach Angle'],
    };
  },
};

function buildAllSeedListings() {
  const listings = [...SAMPLE_LISTINGS];
  const allSubcategories = DEFAULT_CATALOG.flatMap((cat) =>
    cat.subcategories.map((sub) => sub.key),
  );

  for (const [subIdx, subKey] of allSubcategories.entries()) {
    const existingPublished = SAMPLE_LISTINGS.filter(
      (l) => l.subcategoryKey === subKey && l.status === LISTING_STATUS.PUBLISHED,
    ).length;
    const needed = Math.max(0, TARGET_PUBLISHED_PER_SUBCATEGORY - existingPublished);
    const builder = SUBCATEGORY_SPECS[subKey];
    if (!builder) throw new Error(`Missing seed generator for subcategory "${subKey}"`);

    for (let i = 0; i < needed; i += 1) {
      const loc = LOCATION_POOL[(subIdx * 5 + i * 3) % LOCATION_POOL.length];
      const owner = OWNER_ROTATION[(subIdx + i) % OWNER_ROTATION.length];
      const built = builder(loc, i);
      const jitterLat = roundCoord(loc.lat + ((i % 5) - 2) * 0.0011);
      const jitterLng = roundCoord(loc.lng + ((subIdx % 5) - 2) * 0.0011);
      listings.push({
        ownerKey: owner.key,
        subcategoryKey: subKey,
        status: LISTING_STATUS.PUBLISHED,
        availability: pick(AVAILABILITY_CYCLE, subIdx + i),
        availableFrom: pick(AVAILABLE_DATES, subIdx + i),
        locationKey: loc.key,
        title: built.title,
        description: built.description,
        rent: built.rent,
        details: built.details,
        private: {
          phones: [
            { number: owner.phone, whatsapp: true },
            { number: secondPhone(subIdx, i), whatsapp: i % 4 === 0 },
          ],
          address: `House ${10 + i * 3}, Road ${(subIdx % 9) + 1}, ${loc.label}`,
          geo: { lat: jitterLat, lng: jitterLng },
        },
        photos: built.photos,
      });
    }
  }
  return listings;
}

async function ensureUser({ name, phone, email, roles, status, password }, rounds) {
  const normalized = phone ? normalizeBdPhone(phone) : undefined;
  const isOwner = roles.includes(ROLES.OWNER) || roles.includes(ROLES.AGENT);
  let user = normalized ? await User.findOne({ phone: normalized }) : await User.findOne({ email });
  if (user) {
    let changed = false;
    const missingRoles = roles.filter((r) => !user.roles.includes(r));
    if (missingRoles.length) {
      user.roles.push(...missingRoles);
      changed = true;
    }
    if (email && !user.email) {
      user.email = email;
      changed = true;
    }
    if (email && !user.emailVerified) {
      user.emailVerified = true;
      user.emailVerifiedAt ??= new Date();
      changed = true;
    }
    if (isOwner && normalized && !user.contactPhone) {
      user.contactPhone = normalized;
      changed = true;
    }
    if (isOwner && normalized && !user.whatsappPhone) {
      user.whatsappPhone = normalized;
      changed = true;
    }
    // Never change an existing account's verification: only accounts this script creates get the
    // demo ID Verified status. A real account that happens to match keeps whatever it had.
    if (changed) await user.save();
    return { user, created: false };
  }
  user = await User.create({
    name,
    ...(normalized ? { phone: normalized, phoneVerified: true, phoneVerifiedAt: new Date() } : {}),
    ...(email ? { email, emailVerified: true, emailVerifiedAt: new Date() } : {}),
    ...(isOwner && normalized
      ? {
          contactPhone: normalized,
          whatsappPhone: normalized,
          verificationLevel: 'identity',
          verifiedAt: new Date(),
        }
      : {}),
    passwordHash: await bcrypt.hash(password, rounds),
    roles,
    status,
  });
  return { user, created: true };
}

async function main() {
  const env = getEnv();
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to run demo listing seed in production');
  }
  // Both checks run before any connection, so a refused run never touches a database.
  assertDatabaseAllowed(env.MONGODB_URI);
  const passwords = demoPasswords();

  await connectDb(env.MONGODB_URI);
  await User.syncIndexes();
  await ensureCatalogSeeded();
  await ensureLocationsSeeded();
  await ensurePricingSeeded();

  const users = new Map();
  let usersCreated = 0;
  let usersReused = 0;
  for (const cfg of DEMO_USERS) {
    const { user, created } = await ensureUser(
      { ...cfg, password: passwords[cfg.passwordKind] },
      env.BCRYPT_ROUNDS,
    );
    users.set(cfg.key, user);
    if (created) usersCreated += 1;
    else usersReused += 1;
  }

  const allListings = buildAllSeedListings();
  const now = new Date();
  const subIndexMap = new Map();
  let created = 0;
  let photosUpdated = 0;
  let skipped = 0;

  for (const item of allListings) {
    const owner = users.get(item.ownerKey);
    const subIdx = subIndexMap.get(item.subcategoryKey) ?? 0;
    subIndexMap.set(item.subcategoryKey, subIdx + 1);
    const photos = getStockPhotos(item.subcategoryKey, subIdx, 3);

    const existing = await Listing.findOne({ owner: owner._id, title: item.title })
      .select('_id photos')
      .lean();
    if (existing) {
      const hasStockPhotos =
        existing.photos?.length > 0 &&
        existing.photos.every((p) => p.storageKey?.startsWith('stock:'));
      if (!hasStockPhotos) {
        await Listing.updateOne({ _id: existing._id }, { $set: { photos } });
        photosUpdated += 1;
      } else {
        skipped += 1;
      }
      continue;
    }

    const form = await getCurrentForm(item.subcategoryKey);
    const isDraft = item.status === LISTING_STATUS.DRAFT;
    const baseInput = {
      title: item.title,
      description: item.description,
      rent: item.rent,
      availableFrom: item.availableFrom,
      locationKey: item.locationKey,
      details: item.details,
    };

    const baseParsed = (isDraft ? listingDraftSchema : listingCompleteSchema).safeParse(baseInput);
    if (!baseParsed.success) {
      throw new Error(
        `Invalid listing "${item.title}": ${JSON.stringify(baseParsed.error.issues)}`,
      );
    }

    const detailsSchema = isDraft
      ? buildDetailsSchema(form.fields).partial()
      : buildDetailsSchema(form.fields);
    const detailsParsed = detailsSchema.safeParse(item.details);
    if (!detailsParsed.success) {
      throw new Error(
        `Invalid details for "${item.title}": ${JSON.stringify(detailsParsed.error.issues)}`,
      );
    }

    const location = await resolveListingLocation(item.locationKey);

    let privatePayload = null;
    if (item.private) {
      const privParsed = listingPrivateSchema.safeParse(item.private);
      if (!privParsed.success) {
        throw new Error(
          `Invalid private info for "${item.title}": ${JSON.stringify(privParsed.error.issues)}`,
        );
      }
      privatePayload = privParsed.data;
    }

    const wasPublished =
      item.status === LISTING_STATUS.PUBLISHED || item.status === LISTING_STATUS.ARCHIVED;
    const doc = await Listing.create({
      owner: owner._id,
      subcategoryKey: item.subcategoryKey,
      categoryKey: form.subcategory.categoryKey,
      formVersion: form.version,
      title: baseParsed.data.title,
      description: baseParsed.data.description,
      rent: baseParsed.data.rent,
      availableFrom: baseParsed.data.availableFrom,
      location,
      details: compactDetails(detailsParsed.data),
      photos,
      hasPrivate: Boolean(privatePayload),
      status: item.status,
      availability: item.availability,
      availabilityUpdatedAt: now,
      revision: 1,
      approvedRevision: wasPublished ? 1 : null,
      submittedAt: item.status !== LISTING_STATUS.DRAFT ? now : undefined,
      publishedAt: wasPublished ? now : undefined,
      firstPublishedAt: wasPublished ? now : undefined,
      reviewedAt: wasPublished || item.status === LISTING_STATUS.REJECTED ? now : undefined,
      rejectionReason: item.rejectionReason ?? null,
    });

    if (privatePayload) {
      await ListingPrivate.create({
        listing: doc._id,
        owner: owner._id,
        phones: privatePayload.phones.map((p) => ({
          number: encryptField(p.number),
          whatsapp: p.whatsapp,
        })),
        address: encryptField(privatePayload.address),
        geo: encryptField(JSON.stringify(privatePayload.geo)),
      });
    }

    created += 1;
  }

  const [totalUsers, totalListings, totalLocations, totalSubcategories, counts] = await Promise.all(
    [
      User.countDocuments(),
      Listing.countDocuments(),
      Location.countDocuments(),
      Subcategory.countDocuments(),
      Listing.aggregate([
        {
          $group: {
            _id: { categoryKey: '$categoryKey', subcategoryKey: '$subcategoryKey' },
            total: { $sum: 1 },
            published: {
              $sum: { $cond: [{ $eq: ['$status', LISTING_STATUS.PUBLISHED] }, 1, 0] },
            },
          },
        },
      ]),
    ],
  );

  const countMap = new Map(counts.map((c) => [`${c._id.categoryKey}:${c._id.subcategoryKey}`, c]));

  const withPhotos = await Listing.countDocuments({
    'photos.0': mongoose.trusted({ $exists: true }),
  });
  console.info(`Demo users: ${usersCreated} created, ${usersReused} reused.`);
  console.info(
    `Demo listings: ${created} created, ${photosUpdated} photos updated, ${skipped} skipped.`,
  );
  console.info(
    `Totals in DB -> Users: ${totalUsers}, Listings: ${totalListings} (${withPhotos} with photos), Locations: ${totalLocations}, Subcategories: ${totalSubcategories}`,
  );
  console.info('Sector -> Subsector listing counts:');
  for (const cat of DEFAULT_CATALOG) {
    for (const sub of cat.subcategories) {
      const c = countMap.get(`${cat.key}:${sub.key}`) ?? { total: 0, published: 0 };
      console.info(
        `  - ${cat.name.en} -> ${sub.name.en} (${sub.key}): ${c.total} total (${c.published} published)`,
      );
    }
  }
  console.info('Demo accounts:');
  for (const cfg of DEMO_USERS) {
    const contact = [cfg.phone, cfg.email].filter(Boolean).join(' | ');
    console.info(
      `  - ${cfg.name} (${cfg.roles.join(', ')}, ${cfg.status}): ${contact} (password: ${PASSWORD_ENV[cfg.passwordKind]})`,
    );
  }
  await disconnectDb();
}

main().catch(async (err) => {
  console.error(err.message);
  await disconnectDb().catch(() => {});
  process.exit(1);
});
