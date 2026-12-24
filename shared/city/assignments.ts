// Approved assignments in docs/catalogue-review.md. Key variants by stable model ID.
import type { KindRules, VariantRules, Style, DevelopmentLevel } from './designRules.ts';

function variant(primary: Style, minLevel: DevelopmentLevel, ...secondary: Style[]): VariantRules {
  return { primary, minLevel, secondary };
}

export const assignments: Record<string, KindRules & { models: Record<string, VariantRules> }> = {
  'House': {
    family: 'Residential', preferred: ['residential', 'village'], neighbours: ['farmland'],
    models: { 'cottagePlot-a': variant('traditional', 0), 'cottagePlot-k': variant('traditional', 0, 'metropolitan'), 'longPlot-b': variant('green', 0, 'contemporary') },
  },
  'Villa': {
    family: 'Residential', preferred: ['residential'], neighbours: ['village'],
    models: { 'villaPlot-t': variant('traditional', 1), 'broadPlot-n': variant('contemporary', 2), 'villaPlot-f': variant('traditional', 2, 'coastal') },
  },
  'Mixed use': {
    family: 'Commercial', preferred: ['commercial', 'village'], neighbours: ['residential', 'urbanResidential', 'downtown', 'waterfront'],
    models: {
      'parking-under': variant('contemporary', 0),
      'compact-loft': variant('traditional', 0), 'compact-balcony': variant('coastal', 0),
      'compact-court': variant('contemporary', 1) },
  },
  'Shop': {
    family: 'Commercial', preferred: ['commercial', 'village'], neighbours: ['residential', 'urbanResidential', 'downtown', 'waterfront'],
    models: { 'bakery': variant('traditional', 0), 'market': variant('green', 0), 'diner': variant('coastal', 0) },
  },
  'Apartments': {
    family: 'Urban housing', preferred: ['urbanResidential'], neighbours: ['residential', 'commercial', 'downtown'],
    models: { 'flats': variant('traditional', 0), 'tenement': variant('traditional', 0), 'gardenFlats': variant('green', 1, 'contemporary') },
  },
  'Office': {
    family: 'Office', preferred: ['commercial', 'downtown'], neighbours: ['civic', 'industrial', 'education'],
    models: {
      'parking-side': variant('traditional', 0),
      'compact-ledger': variant('traditional', 0), 'compact-fin': variant('contemporary', 0),
      'compact-grove': variant('green', 1), 'office': variant('contemporary', 0, 'metropolitan'), 'courtOffice': variant('traditional', 1), 'crescent': variant('experimental', 2) },
  },
  'Skyscraper': {
    family: 'Office', preferred: ['downtown'], neighbours: [],
    models: { 'tower': variant('metropolitan', 3), 'roundTower': variant('metropolitan', 3, 'coastal'), 'gardenTower': variant('green', 3, 'metropolitan') },
  },
  'Landmark tower': {
    family: 'Office', preferred: ['downtown'], neighbours: [],
    models: { 'landmark': variant('metropolitan', 4), 'twins': variant('metropolitan', 4), 'twist': variant('experimental', 4) },
  },
  'Studio': {
    family: 'Entertainment', preferred: ['entertainment'], neighbours: ['commercial', 'industrial'],
    models: { 'studio': variant('contemporary', 1), 'mill': variant('industrial', 0, 'traditional'), 'broadcast': variant('metropolitan', 2) },
  },
  'Arena': {
    family: 'Entertainment', preferred: ['entertainment'], neighbours: ['downtown'],
    models: { 'arena': variant('contemporary', 2), 'fieldHouse': variant('traditional', 2), 'wave': variant('experimental', 3) },
  },
  'Stadium': {
    family: 'Entertainment', preferred: ['entertainment'], neighbours: ['downtown'],
    models: { 'scaleStadium': variant('contemporary', 3), 'stands': variant('traditional', 2), 'oval': variant('metropolitan', 4), 'grounds0': variant('metropolitan', 4), 'ballpark0': variant('metropolitan', 4), 'football0': variant('metropolitan', 4) },
  },
  'Hotel': {
    family: 'Hospitality', preferred: ['commercial', 'waterfront', 'downtown'], neighbours: ['entertainment'],
    models: { 'hotel0': variant('traditional', 1), 'hotel1': variant('coastal', 2), 'hotel2': variant('metropolitan', 2) },
  },
  'Shopping mall': {
    family: 'Commercial', preferred: ['commercial'], neighbours: ['downtown', 'entertainment'],
    models: {
      'parking-marketLot': variant('contemporary', 1), 'parking-mallLot': variant('contemporary', 2), 'parking-plazaLot': variant('green', 3),
      'mall0': variant('traditional', 1), 'mall1': variant('contemporary', 2), 'mall2': variant('green', 3) },
  },
  'Restaurant': {
    family: 'Commercial', preferred: ['commercial', 'waterfront', 'village'], neighbours: ['residential', 'urbanResidential', 'entertainment', 'downtown'],
    models: { 'food0': variant('traditional', 0), 'food1': variant('coastal', 0), 'food2': variant('contemporary', 1, 'experimental') },
  },
  'Hospital': {
    family: 'Healthcare', preferred: ['civic'], neighbours: ['urbanResidential'],
    models: { 'hospital0': variant('traditional', 0), 'hospital1': variant('contemporary', 1), 'hospital2': variant('metropolitan', 3) },
  },
  'School': {
    family: 'Education', preferred: ['education', 'residential', 'urbanResidential'], neighbours: ['village', 'civic'],
    models: { 'school0': variant('traditional', 0), 'school1': variant('contemporary', 0), 'school2': variant('green', 2) },
  },
  'University': {
    family: 'Education', preferred: ['education'], neighbours: [],
    models: { 'university0': variant('traditional', 1), 'university1': variant('contemporary', 2), 'university2': variant('traditional', 3) },
  },
  'Police station': {
    family: 'Public service', preferred: ['civic'], neighbours: ['commercial', 'village', 'downtown'],
    models: { 'police0': variant('traditional', 0), 'police1': variant('contemporary', 1), 'police2': variant('metropolitan', 3) },
  },
  'Fire station': {
    family: 'Public service', preferred: ['civic'], neighbours: ['industrial', 'commercial'],
    models: { 'fire0': variant('traditional', 0), 'fire1': variant('contemporary', 1), 'fire2': variant('industrial', 2) },
  },
  'Factory': {
    family: 'Industrial', preferred: ['industrial'], neighbours: [],
    models: { 'factory0': variant('industrial', 0, 'traditional'), 'factory1': variant('industrial', 1), 'factory2': variant('industrial', 2) },
  },
  'Warehouse': {
    family: 'Industrial', preferred: ['industrial', 'waterfront'], neighbours: [],
    models: { 'warehouse0': variant('industrial', 0), 'warehouse1': variant('contemporary', 1, 'industrial'), 'warehouse2': variant('industrial', 2) },
  },
  'Industrial campus': {
    family: 'Industrial', preferred: ['industrial'], neighbours: [],
    models: { 'campus0': variant('industrial', 2, 'traditional'), 'campus1': variant('green', 3, 'industrial'), 'campus2': variant('industrial', 4) },
  },
  'Museum': {
    family: 'Civic', preferred: ['civic'], neighbours: ['education', 'entertainment', 'downtown'],
    models: { 'museum0': variant('traditional', 1), 'museum1': variant('experimental', 2), 'museum2': variant('contemporary', 3) },
  },
  'Theatre': {
    family: 'Entertainment', preferred: ['entertainment'], neighbours: ['commercial', 'downtown'],
    models: { 'theatre0': variant('contemporary', 0), 'theatre1': variant('traditional', 1), 'theatre2': variant('experimental', 3, 'coastal') },
  },
  'Convention centre': {
    family: 'Entertainment', preferred: ['entertainment', 'commercial'], neighbours: ['downtown', 'waterfront'],
    models: { 'expo0': variant('traditional', 1), 'expo1': variant('industrial', 2), 'expo2': variant('metropolitan', 3) },
  },
  'Parking garage': {
    family: 'Parking', preferred: ['downtown', 'commercial'], neighbours: ['urbanResidential', 'entertainment', 'civic'],
    models: {
      'parking-brickDeck': variant('traditional', 1), 'parking-greenDeck': variant('green', 2), 'parking-sunDeck': variant('green', 3),
      'garage0': variant('contemporary', 1), 'garage1': variant('green', 2), 'garage2': variant('experimental', 3) },
  },
  'Surface parking': {
    family: 'Parking', preferred: ['commercial', 'industrial', 'entertainment'], neighbours: ['civic', 'education', 'waterfront'],
    models: {
      'parking-pocket': variant('contemporary', 0), 'parking-lane': variant('green', 0), 'parking-solar': variant('green', 1),
      'lot0': variant('contemporary', 0), 'lot1': variant('green', 0), 'lot2': variant('green', 1) },
  },
  'Stadium parking': { // only where a stadium wants it (shared/city/stadiumGround.ts)
    family: 'Parking', preferred: ['entertainment'], neighbours: ['commercial', 'downtown', 'civic'],
    models: Object.fromEntries(['wingl0', 'wingl1', 'wingl2', 'wingr0', 'wingr1', 'wingr2', 'midl0', 'midr0', 'sidel0', 'sidel1', 'sider0', 'sider1', 'frontl0', 'frontl1', 'frontr0', 'frontr1', 'frontr2'].map(id => [id, variant('contemporary', 0)])),
  },
  'Architectural landmark': {
    family: 'Civic', preferred: ['civic', 'downtown'], neighbours: ['entertainment', 'waterfront'],
    models: { 'icon0': variant('traditional', 1), 'icon1': variant('experimental', 2, 'coastal'), 'icon2': variant('green', 3) },
  },
  'Laboratory': {
    family: 'Education', preferred: ['education'], neighbours: ['industrial', 'civic'],
    models: { 'lab0': variant('traditional', 0, 'industrial'), 'lab1': variant('contemporary', 1), 'lab2': variant('experimental', 2) },
  },
  'Library or archive': {
    family: 'Education', preferred: ['civic', 'education'], neighbours: ['urbanResidential', 'downtown'],
    models: { 'library0': variant('traditional', 0), 'library1': variant('contemporary', 0), 'library2': variant('green', 1) },
  },
  'Data centre': {
    family: 'Industrial', preferred: ['industrial'], neighbours: ['education'],
    models: { 'data0': variant('industrial', 0), 'data1': variant('industrial', 1), 'data2': variant('green', 2, 'industrial') },
  },
  'Workshop or garage': {
    family: 'Industrial', preferred: ['industrial'], neighbours: ['commercial', 'village'],
    models: {
      'parking-rear': variant('traditional', 0),
      'compact-lane': variant('industrial', 0), 'compact-kiln': variant('traditional', 0),
      'compact-fold': variant('industrial', 1), 'workshop0': variant('traditional', 0), 'workshop1': variant('contemporary', 0), 'workshop2': variant('industrial', 1) },
  },
  'Administrative building': {
    family: 'Civic', preferred: ['civic'], neighbours: ['downtown', 'commercial', 'village'],
    models: { 'admin0': variant('traditional', 0), 'admin1': variant('contemporary', 0), 'admin2': variant('green', 1) },
  },
  'Town hall or headquarters': {
    family: 'Civic', preferred: ['civic', 'downtown'], neighbours: [],
    models: { 'hall0': variant('traditional', 0), 'hall1': variant('traditional', 2), 'hall2': variant('metropolitan', 3) },
  },
  'Barn': {
    family: 'Agriculture', preferred: ['farmland'], neighbours: [],
    models: { 'barn0': variant('traditional', 0), 'barn1': variant('traditional', 0), 'barn2': variant('green', 1) },
  },
  'Silo': {
    family: 'Agriculture', preferred: ['farmland'], neighbours: [],
    models: { 'silo0': variant('industrial', 0), 'silo1': variant('traditional', 0), 'silo2': variant('industrial', 2) },
  },
  'Farmhouse': {
    family: 'Agriculture', preferred: ['farmland'], neighbours: ['village'],
    models: { 'farmhouse0': variant('traditional', 0), 'farmhouse1': variant('traditional', 1), 'farmhouse2': variant('coastal', 1) },
  },
  'Food plant': {
    family: 'Agriculture', preferred: ['farmland'], neighbours: ['industrial'],
    models: { 'foodPlant0': variant('traditional', 0), 'foodPlant1': variant('contemporary', 1), 'foodPlant2': variant('industrial', 2) },
  },
  // One of each to a city, by its style (utilities.ts).
  'Power station': {
    family: 'Utilities', preferred: ['industrial', 'farmland'], neighbours: [],
    models: { 'power0': variant('traditional', 0, 'metropolitan'), 'power1': variant('green', 0, 'coastal', 'contemporary'), 'power2': variant('industrial', 0, 'experimental') },
  },
  'Water works': {
    family: 'Utilities', preferred: ['industrial', 'farmland'], neighbours: [],
    models: { 'waterworks0': variant('traditional', 0, 'metropolitan'), 'waterworks1': variant('industrial', 0, 'contemporary', 'experimental'), 'waterworks2': variant('green', 0, 'coastal') },
  },
  'Recycling centre': {
    family: 'Utilities', preferred: ['industrial', 'farmland'], neighbours: [],
    models: { 'recycling0': variant('industrial', 0, 'traditional'), 'recycling1': variant('contemporary', 0, 'metropolitan'), 'recycling2': variant('green', 0, 'coastal', 'experimental') },
  },
  'Substation': {
    family: 'Utilities', neighbours: [],
    preferred: ['industrial', 'commercial', 'downtown', 'civic', 'education', 'entertainment', 'urbanResidential', 'residential', 'waterfront', 'village', 'farmland'],
    models: { 'substation0': variant('industrial', 0, 'experimental'), 'substation1': variant('traditional', 0, 'metropolitan'), 'substation2': variant('green', 0, 'coastal', 'contemporary') },
  },
  'Greenhouse': {
    family: 'Agriculture', preferred: ['farmland'], neighbours: [],
    models: { 'greenhouse0': variant('green', 0), 'greenhouse1': variant('industrial', 0), 'greenhouse2': variant('green', 2, 'traditional') },
  },
  'Church': {
    family: 'Civic', preferred: ['village'], neighbours: ['residential', 'civic'],
    models: { 'church0': variant('traditional', 0), 'church1': variant('traditional', 0), 'church2': variant('contemporary', 1) },
  },
  'Motel': {
    family: 'Hospitality', preferred: ['village', 'commercial'], neighbours: ['waterfront'],
    models: { 'motel0': variant('coastal', 0), 'motel1': variant('contemporary', 0), 'motel2': variant('coastal', 1) },
  },
};
