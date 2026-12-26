/**
 * US states (with DC) and a short list of each one's larger cities for the
 * school address form (owner, 2026-12-26). The list is not complete: the
 * form always offers "Other city" for any city not listed here, so a saved
 * address with any city stays editable.
 */
export type UsState = { code: string; name: string; cities: readonly string[] };

export const usStates: readonly UsState[] = [
  {
    code: 'AL',
    name: 'Alabama',
    cities: [
      'Auburn',
      'Birmingham',
      'Dothan',
      'Hoover',
      'Huntsville',
      'Mobile',
      'Montgomery',
      'Tuscaloosa',
    ],
  },
  {
    code: 'AK',
    name: 'Alaska',
    cities: ['Anchorage', 'Fairbanks', 'Juneau', 'Wasilla'],
  },
  {
    code: 'AZ',
    name: 'Arizona',
    cities: [
      'Chandler',
      'Flagstaff',
      'Gilbert',
      'Glendale',
      'Mesa',
      'Peoria',
      'Phoenix',
      'Scottsdale',
      'Tempe',
      'Tucson',
    ],
  },
  {
    code: 'AR',
    name: 'Arkansas',
    cities: [
      'Fayetteville',
      'Fort Smith',
      'Jonesboro',
      'Little Rock',
      'Rogers',
      'Springdale',
    ],
  },
  {
    code: 'CA',
    name: 'California',
    cities: [
      'Anaheim',
      'Bakersfield',
      'Berkeley',
      'Cupertino',
      'Daly City',
      'Fremont',
      'Fresno',
      'Fullerton',
      'Glendale',
      'Irvine',
      'Long Beach',
      'Los Angeles',
      'Milpitas',
      'Mountain View',
      'Oakland',
      'Palo Alto',
      'Pasadena',
      'Riverside',
      'Sacramento',
      'San Diego',
      'San Francisco',
      'San Jose',
      'San Mateo',
      'Santa Ana',
      'Santa Clara',
      'Sunnyvale',
      'Torrance',
    ],
  },
  {
    code: 'CO',
    name: 'Colorado',
    cities: [
      'Aurora',
      'Boulder',
      'Colorado Springs',
      'Denver',
      'Fort Collins',
      'Lakewood',
      'Thornton',
      'Westminster',
    ],
  },
  {
    code: 'CT',
    name: 'Connecticut',
    cities: [
      'Bridgeport',
      'Hartford',
      'New Haven',
      'Norwalk',
      'Stamford',
      'Waterbury',
    ],
  },
  { code: 'DE', name: 'Delaware', cities: ['Dover', 'Newark', 'Wilmington'] },
  { code: 'DC', name: 'District of Columbia', cities: ['Washington'] },
  {
    code: 'FL',
    name: 'Florida',
    cities: [
      'Cape Coral',
      'Fort Lauderdale',
      'Gainesville',
      'Hialeah',
      'Jacksonville',
      'Miami',
      'Orlando',
      'Pembroke Pines',
      'St. Petersburg',
      'Tallahassee',
      'Tampa',
    ],
  },
  {
    code: 'GA',
    name: 'Georgia',
    cities: ['Athens', 'Atlanta', 'Augusta', 'Columbus', 'Macon', 'Savannah'],
  },
  {
    code: 'HI',
    name: 'Hawaii',
    cities: ['Hilo', 'Honolulu', 'Kailua', 'Pearl City'],
  },
  {
    code: 'ID',
    name: 'Idaho',
    cities: ['Boise', 'Idaho Falls', 'Meridian', 'Nampa', 'Pocatello'],
  },
  {
    code: 'IL',
    name: 'Illinois',
    cities: [
      'Aurora',
      'Chicago',
      'Joliet',
      'Naperville',
      'Peoria',
      'Rockford',
      'Springfield',
    ],
  },
  {
    code: 'IN',
    name: 'Indiana',
    cities: [
      'Bloomington',
      'Carmel',
      'Evansville',
      'Fort Wayne',
      'Indianapolis',
      'South Bend',
    ],
  },
  {
    code: 'IA',
    name: 'Iowa',
    cities: [
      'Cedar Rapids',
      'Davenport',
      'Des Moines',
      'Iowa City',
      'Sioux City',
    ],
  },
  {
    code: 'KS',
    name: 'Kansas',
    cities: [
      'Kansas City',
      'Lawrence',
      'Olathe',
      'Overland Park',
      'Topeka',
      'Wichita',
    ],
  },
  {
    code: 'KY',
    name: 'Kentucky',
    cities: ['Bowling Green', 'Lexington', 'Louisville', 'Owensboro'],
  },
  {
    code: 'LA',
    name: 'Louisiana',
    cities: [
      'Baton Rouge',
      'Lafayette',
      'Lake Charles',
      'New Orleans',
      'Shreveport',
    ],
  },
  { code: 'ME', name: 'Maine', cities: ['Bangor', 'Lewiston', 'Portland'] },
  {
    code: 'MD',
    name: 'Maryland',
    cities: [
      'Annapolis',
      'Baltimore',
      'Bethesda',
      'Columbia',
      'Frederick',
      'Gaithersburg',
      'Rockville',
      'Silver Spring',
    ],
  },
  {
    code: 'MA',
    name: 'Massachusetts',
    cities: [
      'Boston',
      'Brookline',
      'Cambridge',
      'Lowell',
      'Newton',
      'Quincy',
      'Somerville',
      'Springfield',
      'Worcester',
    ],
  },
  {
    code: 'MI',
    name: 'Michigan',
    cities: [
      'Ann Arbor',
      'Dearborn',
      'Detroit',
      'Grand Rapids',
      'Lansing',
      'Sterling Heights',
      'Troy',
      'Warren',
    ],
  },
  {
    code: 'MN',
    name: 'Minnesota',
    cities: ['Bloomington', 'Duluth', 'Minneapolis', 'Rochester', 'Saint Paul'],
  },
  {
    code: 'MS',
    name: 'Mississippi',
    cities: ['Gulfport', 'Hattiesburg', 'Jackson', 'Southaven'],
  },
  {
    code: 'MO',
    name: 'Missouri',
    cities: [
      'Columbia',
      'Independence',
      'Kansas City',
      'Springfield',
      'St. Louis',
    ],
  },
  {
    code: 'MT',
    name: 'Montana',
    cities: ['Billings', 'Bozeman', 'Great Falls', 'Missoula'],
  },
  {
    code: 'NE',
    name: 'Nebraska',
    cities: ['Bellevue', 'Grand Island', 'Lincoln', 'Omaha'],
  },
  {
    code: 'NV',
    name: 'Nevada',
    cities: ['Henderson', 'Las Vegas', 'North Las Vegas', 'Reno', 'Sparks'],
  },
  {
    code: 'NH',
    name: 'New Hampshire',
    cities: ['Concord', 'Manchester', 'Nashua'],
  },
  {
    code: 'NJ',
    name: 'New Jersey',
    cities: [
      'Edison',
      'Elizabeth',
      'Hoboken',
      'Jersey City',
      'Newark',
      'Paterson',
      'Princeton',
      'Trenton',
    ],
  },
  {
    code: 'NM',
    name: 'New Mexico',
    cities: ['Albuquerque', 'Las Cruces', 'Rio Rancho', 'Santa Fe'],
  },
  {
    code: 'NY',
    name: 'New York',
    cities: [
      'Albany',
      'Brooklyn',
      'Buffalo',
      'Flushing',
      'New York',
      'Rochester',
      'Syracuse',
      'White Plains',
      'Yonkers',
    ],
  },
  {
    code: 'NC',
    name: 'North Carolina',
    cities: [
      'Cary',
      'Charlotte',
      'Durham',
      'Fayetteville',
      'Greensboro',
      'Raleigh',
      'Wilmington',
      'Winston-Salem',
    ],
  },
  {
    code: 'ND',
    name: 'North Dakota',
    cities: ['Bismarck', 'Fargo', 'Grand Forks', 'Minot'],
  },
  {
    code: 'OH',
    name: 'Ohio',
    cities: [
      'Akron',
      'Cincinnati',
      'Cleveland',
      'Columbus',
      'Dayton',
      'Toledo',
    ],
  },
  {
    code: 'OK',
    name: 'Oklahoma',
    cities: ['Broken Arrow', 'Edmond', 'Norman', 'Oklahoma City', 'Tulsa'],
  },
  {
    code: 'OR',
    name: 'Oregon',
    cities: [
      'Beaverton',
      'Bend',
      'Eugene',
      'Gresham',
      'Hillsboro',
      'Portland',
      'Salem',
    ],
  },
  {
    code: 'PA',
    name: 'Pennsylvania',
    cities: [
      'Allentown',
      'Erie',
      'Harrisburg',
      'Philadelphia',
      'Pittsburgh',
      'Reading',
      'Scranton',
    ],
  },
  {
    code: 'RI',
    name: 'Rhode Island',
    cities: ['Cranston', 'Providence', 'Warwick'],
  },
  {
    code: 'SC',
    name: 'South Carolina',
    cities: [
      'Charleston',
      'Columbia',
      'Greenville',
      'Mount Pleasant',
      'North Charleston',
    ],
  },
  {
    code: 'SD',
    name: 'South Dakota',
    cities: ['Aberdeen', 'Rapid City', 'Sioux Falls'],
  },
  {
    code: 'TN',
    name: 'Tennessee',
    cities: [
      'Chattanooga',
      'Clarksville',
      'Knoxville',
      'Memphis',
      'Murfreesboro',
      'Nashville',
    ],
  },
  {
    code: 'TX',
    name: 'Texas',
    cities: [
      'Arlington',
      'Austin',
      'Corpus Christi',
      'Dallas',
      'El Paso',
      'Fort Worth',
      'Frisco',
      'Garland',
      'Houston',
      'Irving',
      'Katy',
      'Plano',
      'San Antonio',
      'Sugar Land',
      'The Woodlands',
    ],
  },
  {
    code: 'UT',
    name: 'Utah',
    cities: [
      'Orem',
      'Provo',
      'Salt Lake City',
      'Sandy',
      'West Jordan',
      'West Valley City',
    ],
  },
  {
    code: 'VT',
    name: 'Vermont',
    cities: ['Burlington', 'Montpelier', 'Rutland'],
  },
  {
    code: 'VA',
    name: 'Virginia',
    cities: [
      'Alexandria',
      'Arlington',
      'Chesapeake',
      'Fairfax',
      'Norfolk',
      'Richmond',
      'Virginia Beach',
    ],
  },
  {
    code: 'WA',
    name: 'Washington',
    cities: [
      'Bellevue',
      'Bellingham',
      'Bothell',
      'Everett',
      'Issaquah',
      'Kent',
      'Kirkland',
      'Lynnwood',
      'Olympia',
      'Redmond',
      'Renton',
      'Sammamish',
      'Seattle',
      'Shoreline',
      'Spokane',
      'Tacoma',
      'Vancouver',
      'Woodinville',
    ],
  },
  {
    code: 'WV',
    name: 'West Virginia',
    cities: ['Charleston', 'Huntington', 'Morgantown'],
  },
  {
    code: 'WI',
    name: 'Wisconsin',
    cities: ['Green Bay', 'Kenosha', 'Madison', 'Milwaukee'],
  },
  { code: 'WY', name: 'Wyoming', cities: ['Casper', 'Cheyenne', 'Laramie'] },
];

const byCode = new Map(usStates.map((state) => [state.code, state]));

/**
 * The state code for a saved value: a code in any case or a full name.
 * Undefined when it is neither, so the form keeps the saved text as it is.
 */
export function usStateCode(value: string) {
  const trimmed = value.trim();
  const upper = trimmed.toUpperCase();
  if (byCode.has(upper)) return upper;
  return usStates.find(({ name }) => name.toUpperCase() === upper)?.code;
}

/** The listed city matching a saved city, ignoring case and spacing. */
export function listedCity(stateCode: string, city: string) {
  const wanted = city.trim().replace(/\s+/g, ' ').toUpperCase();
  return byCode
    .get(stateCode)
    ?.cities.find((listed) => listed.toUpperCase() === wanted);
}

export function usStateCities(stateCode: string) {
  return byCode.get(stateCode)?.cities ?? [];
}
