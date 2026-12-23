// Merchandise and market hierarchy, taken from the MarkSmart filter screens. Only values shown
// there are listed. Departments, classes, stores and cities had no values, so they are not offered.

export const DIVISIONS = [
  '10000_Consumables', '1000_Apparel', '11000_Pet Care', '12000_Soft Home', '13000_Hard Home',
  '14000_Seasonal', '15000_Outdoor Living', '16000_Lawn and Garden', '17000_Automotive', '18000_Tyres',
  '19000_Hardware', '20000_Electronics', '2000_Outerwear', '21000_Appliances', '22000_Health',
  '23000_Beauty', '24000_Toys', '25000_Games', '26000_Baby Gear', '27000_Sports', '28000_Fitness',
  '29000_Leisure', '30000_Farm', '3000_Footwear', '31000_Ranch', '32000_Agriculture',
  '33000_Building Materials', '34000_Home Improvement', '35000_Bags', '36000_Fashion Accessories',
  '37000_Leather Apparel', '38000_Gifts', '39000_Stationery', '40000_Books', '4000_Athletic Gear',
  '41000_Media', '42000_Restaurant', '43000_Prepared Foods', '44000_Pool', '45000_Spa',
  '46000_Frozen Foods', '47000_Musical Instruments', '48000_Arts and Crafts',
  // These four names are cut off on the source screen and are kept exactly as shown.
  '49000_Mattresses a…', '50000_Industrial a…', '5000_Jewelry', '51000_Software and…', '6000_Charms',
  '7000_Watches and C…', '8000_Grocery', '9000_Fresh Foods',
];

export const REGIONS = ['Africa', 'Asia', 'Europe', 'North America', 'Oceania'];

const COUNTRY_REGIONS = {
  Argentina: 'South America',
  Australia: 'Oceania',
  Brazil: 'South America',
  Canada: 'North America',
  Chile: 'South America',
};

export const COUNTRIES = Object.keys(COUNTRY_REGIONS);

/** Countries under the chosen regions; every country when no region is chosen. */
export const countriesFor = (regions) =>
  regions?.length ? COUNTRIES.filter((country) => regions.includes(COUNTRY_REGIONS[country])) : COUNTRIES;

export const CHANNELS = ['BnM', 'Ecom'];

export const CURRENCY = 'USD ($)';

/** "1000_Apparel, 2000_Outerwear +3" style summary for long selections. */
export const summarise = (values, all, shown = 2) => {
  if (!values?.length) return all;
  const head = values.slice(0, shown).join(', ');
  return values.length > shown ? `${head} +${values.length - shown} more` : head;
};
