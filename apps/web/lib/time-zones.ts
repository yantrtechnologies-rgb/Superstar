// Node lists a few places under their old names; people look for the current ones.
const currentNames: Record<string, string> = {
  'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Europe/Kiev': 'Europe/Kyiv',
};

/** Every time zone to choose from, always including the one in use. */
export function timeZoneOptions(current: string) {
  const zones = Intl.supportedValuesOf('timeZone').map((zone) => currentNames[zone] ?? zone);
  return [...new Set(['UTC', current, ...zones])].sort();
}
