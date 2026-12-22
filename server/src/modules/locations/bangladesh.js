/**
 * Built-in locations. Divisions and districts cover all of Bangladesh (8 and 64).
 * Upazilas and areas start with Cumilla (decision 17); admins add the rest from the dashboard.
 * The Cumilla area list is a starter list for review.
 * Each entry: [key segment, English, Bangla, children?]
 */
// prettier-ignore
export const BANGLADESH = [
  ['barishal', 'Barishal', 'বরিশাল', [
    ['barguna', 'Barguna', 'বরগুনা'],
    ['barishal', 'Barishal', 'বরিশাল'],
    ['bhola', 'Bhola', 'ভোলা'],
    ['jhalokati', 'Jhalokati', 'ঝালকাঠি'],
    ['patuakhali', 'Patuakhali', 'পটুয়াখালী'],
    ['pirojpur', 'Pirojpur', 'পিরোজপুর'],
  ]],
  ['chattogram', 'Chattogram', 'চট্টগ্রাম', [
    ['bandarban', 'Bandarban', 'বান্দরবান'],
    ['brahmanbaria', 'Brahmanbaria', 'ব্রাহ্মণবাড়িয়া'],
    ['chandpur', 'Chandpur', 'চাঁদপুর'],
      ['chattogram', 'Chattogram', 'চট্টগ্রাম', [
        ['agrabad', 'Agrabad', 'আগ্রাবাদ'],
        ['nasirabad', 'Nasirabad', 'নাসিরাবাদ'],
        ['panchlaish', 'Panchlaish', 'পাঁচলাইশ'],
        ['khulshi', 'Khulshi', 'খুলশী'],
        ['halishahar', 'Halishahar', 'হালিশহর'],
        ['kotwali', 'Kotwali', 'কোতোয়ালী'],
      ]],
    ['coxs_bazar', "Cox's Bazar", 'কক্সবাজার'],
    ['cumilla', 'Cumilla', 'কুমিল্লা', [
      ['adarsha_sadar', 'Cumilla Adarsha Sadar', 'কুমিল্লা আদর্শ সদর', [
        ['kandirpar', 'Kandirpar', 'কান্দিরপাড়'],
        ['jhawtola', 'Jhawtola', 'ঝাউতলা'],
        ['racecourse', 'Racecourse', 'রেসকোর্স'],
        ['shasongacha', 'Shasongacha', 'শাসনগাছা'],
        ['bagichagaon', 'Bagichagaon', 'বাগিচাগাঁও'],
        ['dharmapur', 'Dharmapur', 'ধর্মপুর'],
        ['chawkbazar', 'Chawkbazar', 'চকবাজার'],
        ['ranir_bazar', 'Ranir Bazar', 'রানীর বাজার'],
        ['monoharpur', 'Monoharpur', 'মনোহরপুর'],
        ['thakurpara', 'Thakurpara', 'ঠাকুরপাড়া'],
        ['kaliajuri', 'Kaliajuri', 'কালিয়াজুরী'],
        ['tomsom_bridge', 'Tomsom Bridge', 'টমছম ব্রিজ'],
        ['police_line', 'Police Line', 'পুলিশ লাইন'],
        ['badurtola', 'Badurtola', 'বাদুরতলা'],
        ['mogultuli', 'Mogultuli', 'মোগলটুলী'],
        ['nazrul_avenue', 'Nazrul Avenue', 'নজরুল এভিনিউ'],
        ['chottoara', 'Chottoara', 'ছোটরা'],
        ['munsef_bari', 'Munsef Bari', 'মুন্সেফ বাড়ি'],
        ['alekharchar', 'Alekharchar', 'আলেখারচর'],
        ['cantonment', 'Cantonment', 'ক্যান্টনমেন্ট'],
        ['shaktola', 'Shaktola', 'শক্তলা'],
        ['nanua_dighir_par', 'Nanua Dighir Par', 'নানুয়া দিঘির পাড়'],
        ['dharmasagar_par', 'Dharmasagar Par', 'ধর্মসাগর পাড়'],
      ]],
      ['sadar_dakshin', 'Cumilla Sadar Dakshin', 'কুমিল্লা সদর দক্ষিণ', [
        ['kotbari', 'Kotbari', 'কোটবাড়ি'],
        ['paduar_bazar', 'Paduar Bazar', 'পদুয়ার বাজার'],
        ['bishwa_road', 'Bishwa Road', 'বিশ্বরোড'],
        ['cumilla_epz', 'Cumilla EPZ', 'কুমিল্লা ইপিজেড'],
        ['suaganj', 'Suaganj', 'সুয়াগঞ্জ'],
        ['bijoypur', 'Bijoypur', 'বিজয়পুর'],
        ['jangalia', 'Jangalia', 'জাঙ্গালিয়া'],
      ]],
      ['barura', 'Barura', 'বরুড়া'],
      ['brahmanpara', 'Brahmanpara', 'ব্রাহ্মণপাড়া'],
      ['burichang', 'Burichang', 'বুড়িচং', [
        ['burichang_bazar', 'Burichang Bazar', 'বুড়িচং বাজার'],
        ['moynamoti', 'Moynamoti', 'ময়নামতি'],
        ['nimshar', 'Nimshar', 'নিমসার'],
        ['kangshanagar', 'Kangshanagar', 'কংশনগর'],
      ]],
      ['chandina', 'Chandina', 'চান্দিনা', [
        ['chandina_bazar', 'Chandina Bazar', 'চান্দিনা বাজার'],
        ['madhaiya', 'Madhaiya', 'মাধাইয়া'],
      ]],
      ['chauddagram', 'Chauddagram', 'চৌদ্দগ্রাম', [
        ['chauddagram_bazar', 'Chauddagram Bazar', 'চৌদ্দগ্রাম বাজার'],
        ['miabazar', 'Miabazar', 'মিয়াবাজার'],
      ]],
      ['daudkandi', 'Daudkandi', 'দাউদকান্দি', [
        ['daudkandi_bazar', 'Daudkandi Bazar', 'দাউদকান্দি বাজার'],
        ['gouripur', 'Gouripur', 'গৌরীপুর'],
        ['eliotganj', 'Eliotganj', 'ইলিয়টগঞ্জ'],
      ]],
      ['debidwar', 'Debidwar', 'দেবিদ্বার', [
        ['debidwar_bazar', 'Debidwar Bazar', 'দেবিদ্বার বাজার'],
        ['compani_ganj', 'Compani Ganj', 'কোম্পানীগঞ্জ'],
      ]],
      ['homna', 'Homna', 'হোমনা'],
      ['laksam', 'Laksam', 'লাকসাম', [
        ['laksam_bazar', 'Laksam Bazar', 'লাকসাম বাজার'],
        ['daulatganj', 'Daulatganj', 'দৌলতগঞ্জ'],
        ['laksam_junction', 'Laksam Junction', 'লাকসাম জংশন'],
      ]],
      ['lalmai', 'Lalmai', 'লালমাই', [
        ['bagmara', 'Bagmara', 'বাগমারা'],
        ['bhuloin', 'Bhuloin', 'ভুলইন'],
      ]],
      ['meghna', 'Meghna', 'মেঘনা'],
      ['monohargonj', 'Monohargonj', 'মনোহরগঞ্জ'],
      ['muradnagar', 'Muradnagar', 'মুরাদনগর'],
      ['nangalkot', 'Nangalkot', 'নাঙ্গলকোট'],
      ['titas', 'Titas', 'তিতাস'],
    ]],
    ['feni', 'Feni', 'ফেনী'],
    ['khagrachhari', 'Khagrachhari', 'খাগড়াছড়ি'],
    ['lakshmipur', 'Lakshmipur', 'লক্ষ্মীপুর'],
    ['noakhali', 'Noakhali', 'নোয়াখালী'],
    ['rangamati', 'Rangamati', 'রাঙ্গামাটি'],
  ]],
  ['dhaka', 'Dhaka', 'ঢাকা', [
    ['dhaka', 'Dhaka', 'ঢাকা', [
      ['dhanmondi', 'Dhanmondi', 'ধানমন্ডি'],
      ['gulshan', 'Gulshan', 'গুলশান'],
      ['banani', 'Banani', 'বনানী'],
      ['uttara', 'Uttara', 'উত্তরা'],
      ['mirpur', 'Mirpur', 'মিরপুর'],
      ['mohammadpur', 'Mohammadpur', 'মোহাম্মদপুর'],
      ['badda', 'Badda', 'বাড্ডা'],
      ['motijheel', 'Motijheel', 'মতিঝিল'],
      ['bashundhara', 'Bashundhara', 'বসুন্ধরা'],
      ['savar', 'Savar', 'সাভার'],
    ]],
    ['faridpur', 'Faridpur', 'ফরিদপুর'],
    ['gazipur', 'Gazipur', 'গাজীপুর'],
    ['gopalganj', 'Gopalganj', 'গোপালগঞ্জ'],
    ['kishoreganj', 'Kishoreganj', 'কিশোরগঞ্জ'],
    ['madaripur', 'Madaripur', 'মাদারীপুর'],
    ['manikganj', 'Manikganj', 'মানিকগঞ্জ'],
    ['munshiganj', 'Munshiganj', 'মুন্সীগঞ্জ'],
    ['narayanganj', 'Narayanganj', 'নারায়ণগঞ্জ'],
    ['narsingdi', 'Narsingdi', 'নরসিংদী'],
    ['rajbari', 'Rajbari', 'রাজবাড়ী'],
    ['shariatpur', 'Shariatpur', 'শরীয়তপুর'],
    ['tangail', 'Tangail', 'টাঙ্গাইল'],
  ]],
  ['khulna', 'Khulna', 'খুলনা', [
    ['bagerhat', 'Bagerhat', 'বাগেরহাট'],
    ['chuadanga', 'Chuadanga', 'চুয়াডাঙ্গা'],
    ['jashore', 'Jashore', 'যশোর'],
    ['jhenaidah', 'Jhenaidah', 'ঝিনাইদহ'],
    ['khulna', 'Khulna', 'খুলনা'],
    ['kushtia', 'Kushtia', 'কুষ্টিয়া'],
    ['magura', 'Magura', 'মাগুরা'],
    ['meherpur', 'Meherpur', 'মেহেরপুর'],
    ['narail', 'Narail', 'নড়াইল'],
    ['satkhira', 'Satkhira', 'সাতক্ষীরা'],
  ]],
  ['mymensingh', 'Mymensingh', 'ময়মনসিংহ', [
    ['jamalpur', 'Jamalpur', 'জামালপুর'],
    ['mymensingh', 'Mymensingh', 'ময়মনসিংহ'],
    ['netrokona', 'Netrokona', 'নেত্রকোণা'],
    ['sherpur', 'Sherpur', 'শেরপুর'],
  ]],
  ['rajshahi', 'Rajshahi', 'রাজশাহী', [
    ['bogura', 'Bogura', 'বগুড়া'],
    ['chapai_nawabganj', 'Chapai Nawabganj', 'চাঁপাইনবাবগঞ্জ'],
    ['joypurhat', 'Joypurhat', 'জয়পুরহাট'],
    ['naogaon', 'Naogaon', 'নওগাঁ'],
    ['natore', 'Natore', 'নাটোর'],
    ['pabna', 'Pabna', 'পাবনা'],
    ['rajshahi', 'Rajshahi', 'রাজশাহী'],
    ['sirajganj', 'Sirajganj', 'সিরাজগঞ্জ'],
  ]],
  ['rangpur', 'Rangpur', 'রংপুর', [
    ['dinajpur', 'Dinajpur', 'দিনাজপুর'],
    ['gaibandha', 'Gaibandha', 'গাইবান্ধা'],
    ['kurigram', 'Kurigram', 'কুড়িগ্রাম'],
    ['lalmonirhat', 'Lalmonirhat', 'লালমনিরহাট'],
    ['nilphamari', 'Nilphamari', 'নীলফামারী'],
    ['panchagarh', 'Panchagarh', 'পঞ্চগড়'],
    ['rangpur', 'Rangpur', 'রংপুর'],
    ['thakurgaon', 'Thakurgaon', 'ঠাকুরগাঁও'],
  ]],
  ['sylhet', 'Sylhet', 'সিলেট', [
    ['habiganj', 'Habiganj', 'হবিগঞ্জ'],
    ['moulvibazar', 'Moulvibazar', 'মৌলভীবাজার'],
    ['sunamganj', 'Sunamganj', 'সুনামগঞ্জ'],
    ['sylhet', 'Sylhet', 'সিলেট'],
  ]],
];

/** Flattens the tree into rows: { key, parentKey, name, order }. */
export function flattenLocations(nodes = BANGLADESH, parentKey = null) {
  return nodes.flatMap(([seg, en, bn, children], order) => {
    const key = parentKey ? `${parentKey}.${seg}` : seg;
    return [
      { key, parentKey, name: { en, bn }, order },
      ...(children ? flattenLocations(children, key) : []),
    ];
  });
}
