/* =========================================================================
   KZN Surf — South Coast & Durban surf forecast
   No backend. Pulls free Open-Meteo marine + wind data and scores each break
   with an orientation-based rating engine you can tune by hand below.
   ========================================================================= */

/* -------------------------------------------------------------------------
   BREAK PROFILES
   `facing`  = compass bearing the beach looks out to sea (deg). Waves arriving
               from this bearing hit straight on. Offshore wind = facing+180.
   `bestSwell` (optional) = bearing the spot's best swell comes FROM, when that
               isn't straight onto the beach (e.g. Cape Town beaches face W but
               light up on SW groundswell). Defaults to `facing`.
   `offshore`  (optional) = bearing the cleanest wind comes FROM, when the local
               offshore isn't exactly facing+180 (e.g. the Cape southeaster).
   `minH/idealH/maxH` = swell height (m) thresholds: below min = too small,
               around ideal = sweet spot, above max = maxed-out/closing out.
   Edit these as you learn each spot — that's the whole point.
   ------------------------------------------------------------------------- */
const BASE_BREAKS = [
  { id: 'addington', name: 'Addington', region: 'Kwa-Zulu Natal', zone: 'Town', oceanEye: 'addington', camStatus: 'Online',
    lat: -29.8680, lon: 31.0450, facing: 95, minH: 0.5, idealH: 1.4, maxH: 2.8,
    note: 'Ocean Eye spot. Durban beachfront beach break; tune this profile after a few local checks.' },
  { id: 'ansteys', name: 'Ansteys Beach', region: 'Kwa-Zulu Natal', zone: 'Town',
    lat: -29.92697, lon: 31.01994, facing: 128, minH: 0.8, idealH: 1.7, maxH: 3.2,
    note: 'Forecast-only. Beach break on the Bluff with lefts and rights over sand and patches of reef, about 800 m up the beach from Cave Rock. Likes E/SE swell and NW wind. Works on all tides. Watch for rips and rocks.' },
  { id: 'batterybeach', name: 'Battery Beach', region: 'Kwa-Zulu Natal', zone: 'Town', oceanEye: 'battery-beach', camStatus: 'Online',
    lat: -29.8435, lon: 31.0376, facing: 100, minH: 0.6, idealH: 1.5, maxH: 3.0,
    note: 'Ocean Eye spot. Durban beachfront beach break; same wind pattern as the central beaches.' },
  { id: 'bayofplenty', name: 'Bay of Plenty', region: 'Kwa-Zulu Natal', zone: 'Town', oceanEye: 'bay-of-plenty', camStatus: 'Online',
    lat: -29.8490, lon: 31.0386, facing: 100, minH: 0.6, idealH: 1.6, maxH: 3.2,
    note: 'Ocean Eye spot. Holds a touch more size than North Beach. Likes clean W/NW wind.' },
  { id: 'bikebean', name: 'Bike & Bean', region: 'Kwa-Zulu Natal', zone: 'Town', oceanEye: 'bike-bean', camStatus: 'Online',
    lat: -29.8368, lon: 31.0397, facing: 100, minH: 0.5, idealH: 1.4, maxH: 2.8,
    note: 'Ocean Eye spot. Beachfront banks near the promenade; adjust facing if the cam shows a different bank angle.' },
  { id: 'caverock', name: 'Cave Rock', region: 'Kwa-Zulu Natal', zone: 'Town',
    lat: -29.93270, lon: 31.01494, facing: 125, bestSwell: 180, offshore: 305, minH: 1.4, idealH: 2.5, maxH: 4.6,
    note: 'Forecast-only. Heavy, hollow right-hander over a shallow reef on the Bluff, for experienced surfers only. Needs solid S/SW groundswell (starts around 1.5m, holds 4m+) and NW wind. Mid to high tide is best, on the push. Watch for rips and the rock.' },
  { id: 'goldenmile', name: 'Golden Mile', region: 'Kwa-Zulu Natal', zone: 'Town', oceanEye: 'golden-mile', camStatus: 'Online',
    lat: -29.8580, lon: 31.0445, facing: 98, minH: 0.5, idealH: 1.5, maxH: 3.0,
    note: 'Ocean Eye spot. Central Durban beach break with variable sandbanks.' },
  { id: 'newpier', name: 'New Pier', region: 'Kwa-Zulu Natal', zone: 'Town', oceanEye: 'new-pier', camStatus: 'Online',
    lat: -29.8536, lon: 31.0410, facing: 100, minH: 0.6, idealH: 1.7, maxH: 3.4,
    note: 'Ocean Eye spot. Pier-influenced beach break; tune banks as the sand changes.' },
  { id: 'northbeach', name: 'North Beach', region: 'Kwa-Zulu Natal', zone: 'Town', oceanEye: 'north-beach', camStatus: 'Online',
    lat: -29.8516, lon: 31.0400, facing: 100, minH: 0.6, idealH: 1.6, maxH: 3.2,
    note: 'Ocean Eye spot. Beachie. Best on a clean E/ESE swell with light W/NW. NE blows it out.' },
  { id: 'pyc', name: 'PYC', region: 'Kwa-Zulu Natal', zone: 'Town', oceanEye: 'pyc', camStatus: 'Online',
    lat: -29.8700, lon: 31.0465, facing: 95, minH: 0.5, idealH: 1.4, maxH: 2.8,
    note: 'Ocean Eye spot. Durban harbour-side beachfront sandbank; use the cam to tune the takeoff angle.' },
  { id: 'ushaka', name: 'Ushaka', region: 'Kwa-Zulu Natal', zone: 'Town', oceanEye: 'ushaka', camStatus: 'Online',
    lat: -29.8688, lon: 31.0492, facing: 95, minH: 0.5, idealH: 1.4, maxH: 2.8,
    note: 'Ocean Eye spot. Sheltered Durban beach break near the harbour entrance.' },
  { id: 'bogbay', name: 'Bog Bay', region: 'Kwa-Zulu Natal', zone: 'North Coast', oceanEye: 'bog-bay', camStatus: 'Online',
    lat: -29.6000, lon: 31.1700, facing: 115, minH: 0.7, idealH: 1.7, maxH: 3.2,
    note: 'Ocean Eye spot. North Coast beach/reef stretch; more exposed to E/SE swell.' },
  { id: 'lamercysouth', name: 'La Mercy South', region: 'Kwa-Zulu Natal', zone: 'North Coast', oceanEye: 'la-mercy-south', camStatus: 'Online',
    lat: -29.6415, lon: 31.1310, facing: 112, minH: 0.6, idealH: 1.6, maxH: 3.1,
    note: 'Ocean Eye spot. Exposed North Coast beach break; W/NW keeps it cleaner.' },
  { id: 'saltrock', name: 'Salt Rock', region: 'Kwa-Zulu Natal', zone: 'North Coast', oceanEye: 'salt-rock', camStatus: 'Online',
    lat: -29.5045, lon: 31.2340, facing: 115, minH: 0.7, idealH: 1.8, maxH: 3.5,
    note: 'Ocean Eye spot. North Coast beach/point setup with a bit more punch on longer-period swell.' },
  { id: 'sodwanabay', name: 'Sodwana Bay', region: 'Kwa-Zulu Natal', zone: 'North Coast', oceanEye: 'sodwana-bay', camStatus: 'Online',
    lat: -27.5420, lon: 32.6770, facing: 105, minH: 0.6, idealH: 1.6, maxH: 3.2,
    note: 'Ocean Eye spot. Far north KZN beach; exposed to Indian Ocean swell and wind.' },
  { id: 'surfersbay', name: 'Surfers Bay', region: 'Kwa-Zulu Natal', zone: 'North Coast', oceanEye: 'surfers-bay', camStatus: 'Online',
    lat: -29.5275, lon: 31.2250, facing: 115, minH: 0.6, idealH: 1.7, maxH: 3.2,
    note: 'Ocean Eye spot. North Coast beach setup; tune once you compare with the cam.' },
  { id: 'tinleybay', name: 'Tinley Bay', region: 'Kwa-Zulu Natal', zone: 'North Coast', oceanEye: 'tinley-bay', camStatus: 'Repair Scheduled',
    lat: -29.4510, lon: 31.2960, facing: 115, minH: 0.6, idealH: 1.7, maxH: 3.3,
    note: 'Ocean Eye spot. Marked repair scheduled on the Ocean Eye list when imported.' },
  { id: 'tinleyhighrocks', name: 'Tinley High Rocks', region: 'Kwa-Zulu Natal', zone: 'North Coast', oceanEye: 'tinley-high-rocks', camStatus: 'Repair Scheduled',
    lat: -29.4480, lon: 31.3000, facing: 115, minH: 0.7, idealH: 1.8, maxH: 3.4,
    note: 'Ocean Eye spot. Rockier Tinley section; marked repair scheduled on the Ocean Eye list when imported.' },
  { id: 'umdlotinorth', name: 'Umdloti North', region: 'Kwa-Zulu Natal', zone: 'North Coast', oceanEye: 'umdloti-north', camStatus: 'Online',
    lat: -29.6650, lon: 31.1215, facing: 112, minH: 0.6, idealH: 1.6, maxH: 3.1,
    note: 'Ocean Eye spot. Also appears as Umdloti Shop in some Ocean Eye navigation.' },
  { id: 'umdlotisouth', name: 'Umdloti South', region: 'Kwa-Zulu Natal', zone: 'North Coast', oceanEye: 'umdloti-south', camStatus: 'Online',
    lat: -29.6715, lon: 31.1200, facing: 112, minH: 0.6, idealH: 1.6, maxH: 3.1,
    note: 'Ocean Eye spot. Umdloti beach break; check banks after storms.' },
  { id: 'umhlangalaunch', name: 'Umhlanga Launch', region: 'Kwa-Zulu Natal', zone: 'North Coast', oceanEye: 'umhlanga-launch', camStatus: 'Online',
    lat: -29.7288, lon: 31.0885, facing: 110, minH: 0.6, idealH: 1.5, maxH: 3.0,
    note: 'Ocean Eye spot. North of Durban, picks up ESE swell with W/NW wind.' },
  { id: 'umhlanga', name: 'Umhlanga Main', region: 'Kwa-Zulu Natal', zone: 'North Coast', oceanEye: 'umhlanga-main', camStatus: 'Online',
    lat: -29.7280, lon: 31.0880, facing: 110, minH: 0.6, idealH: 1.5, maxH: 3.0,
    note: 'Ocean Eye spot. Picks up ESE swell. Sheltered from a bit of S wind by the point.' },
  { id: 'margate', name: 'Margate', region: 'Kwa-Zulu Natal', zone: 'South Coast', oceanEye: 'margate', camStatus: 'Online',
    lat: -30.8640, lon: 30.3700, facing: 125, minH: 0.7, idealH: 1.8, maxH: 3.4,
    note: 'Ocean Eye spot. South Coast beach break; W/NW is the cleaner wind.' },
  { id: 'salmonbay', name: 'Salmon Bay', region: 'Kwa-Zulu Natal', zone: 'South Coast', oceanEye: 'salmon-bay', camStatus: 'Online',
    lat: -29.5365, lon: 31.2160, facing: 115, minH: 0.6, idealH: 1.7, maxH: 3.2,
    note: 'Ocean Eye spot. Ballito-side beach setup; tune with local observation.' },
  { id: 'sanlameer', name: 'San Lameer', region: 'Kwa-Zulu Natal', zone: 'South Coast', oceanEye: 'san-lameer', camStatus: 'Online',
    lat: -30.9425, lon: 30.2920, facing: 125, minH: 0.7, idealH: 1.8, maxH: 3.4,
    note: 'Ocean Eye spot. Lower South Coast beach/reef mix.' },
  { id: 'scottburgh', name: 'Scottburgh', region: 'Kwa-Zulu Natal', zone: 'South Coast', oceanEye: 'scottburgh', camStatus: 'Online',
    lat: -30.2870, lon: 30.7560, facing: 130, minH: 0.7, idealH: 1.8, maxH: 3.5,
    note: 'Ocean Eye spot. Beach + rivermouth banks. SE groundswell, NW/W offshore.' },
  { id: 'ndesinganepoint', name: 'Ndesingane Point', region: 'Kwa-Zulu Natal', zone: 'South Coast',
    lat: -30.42818, lon: 30.67403, facing: 130, minH: 0.7, idealH: 1.8, maxH: 3.5,
    note: 'Forecast-only South Coast point near Bazley Beach; sometimes spelled Ndasingane. Tune against local checks.' },
  { id: 'thespot', name: 'The Spot', region: 'Kwa-Zulu Natal', zone: 'South Coast',
    lat: -30.53349, lon: 30.60782, facing: 125, bestSwell: 160, offshore: 290, minH: 1.0, idealH: 2.0, maxH: 3.8,
    note: 'Forecast-only. Long, hollow right-hand point at Mfazazana between Pennington and Hibberdene. Needs a decent S/SSE groundswell wrapping the point (starts around 1-1.5m, holds 3m+); W/NW wind is offshore. Sand over rock, works most tides. Rural, no shark nets.' },
  { id: 'umzumbe', name: 'Umzumbe', region: 'Kwa-Zulu Natal', zone: 'South Coast',
    lat: -30.62622, lon: 30.54667, facing: 112, bestSwell: 180, offshore: 280, minH: 0.8, idealH: 1.8, maxH: 3.2,
    note: 'Forecast-only. Hollow right-hand point over rock and sand, with beach break peaks alongside. Likes S/SW groundswell and W wind. Low to mid tide is best. Watch for rocks near the takeoff and a strong sweep along the point.' },
  { id: 'southbroom', name: 'Southbroom', region: 'Kwa-Zulu Natal', zone: 'South Coast', oceanEye: 'southbroom', camStatus: 'Online',
    lat: -30.9200, lon: 30.3230, facing: 125, minH: 0.7, idealH: 1.8, maxH: 3.4,
    note: 'Ocean Eye spot. Lower South Coast setup; more exposed to SE swell.' },
  { id: 'tiffanys', name: 'Tiffanys', region: 'Kwa-Zulu Natal', zone: 'South Coast', oceanEye: 'tiffanys', camStatus: 'Online',
    lat: -30.8310, lon: 30.3930, facing: 125, minH: 0.7, idealH: 1.8, maxH: 3.4,
    note: 'Ocean Eye spot. South Coast beach setup; use bank drawing for local peaks.' },
  { id: 'umkomaas', name: 'Umkomaas', region: 'Kwa-Zulu Natal', zone: 'South Coast', oceanEye: 'umkomaas', camStatus: 'Online',
    lat: -30.2065, lon: 30.8000, facing: 128, minH: 0.7, idealH: 1.8, maxH: 3.5,
    note: 'Ocean Eye spot. South of Durban, SE swell and W/NW wind are the useful pattern.' },
  { id: 'gonubie', name: 'Gonubie', region: 'Eastern Cape', zone: 'East London', oceanEye: 'gonubie', camStatus: 'Online',
    lat: -32.9390, lon: 28.0210, facing: 145, minH: 0.8, idealH: 2.0, maxH: 4.0,
    note: 'Ocean Eye spot. Eastern Cape point/beach area; longer-period S/SE swell usually has more energy.' },
  { id: 'coffeebay', name: 'Coffee Bay', region: 'Eastern Cape', zone: 'Wild Coast',
    lat: -31.9880, lon: 29.1530, facing: 140, minH: 0.7, idealH: 1.6, maxH: 3.2,
    note: 'Forecast-only. Wild Coast bay with a beach break and a right off the southern point. S/SE swell, W/NW offshore. Tune against local checks.' },
  { id: 'lwandilepoint', name: 'Lwandile Point', region: 'Eastern Cape', zone: 'Wild Coast',
    lat: -31.8950, lon: 29.2600, facing: 130, minH: 0.8, idealH: 1.8, maxH: 3.5,
    note: 'Forecast-only. Quiet Wild Coast right-hand point between Mdumbi and Presley Bay. S/SW groundswell with W/NW wind is the pattern; profile is approximate, tune it after a few sessions.' },
  { id: 'mdumbipoint', name: 'Mdumbi Point', region: 'Eastern Cape', zone: 'Wild Coast',
    lat: -31.9360, lon: 29.2200, facing: 125, minH: 0.8, idealH: 1.8, maxH: 3.5,
    note: 'Forecast-only. Long Wild Coast right-hand point; S/SW groundswell wraps around the headland and peels down the sand. W/NW is offshore and the point takes some edge off the SW.' },
  { id: 'wildlubanzipoint', name: 'Wild Lubanzi Point', region: 'Eastern Cape', zone: 'Wild Coast',
    lat: -32.0700, lon: 29.0880, facing: 135, minH: 0.8, idealH: 1.8, maxH: 3.5,
    note: 'Forecast-only. Remote Wild Coast right point near Hole in the Wall. S/SW groundswell with W/NW wind is the pattern; profile is approximate, tune it after a few sessions.' },
  { id: 'jeffreysbay', name: 'Jeffreys Bay', region: 'Garden Route', zone: 'Garden Route & Eastern Cape', oceanEye: 'jeffreys-bay', camStatus: 'Online',
    lat: -34.0330, lon: 24.9250, facing: 150, minH: 0.8, idealH: 2.2, maxH: 4.5,
    note: 'Ocean Eye spot. Point setup; south/southwest swell with clean offshore wind is the classic pattern.' },
  { id: 'plettenbergbay', name: 'Plettenberg Bay', region: 'Garden Route', zone: 'Garden Route & Eastern Cape', oceanEye: 'plettenberg-bay', camStatus: 'Online',
    lat: -34.0570, lon: 23.3790, facing: 155, minH: 0.6, idealH: 1.6, maxH: 3.2,
    note: 'Ocean Eye spot. Bay beach setup; tune bank angle against the cam.' },
  { id: 'robbergbeach', name: 'Robberg Beach', region: 'Garden Route', zone: 'Garden Route & Eastern Cape', oceanEye: 'robberg-beach', camStatus: 'Online',
    lat: -34.0825, lon: 23.3735, facing: 165, minH: 0.7, idealH: 1.8, maxH: 3.4,
    note: 'Ocean Eye spot. Exposed Garden Route beach break.' },
  { id: 'stfrancisbay', name: 'St Francis Bay', region: 'Garden Route', zone: 'Garden Route & Eastern Cape',
    lat: -34.1995, lon: 24.8470, facing: 140, minH: 1.0, idealH: 2.4, maxH: 4.5,
    note: 'Forecast-only. Bruce’s Beauties at Cape St Francis — right-hand point that needs a solid S/SW groundswell to wrap around the cape. W/NW is the offshore. Rarely lines up, so the size floor is set high on purpose.' },
  { id: 'stilbaai', name: 'Stilbaai', region: 'Garden Route', zone: 'Garden Route & Eastern Cape', oceanEye: 'stilbaai', camStatus: 'Online',
    lat: -34.3740, lon: 21.4210, facing: 175, minH: 0.7, idealH: 1.8, maxH: 3.6,
    note: 'Ocean Eye spot. South Coast/Garden Route exposure; benefits from clean northerly winds.' },
  { id: 'witsandbreede', name: 'Witsand - Breede', region: 'Garden Route', zone: 'Garden Route & Eastern Cape', oceanEye: 'witsand-breede', camStatus: 'Online',
    lat: -34.3970, lon: 20.8450, facing: 175, minH: 0.6, idealH: 1.7, maxH: 3.4,
    note: 'Ocean Eye spot. Breede River mouth area; banks and tide can matter a lot.' },
  { id: 'bigbay', name: 'Big Bay', region: 'Western Cape', zone: 'West Coast', oceanEye: 'big-bay', camStatus: 'Online',
    lat: -33.7920, lon: 18.4550, facing: 255, minH: 0.7, idealH: 1.8, maxH: 3.6,
    note: 'Ocean Eye spot. West Coast beach break; offshore is easterly to southeasterly.' },
  { id: 'campsbay', name: 'Camps Bay', region: 'Western Cape', zone: 'Atlantic Seaboard & Peninsula', oceanEye: 'camps-bay', camStatus: 'Online',
    lat: -33.9510, lon: 18.3780, facing: 260, minH: 0.8, idealH: 1.8, maxH: 3.2,
    note: 'Ocean Eye spot. Atlantic beach break; exposed to W/SW swell and wind.' },
  { id: 'clifton4th', name: 'Clifton 4th', region: 'Western Cape', zone: 'Atlantic Seaboard & Peninsula', oceanEye: 'clifton-4th', camStatus: 'Online',
    lat: -33.9385, lon: 18.3750, facing: 260, minH: 0.6, idealH: 1.4, maxH: 2.8,
    note: 'Ocean Eye spot. Sheltered Atlantic beach; often smaller than the open west-facing beaches.' },
  { id: 'elandsbay', name: 'Elands Bay', region: 'Western Cape', zone: 'West Coast',
    lat: -32.3110, lon: 18.3280, facing: 260, minH: 0.8, idealH: 2.0, maxH: 4.5,
    note: 'Forecast-only. Long left point off Baboon Point; SW groundswell wraps in and peels. E/SE is offshore — it handles the howling southeaster better than the open beaches. Holds size well.' },
  { id: 'glenbeach', name: 'Glen Beach', region: 'Western Cape', zone: 'Atlantic Seaboard & Peninsula',
    lat: -33.9469, lon: 18.3781, facing: 270, bestSwell: 230, offshore: 100, minH: 0.8, idealH: 1.8, maxH: 3.2,
    note: 'Forecast-only. Small W-facing cove tucked behind the rocks at the north end of Camps Bay; mostly wedgy rights. Best on SW groundswell with an E wind; the southeaster is cross-off and the rocks give some shelter. Banks shift with the seasons.' },
  { id: 'houtbay', name: 'Hout Bay', region: 'Western Cape', zone: 'Atlantic Seaboard & Peninsula', oceanEye: 'hout-bay', camStatus: 'Online',
    lat: -34.0470, lon: 18.3480, facing: 205, minH: 0.8, idealH: 2.0, maxH: 4.0,
    note: 'Ocean Eye spot. Bay setup with strong local wind effects.' },
  { id: 'kitebeach', name: 'Kite Beach', region: 'Western Cape', zone: 'West Coast', oceanEye: 'kite-beach', camStatus: 'Online',
    lat: -33.8150, lon: 18.4770, facing: 255, minH: 0.7, idealH: 1.8, maxH: 3.6,
    note: 'Ocean Eye spot. West Coast beach near Blouberg; wind-sensitive.' },
  { id: 'llandudno', name: 'Llandudno', region: 'Western Cape', zone: 'Atlantic Seaboard & Peninsula', oceanEye: 'llandudno', camStatus: 'Online',
    lat: -34.0066, lon: 18.3400, facing: 280, bestSwell: 235, offshore: 115, minH: 1.0, idealH: 2.0, maxH: 3.5,
    note: 'Ocean Eye spot. Heavy, hollow WNW-facing beach break with three peaks; the right off the rocks (the Gat) wedges into a thick barrel. Best on SW/WSW groundswell with the E/SE (southeaster) offshore. Starts working around 1-1.5m, fickle and closes out when big.' },
  { id: 'longbeach', name: 'Long Beach', region: 'Western Cape', zone: 'Atlantic Seaboard & Peninsula', oceanEye: 'long-beach', camStatus: 'Online',
    lat: -34.1370, lon: 18.3290, facing: 245, minH: 0.7, idealH: 1.8, maxH: 3.6,
    note: 'Ocean Eye spot. Kommetjie area beach break with Atlantic swell exposure.' },
  { id: 'melkbos', name: 'Melkbos', region: 'Western Cape', zone: 'West Coast', oceanEye: 'melkbos', camStatus: 'Online',
    lat: -33.7270, lon: 18.4430, facing: 255, minH: 0.7, idealH: 1.8, maxH: 3.6,
    note: 'Ocean Eye spot. West Coast beach/reef stretch; easterly winds clean it up.' },
  { id: 'muizenberg', name: 'Muizenberg', region: 'Western Cape', zone: 'False Bay', oceanEye: 'muizenberg', camStatus: 'Online',
    lat: -34.1080, lon: 18.4700, facing: 145, minH: 0.4, idealH: 1.2, maxH: 2.6,
    note: 'Ocean Eye spot. False Bay beach break; generally softer and more beginner-friendly.' },
  { id: 'noordhoek', name: 'Noordhoek', region: 'Western Cape', zone: 'Atlantic Seaboard & Peninsula', oceanEye: 'noordhoek', camStatus: 'Online',
    lat: -34.1020, lon: 18.3570, facing: 245, minH: 0.8, idealH: 2.0, maxH: 4.0,
    note: 'Ocean Eye spot. Exposed Atlantic beach; more power on W/SW swell.' },
  { id: 'seapoint', name: 'Sea Point', region: 'Western Cape', zone: 'Atlantic Seaboard & Peninsula', oceanEye: 'sea-point', camStatus: 'Online',
    lat: -33.9180, lon: 18.3850, facing: 275, minH: 0.8, idealH: 1.8, maxH: 3.5,
    note: 'Ocean Eye spot. Atlantic seaboard reef/shorebreak area; needs local tuning.' },
  { id: 'strand', name: 'Strand', region: 'Western Cape', zone: 'False Bay', oceanEye: 'strand', camStatus: 'Online',
    lat: -34.1140, lon: 18.8270, facing: 185, minH: 0.5, idealH: 1.4, maxH: 3.0,
    note: 'Ocean Eye spot. False Bay beach break; often smaller and cleaner in different wind than the Atlantic.' },
  { id: 'sunsetbeach', name: 'Sunset Beach', region: 'Western Cape', zone: 'West Coast', oceanEye: 'sunset-beach', camStatus: 'Online',
    lat: -33.8560, lon: 18.4910, facing: 255, minH: 0.7, idealH: 1.8, maxH: 3.6,
    note: 'Ocean Eye spot. West Coast beach break; exposed and wind-sensitive.' },
  { id: 'pajezanzibar', name: 'Paje - Zanzibar', region: 'International', zone: 'Mozambique', oceanEye: 'paje-zanzibar', camStatus: 'Online',
    lat: -6.2670, lon: 39.5350, facing: 105, minH: 0.4, idealH: 1.1, maxH: 2.5,
    note: 'Ocean Eye international spot. Forecast profile is approximate; tune after comparing with the cam.' },
  { id: 'pontadoouro', name: 'Ponta Do Ouro', region: 'International', zone: 'Mozambique', oceanEye: 'ponta-do-ouro', camStatus: 'Online',
    lat: -26.8450, lon: 32.8900, facing: 105, minH: 0.6, idealH: 1.6, maxH: 3.2,
    note: 'Ocean Eye international spot. Mozambique point/beach exposure with Indian Ocean swell.' },
];

const CUSTOM_SPOTS_KEY = 'kznsurf-custom-spots';
let CUSTOM_SPOTS = [];
let BREAKS;

/* Rating weights — wind dominates on this coast (the NE ruins everything). */
const WEIGHTS = { wind: 0.40, size: 0.25, period: 0.20, dir: 0.15 };

/* ------------------------------- helpers -------------------------------- */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, fallback = 0) => Number.isFinite(+v) ? +v : fallback;
const uid = prefix => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));

/* smallest angle between two bearings, 0..180 */
function angleDiff(a, b) {
  let d = Math.abs(((a - b) % 360 + 360) % 360);
  return d > 180 ? 360 - d : d;
}

function compass(deg) {
  const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return dirs[Math.round(((deg % 360) / 22.5)) % 16];
}

function bearingFromDelta(dx, dy) {
  return normalizeBearing(Math.atan2(dx, -dy) * 180 / Math.PI);
}

function facingFromBankLine(lineBearing, fallbackFacing) {
  const a = normalizeBearing(lineBearing + 90);
  const b = normalizeBearing(lineBearing + 270);
  return angleDiff(a, fallbackFacing) <= angleDiff(b, fallbackFacing) ? a : b;
}

function normalizeBearing(v) {
  return ((num(v, 0) % 360) + 360) % 360;
}

function normalizeBank(bank, spot, n = 1) {
  return {
    id: bank.id || uid('bank'),
    name: String(bank.name || `Bank ${n}`).trim(),
    facing: normalizeBearing(bank.facing ?? spot.facing),
    minH: Math.max(0.1, num(bank.minH, spot.minH)),
    idealH: Math.max(0.2, num(bank.idealH, spot.idealH)),
    maxH: Math.max(0.3, num(bank.maxH, spot.maxH)),
    peel: bank.peel || 'left-right',
    tide: bank.tide || 'any',
    active: bank.active !== false,
  };
}

function normalizeSpot(spot) {
  const clean = {
    id: spot.id || uid('spot'),
    custom: !!spot.custom,
    isUserSpot: !!spot.isUserSpot,
    name: String(spot.name || 'New spot').trim(),
    region: String(spot.region || 'Custom').trim(),
    zone: String(spot.zone || '').trim(),
    oceanEye: spot.oceanEye || '',
    breakType: spot.breakType || inferBreakType(spot.note),
    lat: num(spot.lat),
    lon: num(spot.lon),
    facing: normalizeBearing(spot.facing),
    bestSwell: spot.bestSwell == null ? null : normalizeBearing(spot.bestSwell),
    offshore: spot.offshore == null ? null : normalizeBearing(spot.offshore),
    minH: Math.max(0.1, num(spot.minH, 0.6)),
    idealH: Math.max(0.2, num(spot.idealH, 1.5)),
    maxH: Math.max(0.3, num(spot.maxH, 3.0)),
    note: String(spot.note || '').trim(),
  };
  clean.banks = Array.isArray(spot.banks)
    ? spot.banks.map((bank, i) => normalizeBank(bank, clean, i + 1))
    : [];
  return clean;
}

function loadCustomSpots() {
  try {
    return (JSON.parse(localStorage.getItem(CUSTOM_SPOTS_KEY)) || []).map(s => normalizeSpot({ ...s, custom: true }));
  } catch (e) {
    return [];
  }
}

function saveCustomSpots() {
  CUSTOM_SPOTS = CUSTOM_SPOTS.map(s => normalizeSpot({ ...s, custom: true }));
  try { localStorage.setItem(CUSTOM_SPOTS_KEY, JSON.stringify(CUSTOM_SPOTS)); } catch (e) {}
}

function buildBreakList() {
  const byId = new Map(BASE_BREAKS.map(s => [s.id, normalizeSpot({ ...s, custom: false, isUserSpot: false })]));
  CUSTOM_SPOTS.forEach(saved => {
    const base = byId.get(saved.id);
    if (base) {
      byId.set(saved.id, normalizeSpot({ ...base, ...saved, zone: saved.zone || base.zone, custom: false, isUserSpot: false }));
    } else {
      byId.set(saved.id, normalizeSpot({ ...saved, custom: true, isUserSpot: true }));
    }
  });
  return [...byId.values()];
}

function rebuildBreaks() {
  BREAKS = buildBreakList();
  syncPrefsWithBreaks();
}

function getStoredSpot(id) {
  return CUSTOM_SPOTS.find(s => s.id === id);
}

function updateStoredSpot(id, fn) {
  const i = CUSTOM_SPOTS.findIndex(s => s.id === id);
  if (i >= 0) {
    CUSTOM_SPOTS[i] = normalizeSpot(fn({ ...CUSTOM_SPOTS[i] }));
  } else {
    const base = BASE_BREAKS.find(s => s.id === id);
    if (!base) return;
    CUSTOM_SPOTS.push(normalizeSpot(fn({ ...base, id, custom: true })));
  }
  saveCustomSpots();
  rebuildBreaks();
}

function deleteCustomSpot(id) {
  CUSTOM_SPOTS = CUSTOM_SPOTS.filter(s => s.id !== id);
  saveCustomSpots();
  rebuildBreaks();
}

function mapUrl(b) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.lat},${b.lon}`)}`;
}

CUSTOM_SPOTS = loadCustomSpots();
BREAKS = buildBreakList();

/* ----------------------------- rating engine ---------------------------- */

/* Bearing the cleanest (offshore) wind blows FROM for this spot/bank. */
function offshoreOf(p) {
  return p.offshore == null ? (p.facing + 180) % 360 : p.offshore;
}

/* Bearing the spot's best swell arrives FROM. */
function bestSwellOf(p) {
  return p.bestSwell == null ? p.facing : p.bestSwell;
}
/* Each returns 0..10. Kept separate + transparent so you can see WHY. */

function windQuality(windDir, windSpeed, offshore) {
  const off = angleDiff(windDir, offshore);          // 0 = pure offshore
  let score;
  if (off <= 50) score = 10 - off / 50 * 1.5;
  else if (off <= 75) score = 8.5 - (off - 50) / 25 * 1.5;
  else if (off <= 105) score = 7 - (off - 75) / 30 * 1.5;
  else if (off <= 130) score = 5.5 - (off - 105) / 25 * 2;
  else score = clamp(3.5 - (off - 130) / 50 * 2, 1.5, 3.5);

  if (windSpeed < 5) score += 0.4;                    // light helps, but direction still matters
  else if (windSpeed < 12) score += 0.1;
  else if (windSpeed > 18) score -= (windSpeed - 18) * 0.12;
  if (off > 105) score = Math.min(score, windSpeed < 8 ? 5.2 : 4.2);
  return clamp(score, 0, 10);
}

function sizeQuality(h, b) {
  if (h < b.minH) return clamp((h / b.minH) * 4, 0, 4);
  if (h <= b.idealH) return 4 + (h - b.minH) / (b.idealH - b.minH) * 6; // 4 -> 10
  if (h <= b.maxH)   return 10 - (h - b.idealH) / (b.maxH - b.idealH) * 5; // 10 -> 5
  return clamp(5 - (h - b.maxH) * 2, 0, 5);            // oversized / closing out
}

function dirQuality(swellDir, bestSwell) {
  const off = angleDiff(swellDir, bestSwell);         // 0 = the spot's best swell angle
  if (off <= 45) return 10 - off / 45 * 1.5;          // 10 -> 8.5
  if (off <= 90) return 8.5 - (off - 45) / 45 * 3;    // 8.5 -> 5.5
  return clamp(5.5 - (off - 90) / 45 * 3, 1, 5.5);    // refraction/wrap energy
}

function periodQuality(p) {
  if (p < 6)  return clamp(p, 0, 4);                  // weak windswell
  if (p < 9)  return 4 + (p - 6) / 3 * 3;             // 4 -> 7
  if (p < 13) return 7 + (p - 9) / 4 * 3;             // 7 -> 10
  return 10;                                          // long groundswell
}

/* Combine into a single 0..10 score + the reason it's that score. */
function rate(b, m) {
  // m = { swellH, swellDir, swellPer, windDir, windSpd, gust }
  const wind   = windQuality(m.windDir, m.windSpd, offshoreOf(b));
  const size   = sizeQuality(m.swellH, b);
  const period = periodQuality(m.swellPer);
  const dir    = dirQuality(m.swellDir, bestSwellOf(b));

  let score = wind * WEIGHTS.wind + size * WEIGHTS.size
            + period * WEIGHTS.period + dir * WEIGHTS.dir;

  // WIND GATE: a clean offshore should win even over a bigger onshore day. Cap the
  // ceiling by wind quality so blown-out / onshore hours can't read as "Good", no
  // matter how good the swell is. (wind 10 → cap 10; wind 3 ≈ cap 5.5 = Fair.)
  score = Math.min(score, 3.5 + wind * 0.65);

  // Gate: if it's below rideable size, nothing else matters much.
  if (m.swellH < b.minH) score *= clamp(m.swellH / b.minH, 0, 1);

  return { score: clamp(score, 0, 10), parts: { wind, size, period, dir } };
}

function activeBanks(b) {
  return [];
}

function scoreProfiles(b, m) {
  const banks = activeBanks(b);
  const profiles = banks.length ? banks.map(bank => ({ ...b, ...bank, bank })) : [b];
  return profiles.map(profile => {
    const r = rate(profile, m);
    return { profile, bank: profile.bank || null, score: r.score, parts: r.parts };
  });
}

function bestProfileScore(b, m) {
  return scoreProfiles(b, m).sort((a, z) => z.score - a.score)[0];
}

function profileForHour(b, h) {
  return h?.bank ? { ...b, ...h.bank, bank: h.bank } : b;
}

function band(score) {
  if (score < 2)   return { label: 'Flat',  cls: 'flat'  };
  if (score < 4)   return { label: 'Poor',  cls: 'poor'  };
  if (score < 5.5) return { label: 'Fair',  cls: 'fair'  };
  if (score < 7)   return { label: 'Fair–Good', cls: 'okgood' };
  if (score < 8.5) return { label: 'Good',  cls: 'good'  };
  return { label: 'Epic', cls: 'epic' };
}

/* =========================================================================
   COMPONENT READOUTS — instead of one mystery number, describe each axis the
   way a surfer actually reads it. Each returns { text, cls } where cls is
   good | avg | poor (or a szN size class). Tune the wording/thresholds freely.
   ========================================================================= */

/* Swell size in BODY HEIGHTS, not metres.
   Period-aware: a long-period swell throws a taller face than the same height of
   short windswell, so we estimate a breaking FACE height before labelling.
   Calibrated to "≈1.2 m at 9 s feels chest-to-shoulder". Tune PERIOD_GAIN and
   the threshold table to your breaks. */
function faceHeight(h, p) {
  // shoaling-ish gain: ~0.9 at 6 s rising to ~1.5 at 14 s+
  const gain = clamp(0.9 + (p - 6) * 0.075, 0.85, 1.5);
  return h * gain;
}
function sizeLabel(h, p) {
  const f = faceHeight(h, p);              // estimated wave-face height (m)
  const t = [
    [0.35, 'Flat',             'sz0'],
    [0.65, 'Knee high',        'sz1'],
    [1.00, 'Waist high',       'sz2'],
    [1.40, 'Chest high',       'sz3'],
    [1.70, 'Shoulder high',    'sz4'],
    [2.10, 'Head high',        'sz5'],
    [3.00, 'Overhead (1.5×)',  'sz6'],
    [Infinity, 'Double overhead+', 'sz7'],
  ];
  for (const [max, text, cls] of t) if (f < max) return { text, cls };
}

/* Wind DIRECTION quality relative to the beach (offshore = clean groomer). */
function windDirComp(windDir, offshore) {
  const off = angleDiff(windDir, offshore); // 0 = pure offshore
  let text, cls;
  if (off < 50)       { text = 'Offshore';    cls = 'good'; }
  else if (off < 75)  { text = 'Cross-off';   cls = 'good'; }
  else if (off < 105) { text = 'Cross-shore'; cls = 'avg';  }
  else if (off < 130) { text = 'Cross-on';    cls = 'poor'; }
  else                { text = 'Onshore';     cls = 'poor'; }
  return { text, cls };
}

/* Wind STRENGTH as its own axis. */
function windSpeedComp(windSpeed) {
  let text, cls;
  if (windSpeed < 8)       { text = 'Light';    cls = 'good'; }
  else if (windSpeed < 18) { text = 'Moderate'; cls = 'avg';  }
  else if (windSpeed < 28) { text = 'Strong';   cls = 'poor'; }
  else                     { text = 'Howling';  cls = 'poor'; }
  return { text: `${text} · ${Math.round(windSpeed)}km/h`, cls };
}

/* Swell DIRECTION → will it PEEL or CLOSE OUT?
   Calibrated to: these beach breaks mostly CLOSE OUT on a straight E/SE swell —
   they need some angle to peel. So square-on swell reads poor unless it's long
   enough period to at least be punchy. */
function peelComp(swellDir, swellPer, facing) {
  const off = angleDiff(swellDir, facing);   // 0 = straight onto the beach
  if (off < 20) {                            // square-on — banks shut down
    return swellPer >= 12
      ? { text: 'Square & punchy', cls: 'avg' }
      : { text: 'Closing out',     cls: 'poor' };
  }
  if (off <= 55 && swellPer >= 8) return { text: 'Peeling lines',  cls: 'good' };
  if (off > 75)                   return { text: 'Walling / weak',  cls: 'avg' };
  if (swellPer >= 9)              return { text: 'Mostly peeling',  cls: 'good' };
  return { text: 'Shifty peaks',  cls: 'avg' };
}

/* CLEANNESS — glassy vs choppy, from wind + how much wind-chop rides the swell.
   waveH-swellH approximates the local wind-sea sitting on top of the groundswell. */
function cleanComp(windDir, windSpeed, offshore, waveH, swellH) {
  const off = angleDiff(windDir, offshore);
  const windSea = Math.max(0, waveH - swellH);
  if (windSpeed < 6)                                   return { text: 'Glassy', cls: 'good' };
  if (off < 60 && windSpeed < 12 && windSea < 0.4)     return { text: 'Clean',  cls: 'good' };
  if (off > 110 || windSpeed > 22 || windSea > 0.8)    return { text: 'Choppy & messy', cls: 'poor' };
  return { text: 'Some texture', cls: 'avg' };
}

/* SPACING between waves, from period — even corduroy lines vs shifty slop. */
function spacingComp(period) {
  const swellPer = Math.round(period);        // go by the seconds shown beside the words
  if (swellPer >= 12) return { text: 'Long, even lines', cls: 'good' };
  if (swellPer >= 9)  return { text: 'Decent spacing',   cls: 'good' };
  if (swellPer >= 7)  return { text: 'Short & shifty',   cls: 'avg'  };
  return { text: 'Close & choppy', cls: 'poor' };
}

/* Bundle all readouts for one hour at one break. */
function components(b, h) {
  const p = profileForHour(b, h);
  return {
    size:    sizeLabel(h.swellH, h.swellPer),
    windDir: windDirComp(h.windDir, offshoreOf(p)),
    windSpd: windSpeedComp(h.windSpd),
    peel:    peelComp(h.swellDir, h.swellPer, p.facing),
    clean:   cleanComp(h.windDir, h.windSpd, offshoreOf(p), h.waveH, h.swellH),
    spacing: spacingComp(h.swellPer),
  };
}

/* Numeric factor scores for the overlap graph. Each axis is 0..10 so it can be
   plotted on the same rating scale, and the aligned score powers the text callout. */
function windDirectionScore(windDir, offshore) {
  const off = angleDiff(windDir, offshore);
  if (off <= 50)  return 10 - off / 50 * 1.5;          // offshore -> cross-off
  if (off <= 75)  return 8.5 - (off - 50) / 25 * 1.5;  // cross-off -> usable
  if (off <= 105) return 7 - (off - 75) / 30 * 1.5;    // cross-shore
  if (off <= 130) return 5.5 - (off - 105) / 25 * 2;   // cross-on
  return clamp(3.5 - (off - 130) / 50 * 3.5, 0, 3.5);  // onshore
}

function windSpeedScore(windSpeed) {
  if (windSpeed < 8)  return 10;
  if (windSpeed < 18) return 10 - (windSpeed - 8) / 10 * 3;
  if (windSpeed < 28) return 7 - (windSpeed - 18) / 10 * 4.5;
  return clamp(2.5 - (windSpeed - 28) * 0.12, 0, 2.5);
}

function peelScore(swellDir, swellPer, facing) {
  const off = angleDiff(swellDir, facing);
  if (off < 20) return swellPer >= 12 ? 5.8 : 2.4;
  if (off <= 55) return clamp(7 + (swellPer - 8) * 0.45, 7, 10);
  if (off > 75) return clamp(5 - (off - 75) * 0.04 + (swellPer - 9) * 0.15, 3.5, 5.5);
  return swellPer >= 9 ? 7.5 : 5.5;
}

function cleanScore(windDir, windSpeed, offshore, waveH, swellH) {
  const off = angleDiff(windDir, offshore);
  const windSea = Math.max(0, waveH - swellH);
  let score = 9.5;
  score -= clamp((windSpeed - 4) * 0.18, 0, 4);
  score -= clamp(windSea * 2.2, 0, 3);
  if (off > 60) score -= clamp((off - 60) / 80 * 4, 0, 4);
  if (off < 50 && windSpeed < 12) score += 1;
  return clamp(score, 0, 10);
}

function spacingScore(swellPer) {
  if (swellPer < 6)  return clamp(swellPer, 0, 4);
  if (swellPer < 9)  return 4 + (swellPer - 6) / 3 * 3;
  if (swellPer < 12) return 7 + (swellPer - 9) / 3 * 2;
  return 10;
}

function factorScores(b, h) {
  const p = profileForHour(b, h);
  const scores = {
    wind:    windDirectionScore(h.windDir, offshoreOf(p)),
    speed:   windSpeedScore(h.windSpd),
    swell:   peelScore(h.swellDir, h.swellPer, p.facing),
    surface: cleanScore(h.windDir, h.windSpd, offshoreOf(p), h.waveH, h.swellH),
    spacing: spacingScore(h.swellPer),
    size:    sizeQuality(h.swellH, p),
  };
  scores.aligned = Math.min(scores.wind, scores.speed, scores.swell,
    scores.surface, scores.spacing, scores.size);
  return scores;
}


/* ------------------------------- data fetch ----------------------------- */
const API_MARINE = 'https://marine-api.open-meteo.com/v1/marine';
const API_WIND   = 'https://api.open-meteo.com/v1/forecast';
const TZ = 'Africa/Johannesburg';
const FORECAST_DAYS = 14;   // Open-Meteo serves marine + wind out to 16; 14 keeps
                            // a useful 2-week view. Multi-model consensus thins
                            // out past ~7–10 days, so confidence drops gracefully.

/* MULTI-MODEL CONSENSUS — instead of trusting one model, we pull swell from a
   second wave model and wind from a few weather models, average them,
   and read the spread as a confidence signal. The single best_match request is
   still fetched separately as the baseline + tide/SST, so if these extra calls
   ever fail the app falls straight back to today's behaviour. */
// Verified valid against the live Open-Meteo API for this coastline.
// Waves: NCEP GFS-Wave, next to the baseline (Météo-France here). Both list each swell
// apart; ECMWF WAM and DWD GWAM only give one blended figure, which can't be matched up.
// Wind: ECMWF IFS, GFS, ICON.
const WAVE_MODEL = 'ncep_gfswave025';
const WIND_MODELS = ['ecmwf_ifs025', 'gfs_global', 'icon_global'];

const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

// Circular mean for compass bearings (so 350° and 10° average to 0°, not 180°).
function circMeanDeg(a) {
  if (!a.length) return null;
  let sx = 0, sy = 0;
  for (const d of a) { const r = d * Math.PI / 180; sx += Math.cos(r); sy += Math.sin(r); }
  return ((Math.atan2(sy, sx) * 180 / Math.PI) % 360 + 360) % 360;
}

// Pull one variable across all requested models at hour-index k (Open-Meteo
// suffixes each variable with the model id when models= is set).
function modelValues(hourly, base, models, k) {
  const out = [];
  for (const mdl of models) {
    const v = hourly?.[`${base}_${mdl}`]?.[k];
    if (typeof v === 'number' && isFinite(v)) out.push(v);
  }
  return out;
}

// Confidence = how tightly the models agree on swell height (the axis surfers
// care about most). Relative spread → High / Medium / Low. Thresholds tunable.
function swellConfidence(heights) {
  if (heights.length < 2) return { label: '—', cls: 'conf-unknown', n: heights.length };
  const m = mean(heights);
  const rel = m > 0 ? (Math.max(...heights) - Math.min(...heights)) / m : 0;
  if (rel <= 0.25) return { label: 'High',   cls: 'conf-high', n: heights.length };
  if (rel <= 0.50) return { label: 'Medium', cls: 'conf-med',  n: heights.length };
  return { label: 'Low', cls: 'conf-low', n: heights.length };
}

/* ------------------------- following each swell -------------------------- */

/* Several swells usually share the sea. A wave model lists them biggest first, hour
   by hour, so when two are close in size they swap places in the list while nothing
   changes in the water. So each swell is matched to itself from one step to the next,
   and between models, by its direction and period, and only then averaged. */
const SWELL_SLOTS = ['swell', 'secondary_swell', 'tertiary_swell', 'wind'];
const SAME_SWELL = { turn: 30, stretch: 1.3 };     // most a swell may differ by: degrees, and ratio of periods
const SWELL_STEP = 3, SWELL_GAP = 2;               // hours between steps; steps a swell may go missing for

// What one model has in the water at hour k.
function swellParts(hourly, k) {
  const at = (slot, what) => hourly?.[`${slot}_wave_${what}`]?.[k];
  return SWELL_SLOTS.map(slot => ({ h: at(slot, 'height'), dir: at(slot, 'direction'), per: at(slot, 'period'), wind: slot === 'wind' ? 1 : 0 }))
    .filter(p => p.h >= 0.1 && p.per > 0 && p.dir != null);
}

/* times: local ISO hours. models: one function per model giving its parts at hour k.
   Returns the swells for every hour: [[{ id, h, dir, per }]], the main one first.
   Waves the local wind is still pushing count only as far as the models call them swell. */
function followSwells(times, models, utcOffsetHours = 2) {
  // The models give most swells every 3 hours (UTC) and the service fills in between,
  // which invents directions halfway between two swells. Use only the real steps.
  const steps = times.map((_, k) => k).filter(k => (+times[k].slice(11, 13) - utcOffsetHours + 24) % SWELL_STEP === 0);
  const tracks = [];
  steps.forEach((k, s) => {
    const seen = models.map(parts => parts(k));
    const live = tracks.filter(t => s - t.last <= SWELL_GAP + 1);
    for (const parts of seen) {
      const pairs = [];
      for (const t of live) for (const p of parts) {
        const turn = angleDiff(t.dir, p.dir) / SAME_SWELL.turn;
        const stretch = Math.abs(Math.log(t.per / p.per)) / Math.log(SAME_SWELL.stretch);
        if (turn <= 1 && stretch <= 1) pairs.push({ t, p, cost: turn + stretch });
      }
      pairs.sort((a, b) => a.cost - b.cost);
      const used = new Set();
      for (const { t, p } of pairs) {
        if (used.has(t) || used.has(p)) continue;
        used.add(t); used.add(p);
        (t.at[s] ||= []).push(p);
      }
      for (const p of parts) if (!used.has(p)) {       // a swell not seen before
        const t = { id: tracks.length, at: {}, dir: p.dir, per: p.per, last: s };
        t.at[s] = [p];
        tracks.push(t); live.push(t);
      }
    }
    const total = seen.filter(p => p.length).map(parts => parts.reduce((e, p) => e + p.h * p.h, 0));
    const here = live.filter(t => t.at[s]);
    for (const t of here) {
      const ps = t.at[s];
      t.at[s] = { e: mean(ps.map(p => p.h * p.h)), dir: circMeanDeg(ps.map(p => p.dir)), per: mean(ps.map(p => p.per)), wind: mean(ps.map(p => p.wind)) };
      t.dir = t.at[s].dir; t.per = t.at[s].per; t.last = s;
    }
    // a swell only one model lists must not make the whole sea bigger than the models say
    const sum = here.reduce((e, t) => e + t.at[s].e, 0);
    if (sum) here.forEach(t => { t.at[s].e *= mean(total) / sum; });
  });

  for (const t of tracks) {
    const has = Object.keys(t.at).map(Number).sort((a, b) => a - b);
    for (let i = 1; i < has.length; i++) for (let s = has[i - 1] + 1; s < has[i]; s++) {
      t.at[s] = between(t.at[has[i - 1]], t.at[has[i]], (s - has[i - 1]) / (has[i] - has[i - 1]));
    }
    // real swells change slowly, so lean a little on the steps either side
    const first = has[0], end = has[has.length - 1], raw = t.at;
    t.at = {};
    for (let s = first; s <= end; s++) {
      const near = [raw[s - 1], raw[s], raw[s], raw[s + 1]].filter(Boolean);
      t.at[s] = { e: mean(near.map(p => p.e * (1 - p.wind))), dir: circMeanDeg(near.map(p => p.dir)), per: mean(near.map(p => p.per)), wind: 0 };
    }
    t.steps = end - first + 1;
  }
  const real = tracks.filter(t => t.steps >= 3);
  const lead = mainSwell(real, steps.length);

  return times.map((_, k) => {
    // where this hour falls between two steps
    const pos = (k - steps[0]) / SWELL_STEP, s = Math.floor(pos), f = pos - s;
    const swells = [];
    for (const t of real) {
      const a = t.at[s], b = t.at[s + 1];
      const now = a && b ? between(a, b, f) : a ? { ...a, e: a.e * (1 - f) } : b ? { ...b, e: b.e * f } : null;
      if (now && now.e > 0.0025) swells.push({ id: t.id, h: Math.sqrt(now.e), dir: now.dir, per: now.per });
    }
    const main = lead[clamp(Math.round(pos), 0, steps.length - 1)];
    return swells.sort((a, b) => (b.id === main) - (a.id === main) || b.h * b.h * b.per - a.h * a.h * a.per);
  });
}

/* The swell doing most of the work, step by step. Power goes with height squared times
   period. Handing over costs a little, so the lead changes once when a new swell really
   takes over and not back and forth while two are level. */
function mainSwell(tracks, count) {
  const HANDOVER = 0.5;
  let best = tracks.map(() => 0);
  const came = [];
  for (let s = 0; s < count; s++) {
    const power = tracks.map(t => t.at[s] ? t.at[s].e * t.at[s].per : 0), all = power.reduce((a, b) => a + b, 0) || 1;
    const top = best.indexOf(Math.max(...best));
    came.push(best.map((v, i) => v >= best[top] - HANDOVER ? i : top));
    best = best.map((v, i) => Math.max(v, best[top] - HANDOVER) + power[i] / all);
  }
  const lead = [];
  let i = best.indexOf(Math.max(...best));
  for (let s = count - 1; s >= 0; s--) { lead[s] = tracks[i]?.id; i = came[s][i]; }
  return lead;
}

function between(a, b, f) {
  const mix = (x, y) => x + (y - x) * f;
  return { e: mix(a.e, b.e), dir: (a.dir + (((b.dir - a.dir) % 360 + 540) % 360 - 180) * f + 360) % 360, per: mix(a.per, b.per), wind: mix(a.wind, b.wind) };
}

/* Persisted prefs: how to order spots, and the user's own custom order. */
const PREFS = loadPrefs();
function loadPrefs() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem('kznsurf-prefs')) || {}; } catch (e) {}
  const ids = BREAKS.map(b => b.id);
  // keep only known ids, then append any new breaks not yet in saved order
  const order = (p.order || []).filter(id => ids.includes(id));
  ids.forEach(id => { if (!order.includes(id)) order.push(id); });
  const favs = (p.favs || []).filter(id => ids.includes(id));
  return {
    view: p.view === 'spots' ? 'spots' : 'home',
    spotSearch: String(p.spotSearch || ''),
    regionFilter: p.regionFilter || 'all',
    order,
    favs,
    tableView: p.tableView === 'numbers' ? 'numbers' : 'words',
  };
}
function syncPrefsWithBreaks() {
  const ids = BREAKS.map(b => b.id);
  PREFS.order = (PREFS.order || []).filter(id => ids.includes(id));
  ids.forEach(id => { if (!PREFS.order.includes(id)) PREFS.order.push(id); });
  PREFS.favs = (PREFS.favs || []).filter(id => ids.includes(id));
  savePrefs();
}
function savePrefs() {
  try { localStorage.setItem('kznsurf-prefs', JSON.stringify(PREFS)); } catch (e) {}
}
function toggleFav(id) {
  const i = PREFS.favs.indexOf(id);
  if (i < 0) PREFS.favs.push(id); else PREFS.favs.splice(i, 1);
  savePrefs(); render();
}

let STATE = {
  days: [],
  dayIdx: 0,
  expanded: null,
  reorder: false,    // Home is showing its move up / down arrows
  updated: null,
  cell: null,        // tapped square in the factor grid: { id, key, time }
};

/* Per-render handle on the expanded card's day data, so the stat-block taps can
   draw a metric graph without re-rendering the whole card. */
let STAT_DETAIL = null;

const swellVars = slots => slots.flatMap(s => ['height', 'direction', 'period'].map(v => `${s}_wave_${v}`)).join(',');

async function fetchAll() {
  const lats = BREAKS.map(b => b.lat).join(',');
  const lons = BREAKS.map(b => b.lon).join(',');

  const marineUrl = `${API_MARINE}?latitude=${lats}&longitude=${lons}`
    + `&hourly=${swellVars(['swell', 'secondary_swell', 'wind'])},wave_height,`
    + `sea_level_height_msl,sea_surface_temperature`
    + `&forecast_days=${FORECAST_DAYS}&timezone=${encodeURIComponent(TZ)}`;
  const windUrl = `${API_WIND}?latitude=${lats}&longitude=${lons}`
    + `&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m`
    + `&daily=sunrise,sunset&forecast_days=${FORECAST_DAYS}&timezone=${encodeURIComponent(TZ)}`;

  // Consensus layers: swell from a second wave model, wind across several
  // weather models. Kept as separate, optional requests so the baseline above
  // (and tide/SST) is never at the mercy of these.
  const multiMarineUrl = `${API_MARINE}?latitude=${lats}&longitude=${lons}`
    + `&hourly=${swellVars(SWELL_SLOTS)}`
    + `&models=${WAVE_MODEL}`
    + `&forecast_days=${FORECAST_DAYS}&timezone=${encodeURIComponent(TZ)}`;
  const multiWindUrl = `${API_WIND}?latitude=${lats}&longitude=${lons}`
    + `&hourly=wind_speed_10m,wind_direction_10m`
    + `&models=${WIND_MODELS.join(',')}`
    + `&forecast_days=${FORECAST_DAYS}&timezone=${encodeURIComponent(TZ)}`;

  const optional = url => fetch(url).then(r => r.json()).catch(() => null);
  const [marineRes, windRes, multiMarineRes, multiWindRes] = await Promise.all([
    fetch(marineUrl).then(r => r.json()),
    fetch(windUrl).then(r => r.json()),
    optional(multiMarineUrl),
    optional(multiWindUrl),
  ]);

  // Multi-location requests return an array; single returns an object.
  const asArr = x => (x == null ? null : (Array.isArray(x) ? x : [x]));
  return {
    marine: asArr(marineRes),
    wind:   asArr(windRes),
    multiMarine: asArr(multiMarineRes),
    multiWind:   asArr(multiWindRes),
  };
}

/* Build a per-break, per-hour series merged from the two datasets. */
function buildSeries(marine, wind, multiMarine, multiWind) {
  return BREAKS.map((b, i) => {
    const mh = marine[i].hourly, wh = wind[i].hourly;
    const mmh = multiMarine?.[i]?.hourly;   // per-model swell
    const wwh = multiWind?.[i]?.hourly;     // per-model wind

    const windByTime = {}; wh.time.forEach((t, k) => { windByTime[t] = k; });
    const mmByTime = {}; mmh?.time?.forEach((t, k) => { mmByTime[t] = k; });
    const baseParts = k => swellParts(mh, k), otherParts = k => swellParts(mmh, mmByTime[mh.time[k]]);
    const followed = followSwells(mh.time, [baseParts, otherParts]);
    const wwByTime = {}; wwh?.time?.forEach((t, k) => { wwByTime[t] = k; });

    const hours = mh.time.map((t, k) => {
      const wk = windByTime[t];
      const m = {
        time: t,
        swellH: mh.swell_wave_height[k] ?? mh.wave_height[k] ?? 0,
        swellDir: mh.swell_wave_direction[k] ?? 0,
        swellPer: mh.swell_wave_period[k] ?? 0,
        waveH: mh.wave_height[k] ?? 0,
        tide: mh.sea_level_height_msl?.[k] ?? null,
        waterTemp: mh.sea_surface_temperature?.[k] ?? null,
        windDir: wk != null ? wh.wind_direction_10m[wk] : 0,
        windSpd: wk != null ? wh.wind_speed_10m[wk] : 0,
        gust: wk != null ? wh.wind_gusts_10m[wk] : 0,
        conf: { label: '—', cls: 'conf-unknown', n: 1 },
      };

      // Swell consensus: each swell followed through the forecast, in both models.
      const swells = followed[k];
      if (swells.length) {
        m.swells = swells;
        m.swellH = Math.hypot(...swells.map(w => w.h));
        m.swellDir = swells[0].dir;
        m.swellPer = swells[0].per;
      }
      const seas = [baseParts(k), otherParts(k)].filter(p => p.length).map(parts => Math.hypot(...parts.map(p => p.h)));
      if (seas.length) m.conf = swellConfidence(seas);

      // Wind consensus across the weather models.
      const wwk = wwByTime[t];
      if (wwh && wwk != null) {
        const ws = modelValues(wwh, 'wind_speed_10m', WIND_MODELS, wwk);
        const wd = modelValues(wwh, 'wind_direction_10m', WIND_MODELS, wwk);
        if (ws.length) m.windSpd = mean(ws);
        if (wd.length) m.windDir = circMeanDeg(wd);
      }

      const r = bestProfileScore(b, m);
      return { ...m, score: r.score, parts: r.parts, bank: r.bank };
    });

    const turns = tideTurns(hours);
    hours.forEach(h => { h.tideState = tideStateAt(h, turns); });
    return { break: b, hours, turns, daily: wind[i].daily };
  });
}

/* Group hours into days, tag daylight + tide extremes + best window. */
function groupDays(series) {
  const dates = [...new Set(series[0].hours.map(h => h.time.slice(0, 10)))];
  return dates.map((date, di) => {
    const sunrise = series[0].daily?.sunrise?.[di];
    const sunset  = series[0].daily?.sunset?.[di];
    const srH = sunrise ? +sunrise.slice(11, 13) : 6;
    const ssH = sunset  ? +sunset.slice(11, 13)  : 18;

    const breaks = series.map(s => {
      const dayHours = s.hours.filter(h => h.time.startsWith(date));
      const light = dayHours.filter(h => {
        const hr = +h.time.slice(11, 13);
        return hr >= srH && hr <= ssH;
      });
      // best daylight window
      let best = null;
      light.forEach(h => { if (!best || h.score > best.score) best = h; });

      // tide extremes within the day
      const tides = s.turns.filter(t => t.time.startsWith(date));
      return { break: s.break, dayHours, light, best, tides };
    });
    return { date, di, sunrise, sunset, breaks };
  });
}

/* Forecast times are local strings with no zone, so read them as UTC to get plain
   minutes that can be compared and shifted without the device's zone creeping in. */
const toMins = t => Date.parse(`${t}:00Z`) / 60000;
const fromMins = m => new Date(Math.round(m) * 60000).toISOString().slice(0, 16);

/* Every high and low in the series. The data is hourly, so fit a curve through the
   three hours around each peak to place the turn between them. */
function tideTurns(hours) {
  const out = [];
  for (let i = 1; i < hours.length - 1; i++) {
    const a = hours[i - 1].tide, b = hours[i].tide, c = hours[i + 1].tide;
    if (a == null || b == null || c == null) continue;
    // strict on the left so a flat (plateau) peak is marked once, not at every hour
    const high = b > a && b >= c, low = b < a && b <= c;
    if (!high && !low) continue;
    const shift = 0.5 * (a - c) / (a - 2 * b + c);   // hours from the middle sample
    const mins = toMins(hours[i].time) + shift * 60;
    out.push({ type: high ? 'High' : 'Low', mins, time: fromMins(mins), v: b - 0.25 * (a - c) * shift });
  }
  return out;
}

/* Where one hour sits in the tide: at a turn, or high / mid / low and moving.
   High and low are the top and bottom thirds between the turns either side, so
   they follow springs and neaps rather than fixed heights. Null without tide data. */
function tideStateAt(h, turns) {
  if (h.tide == null || turns.length < 2) return null;
  const t = toMins(h.time);
  const n = turns.findIndex(x => x.mins > t);
  const next = n < 0 ? null : turns[n];
  const prev = n < 0 ? turns[turns.length - 1] : turns[n - 1] || null;
  const at = [prev, next].find(x => x && Math.abs(x.mins - t) <= 30);
  const upcoming = turns.find(x => x.mins > t && x !== at) || null;
  if (at) {
    const high = at.type === 'High';
    return { text: `${at.type} tide`, spoken: `${at.type.toLowerCase()} tide`,
      arrow: high ? 'H' : 'L', level: high ? 'high' : 'low', at, next: upcoming };
  }
  // before the first turn or after the last, borrow the nearest turn of that type
  const from = prev || turns[1], to = next || turns[turns.length - 2];
  const rising = next ? next.type === 'High' : prev.type === 'Low';
  const lo = Math.min(from.v, to.v), hi = Math.max(from.v, to.v);
  const frac = clamp((h.tide - lo) / ((hi - lo) || 1), 0, 1);
  const level = frac >= 2 / 3 ? 'high' : frac >= 1 / 3 ? 'mid' : 'low';
  const move = rising ? 'rising' : 'dropping';
  return { text: `${level[0].toUpperCase()}${level.slice(1)}, ${move}`, spoken: `${level} tide ${move}`,
    arrow: rising ? '↑' : '↓', level, at: null, next: upcoming };
}

const tideText = h => h?.tideState?.text || 'No tide data';
const tideHeight = v => `${v.toFixed(1).replace(/^-(0\.0)$/, '$1').replace('-', '−')} m`;
const turnText = t => `${t.type} ${fmtTime(t.time)}`;
/* "mid and rising, high at 11:42", for running text */
const tideSentence = h => {
  const { at, next, level, text } = h.tideState;
  const now = at ? `${level} at ${fmtTime(at.time)}` : text.toLowerCase().replace(',', ' and');
  return next ? `${now}, ${at ? 'then ' : ''}${next.type.toLowerCase()} at ${fmtTime(next.time)}` : now;
};
/* "Mid, rising · High 11:42": the state plus what it is heading for */
const tideLine = h => h?.tideState?.next ? `${tideText(h)} · ${turnText(h.tideState.next)}` : tideText(h);

/* nearest hour to "now" in SAST, for the current reading */
function nowIndex(dayHours) {
  const now = new Date();
  const sast = new Date(now.getTime() + (now.getTimezoneOffset() + 120) * 60000);
  const hr = sast.getHours();
  let idx = 0, bestDiff = 99;
  dayHours.forEach((h, k) => {
    const d = Math.abs(+h.time.slice(11, 13) - hr);
    if (d < bestDiff) { bestDiff = d; idx = k; }
  });
  return idx;
}

/* -------------------------------- render -------------------------------- */
const $ = sel => document.querySelector(sel);
const fmtTime = t => t.slice(11, 16);
function shiftTime(t, mins) {
  const d = new Date(t);
  d.setMinutes(d.getMinutes() + mins);
  return d.toTimeString().slice(0, 5);
}
/* one coloured condition chip: green/orange/red by its own quality */
const fmtDay = date => {
  const d = new Date(date + 'T00:00:00');
  const today = new Date(); today.setHours(0,0,0,0);
  const diff = Math.round((d - today) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tmrw';
  return d.toLocaleDateString('en-ZA', { weekday: 'short' });
};

/* The overall verdict, worst to best. Each rating has a POOL of words and
   ratingWord() uses one per rating for the whole of the day shown, so a word
   always means the same rating wherever it appears on screen. Keep every word
   unique to one rating. */
const VOICE = {
  befok: {
    flat:   ['Dead flat, boet', 'Not a chance', 'Stay home', 'Nee wat', 'Hopeless'],
    poor:   ['Kak', 'Vrot', 'Swak', 'Grim', 'Pretty kak'],
    fair:   ['Eish', 'Meh', 'So-so', 'Ja-nee', 'Bit average'],
    okgood: ['Naah, marginal', 'Not bad, hey', 'Worth a look', 'Decent enough', 'Could be fun'],
    good:   ['Mal', 'Lekker', 'Kiff', 'Pumping', 'Cooking'],
    epic:   ['Befok', 'Mal befok', 'Hundreds, boet', 'Duidelik', 'Drop everything'],
  },
};

// One per day, under the app name.
const SLOGANS = [
  'Less scrolling, more surfing',
  'Wax on, worries off',
  'Salt in the hair, sand in the bakkie',
  'Check it, wax it, send it',
  'Life is lekker in the water',
  'Shut up and paddle',
  'Surf now, work just now',
  'One more wave, then we go',
  'Never trust an oke with a dry board',
  'Offshore dreams, onshore reality',
  'You should have been here yesterday',
  'Born to froth',
  'Good okes, average surfers',
  'Paddle hard, braai harder',
  'Will surf for boerie rolls',
  'The office can wait',
  'Sommer go for a surf',
  'Kooks welcome, no drop-ins',
  'Powered by wax and optimism',
  'Better wet than at work',
  'Always frothing, sometimes surfing',
  'It looked bigger from the car park',
  'Vasbyt, the swell is coming',
];

// Shown while the forecast loads, one per load.
const LOADING_LINES = [
  'Loading forecast…',
  'Loading forecast… wax up so long.',
  'Loading forecast… checking the wind, boet.',
  'Loading forecast… counting the sets.',
  'Loading forecast… asking the seagulls.',
  'Loading forecast… hang ten.',
  'Loading forecast… now-now, not just now.',
  'Loading forecast… looking over the dunes.',
];

/* Per-axis vocabularies. The slang above (Befok/Mal…) is the OVERALL verdict,
   where "befok/pumping" = great. But that same energy slang inverts on a single
   axis: "pumping wind" reads as strong wind (bad), not good wind. So swell and
   wind each get their own unambiguous word — high score always = better surf.
   Swell describes the energy on offer; wind describes what it does to the face. */
const SWELL_WORDS = {
  flat:   'Flat',
  poor:   'Weak',
  fair:   'Soft',
  okgood: 'Workable',
  good:   'Solid',
  epic:   'Firing',
};
const WIND_WORDS = {
  flat:   'Howling',     // worst: strong onshore, surface destroyed
  poor:   'Blown out',
  fair:   'Bumpy',
  okgood: 'Textured',
  good:   'Clean',
  epic:   'Glassy',      // best: light / offshore, groomed face
};

// Each key is a POOL of phrasings. phrase() picks one deterministically from a
// seed (spot + day), so the copy stays put within a day but reads differently
// from one day — and one spot — to the next, instead of the same line every time.
const PHRASES = {
  befok: {
    headlineGood: [
      ({ spot, size, wind }) => `${spot} is looking lekker: ${size} with ${wind} wind.`,
      ({ spot, size, wind }) => `${spot} is going off, boet — ${size} and ${wind} wind.`,
      ({ spot, size, wind }) => `Befok day at ${spot}: ${size} lines, ${wind} wind.`,
      ({ spot, size, wind }) => `${spot} is pumping, bru — ${size} with ${wind} wind.`,
      ({ spot, size, wind }) => `Get to ${spot}, china — ${size} and ${wind} wind, it's mal.`,
      ({ spot, size, wind }) => `${spot} is cooking: ${size} sets, ${wind} wind. Send it.`,
      ({ spot, size, wind }) => `${size} and clean at ${spot} on a ${wind} wind. Lekker.`,
      ({ spot, size, wind }) => `${spot} is the spot today, boet — ${size} with ${wind} wind.`,
      ({ spot, size, wind }) => `Proper ${size} at ${spot}, ${wind} wind. Don't snooze.`,
      ({ spot, size, wind }) => `${spot} is firing, bru: ${size} lines, ${wind} wind.`,
      ({ spot, size, wind }) => `${spot} has it: ${size} swell, ${wind} wind. Go.`,
      ({ spot, size, wind }) => `Lines for days at ${spot}: ${size}, ${wind} wind. Lekker.`,
      ({ spot, size, wind }) => `Clean ${size} surf at ${spot}, with ${wind} wind. Proper shout.`,
      ({ spot, size, wind }) => `${spot} is kiff: ${size} with ${wind} wind.`,
      ({ spot, size, wind }) => `Hundreds, boet. ${spot} has ${size} sets and ${wind} wind.`,
      ({ spot, size, wind }) => `Aweh! ${spot} is on: ${size}, ${wind} wind.`,
      ({ spot, size, wind }) => `${spot} is duidelik: ${size} and ${wind} wind.`,
      ({ spot, size, wind }) => `Drop everything. ${spot} is ${size} with ${wind} wind.`,
      ({ spot, size, wind }) => `Yoh, ${spot}! ${size} sets, ${wind} wind.`,
      ({ spot, size, wind }) => `Sick note weather at ${spot}: ${size}, ${wind} wind.`,
      ({ spot, size, wind }) => `${spot} is lank good: ${size} with ${wind} wind.`,
      ({ spot, size, wind }) => `Keys, wax, ${spot}. It's ${size} with ${wind} wind.`,
      ({ spot, size, wind }) => `Cancel your plans: ${spot} is ${size} on a ${wind} wind.`,
      ({ spot, size, wind }) => `${spot} came to the party: ${size}, ${wind} wind.`,
      ({ spot, size, wind }) => `Froth levels high at ${spot}: ${size} and ${wind} wind.`,
      ({ spot, size, wind }) => `${spot} is delivering, my bru: ${size}, ${wind} wind.`,
      ({ spot, size, wind }) => `Load the bakkie. ${spot} is ${size} with ${wind} wind.`,
      ({ spot, size, wind }) => `Tell the boss you're sick. ${spot}: ${size}, ${wind} wind.`,
      ({ spot, size, wind }) => `${spot} is a jol and a half: ${size}, ${wind} wind.`,
    ],
    headlineOk: [
      ({ spot }) => `${spot} might cook if you don't faff around.`,
      ({ spot }) => `${spot} is alright, boet — pick your moment.`,
      ({ spot }) => `Not befok, but ${spot} will give you a few.`,
      ({ spot }) => `${spot} is surfable if you're not a wimp about it.`,
      ({ spot }) => `Time it lekker and ${spot} comes good.`,
      ({ spot, size, wind }) => `${spot} has its moments — ${size}, ${wind} wind.`,
      ({ spot, size, wind }) => `Worth a paddle at ${spot}: ${size}, ${wind} wind.`,
      ({ spot }) => `${spot} is fair, bru. Catch the window and jol.`,
      ({ spot }) => `A couple to be had at ${spot} if you're patient.`,
      ({ spot }) => `${spot} won't klap you, but it's rideable.`,
      ({ spot }) => `${spot} has a window if you time it right, boet.`,
      ({ spot }) => `Not perfect, but ${spot} will give you a few.`,
      ({ spot, size, wind }) => `Worth a look at ${spot}: ${size} and ${wind} wind.`,
      ({ spot, size, wind }) => `${spot} is not too shabby: ${size}, ${wind} wind.`,
      ({ spot, size, wind }) => `${spot} will do, boet: ${size} with ${wind} wind.`,
      ({ spot, size, wind }) => `Ja-nee, ${spot} is okay: ${size}, ${wind} wind.`,
      ({ spot, size, wind }) => `${spot} is good enough for a jol: ${size}, ${wind} wind.`,
      ({ spot, size, wind }) => `Decent, not duidelik. ${spot} has ${size} and ${wind} wind.`,
      ({ spot }) => `Keep your froth in check: ${spot} is just okay.`,
      ({ spot, size, wind }) => `${spot} beats a day at the office: ${size}, ${wind} wind.`,
      ({ spot, size, wind }) => `Half a froth for ${spot}: ${size}, ${wind} wind.`,
      ({ spot }) => `${spot} is a solid maybe, my bru.`,
      ({ spot }) => `Lower the bar a bit and ${spot} is a jol.`,
      ({ spot, size, wind }) => `${spot} is sommer fine: ${size}, ${wind} wind.`,
      ({ spot }) => `You'll get wet and get a few at ${spot}.`,
      ({ spot }) => `No epics, but ${spot} has some fun ones.`,
      ({ spot }) => `${spot} is a six out of ten, and that's fine.`,
      ({ spot }) => `Middle of the road, but ${spot} is rideable.`,
      ({ spot }) => `Good for the soul, okay for surfing: ${spot}.`,
    ],
    headlinePoor: [
      ({ spot }) => `Bit kak out there. ${spot} is the least tragic punt.`,
      ({ spot }) => `Eish, slim pickings. ${spot} is the best of a bad lot.`,
      ({ spot }) => `Proper kak today, boet. ${spot} if you must.`,
      ({ spot }) => `Flat-ish and fickle. ${spot} edges the rest, barely.`,
      ({ spot }) => `Save your energy, bru — ${spot} is the only vague shout.`,
      ({ spot }) => `${spot} is barely worth the wax, but it's the pick.`,
      ({ spot }) => `Tough one. ${spot} is the least disappointing.`,
      ({ spot }) => `Lake KZN vibes. ${spot} if you're gatvol of the couch.`,
      ({ spot }) => `Not much doing. ${spot} is your least kak option.`,
      ({ spot }) => `Coffee weather, boet. ${spot} if you're desperate.`,
      ({ spot }) => `A scratchy one today. ${spot} is the least grumpy option.`,
      ({ spot }) => `Marginal everywhere; ${spot} is the pick of a poor day.`,
      ({ spot }) => `Save your energy — ${spot} is the only vaguely surfable shout.`,
      ({ spot }) => `Sjoe, it's vrot. ${spot} is the best of it.`,
      ({ spot }) => `Nee wat. ${spot} is the best on offer, and it's poor.`,
      ({ spot }) => `Swak, boet. ${spot} if you're really frothing.`,
      ({ spot }) => `Rather braai. ${spot} is the least bad option.`,
      ({ spot }) => `Ag no, man. Only ${spot} is even close.`,
      ({ spot }) => `${spot} wins the wooden spoon contest.`,
      ({ spot }) => `The ocean says voetsek. ${spot} if you won't listen.`,
      ({ spot }) => `Don't rush. ${spot} is the pick, and it's still poor.`,
      ({ spot }) => `Hectic slim pickings. ${spot} is the pick, just.`,
      ({ spot }) => `Good day to fix dings. ${spot} if you can't sit still.`,
      ({ spot }) => `Lower your standards, then try ${spot}.`,
      ({ spot }) => `Keep the wax in the drawer. ${spot} is the best of a poor lot.`,
      ({ spot }) => `Vasbyt, better days will come. ${spot} is the best for now.`,
      ({ spot }) => `Character-building stuff. ${spot} is the least painful.`,
      ({ spot }) => `You'll surf ${spot} for the exercise, not the waves.`,
      ({ spot }) => `Shame, man. ${spot} is trying its best.`,
    ],
    summary: [
      ({ spot, window, wind, swell }) => `${spot} is the shout for ${window}. Wind is ${wind}; swell is ${swell}. Go early, boet.`,
      ({ spot, window, wind, swell }) => `Make it ${spot} for ${window}. Wind is ${wind}; swell is ${swell}. Beat the okes out there.`,
      ({ spot, window, wind, swell }) => `${spot} is the move, bru, for ${window}. Wind is ${wind}; swell is ${swell}. Don't faff.`,
      ({ spot, window, wind, swell }) => `Top read is ${spot} for ${window}. Wind is ${wind}; swell is ${swell}. Wax up and jol.`,
      ({ spot, window, wind, swell }) => `${spot} leads it for ${window}. Wind is ${wind}; swell is ${swell}. First in, best dressed, china.`,
      ({ spot, window, wind, swell }) => `For ${window}, get to ${spot}. Wind is ${wind}; swell is ${swell}. Send it, don't think.`,
      ({ spot, window, wind, swell }) => `${spot} is the pick for ${window}. Wind is ${wind}; swell is ${swell}. Paddle out and stop reading.`,
      ({ spot, window, wind, swell }) => `Aim for ${spot} round ${window}. Wind is ${wind}; swell is ${swell}. Get amongst it, boet.`,
      ({ spot, window, wind, swell }) => `${spot} is where it's at for ${window}. Wind is ${wind}; swell is ${swell}. Keep it lekker.`,
      ({ spot, window, wind, swell }) => `Plan is ${spot} for ${window}. Wind is ${wind}; swell is ${swell}. Less talk, more surf.`,
      ({ spot, window, wind, swell }) => `${spot} is the standout for ${window}. Wind is ${wind}; swell is ${swell}. Surf it, don't study it.`,
      ({ spot, window, wind, swell }) => `For ${window}, ${spot} is where I'd be. Wind is ${wind}; swell is ${swell}. Trust the window, bru.`,
      ({ spot, window, wind, swell }) => `${spot} leads the pack for ${window}. Wind is ${wind}; swell is ${swell}. Wax up and go.`,
      ({ spot, window, wind, swell }) => `${spot} gets the nod for ${window}. Wind is ${wind}; swell is ${swell}. See you out there.`,
      ({ spot, window, wind, swell }) => `Lock it in: ${spot}, ${window}. Wind is ${wind}; swell is ${swell}. No excuses, boet.`,
      ({ spot, window, wind, swell }) => `Your best bet is ${spot}, ${window}. Wind is ${wind}; swell is ${swell}. Boerie roll after.`,
      ({ spot, window, wind, swell }) => `Point the bakkie at ${spot} for ${window}. Wind is ${wind}; swell is ${swell}. Bring padkos.`,
      ({ spot, window, wind, swell }) => `${spot} takes it for ${window}. Wind is ${wind}; swell is ${swell}. Tell your mates, or don't.`,
      ({ spot, window, wind, swell }) => `Block out the diary for ${spot}, ${window}. Wind is ${wind}; swell is ${swell}. Meetings can wait.`,
      ({ spot, window, wind, swell }) => `${spot} is the call for ${window}. Wind is ${wind}; swell is ${swell}. Don't leave it for just now.`,
      ({ spot, window, wind, swell }) => `The smart money is on ${spot} for ${window}. Wind is ${wind}; swell is ${swell}. Sharp sharp.`,
      ({ spot, window, wind, swell }) => `Meet you at ${spot} for ${window}. Wind is ${wind}; swell is ${swell}. Don't forget the wax.`,
      ({ spot, window, wind, swell }) => `${spot} is top of the list for ${window}. Wind is ${wind}; swell is ${swell}. Share the waves, hey.`,
      ({ spot, window, wind, swell }) => `Get wet at ${spot} for ${window}. Wind is ${wind}; swell is ${swell}. You'll feel lekker after.`,
      ({ spot, window, wind, swell }) => `${spot} wins the day for ${window}. Wind is ${wind}; swell is ${swell}. Tune the crew.`,
      ({ spot, window, wind, swell }) => `If you surf once, make it ${spot} for ${window}. Wind is ${wind}; swell is ${swell}. Simple as that.`,
      ({ spot, window, wind, swell }) => `Best of the bunch is ${spot} for ${window}. Wind is ${wind}; swell is ${swell}. Leashes on, okes.`,
      ({ spot, window, wind, swell }) => `${spot} is calling for ${window}. Wind is ${wind}; swell is ${swell}. Rude not to answer.`,
      ({ spot, window, wind, swell }) => `Eyes on ${spot} for ${window}. Wind is ${wind}; swell is ${swell}. Aweh, let's go.`,
    ],
    noWindow: [
      ({ wind, swell }) => `No good window. Wind is ${wind}; swell is ${swell}. Best of a bad day, that's all.`,
      ({ wind, swell }) => `No good window. Wind is ${wind}; swell is ${swell}. Rather go for a coffee, boet.`,
      ({ wind, swell }) => `No good window. Wind is ${wind}; swell is ${swell}. Tomorrow's another day.`,
      ({ wind, swell }) => `No good window. Wind is ${wind}; swell is ${swell}. Wax the board and wait.`,
      ({ wind, swell }) => `No good window. Wind is ${wind}; swell is ${swell}. Your couch is firing, though.`,
      ({ wind, swell }) => `No good window. Wind is ${wind}; swell is ${swell}. Light the braai instead.`,
      ({ wind, swell }) => `No good window. Wind is ${wind}; swell is ${swell}. Go if you're frothing, but don't blame us.`,
      ({ wind, swell }) => `No good window. Wind is ${wind}; swell is ${swell}. Save the petrol, my bru.`,
      ({ wind, swell }) => `No good window. Wind is ${wind}; swell is ${swell}. Hang tight, it always comes back.`,
      ({ wind, swell }) => `No good window. Wind is ${wind}; swell is ${swell}. A dip, maybe. A surf, not so much.`,
      ({ wind, swell }) => `No good window. Wind is ${wind}; swell is ${swell}. Good day to be nice to your family.`,
    ],
    spotEpic: [
      ({ size, wind }) => `${size} and going off, with ${wind} wind.`,
      ({ size, wind }) => `${size} and befok, ${wind} wind. Get there, boet.`,
      ({ size, wind }) => `${size} walls, ${wind} wind. It's mal, bru.`,
      ({ size, wind }) => `${size} and pumping on a ${wind} wind. Send it.`,
      ({ size, wind }) => `Proper ${size}, ${wind} wind. Stop reading, start paddling.`,
    ],
    spotPoor: [
      ({ swell }) => `${swell}. Eish, keep expectations tidy.`,
      ({ swell }) => `${swell}. Kak, boet — maybe just a coffee.`,
      ({ swell }) => `${swell}. One for the mal okes only.`,
      ({ swell }) => `${swell}. Save your energy for a better day, bru.`,
      ({ swell }) => `${swell}. Lake KZN, basically.`,
    ],
    boardLongboard: [
      ({ at }) => `Small and clean ${at}, boet — log it and cruise.`,
      ({ at }) => `Knee-high and glassy ${at}. Bring the long log.`,
      () => `Gutless but lekker clean — noseride city.`,
      ({ at }) => `Clean little peelers ${at}. Longboard jol.`,
      () => `Soft and rolling; get the nine-foot, bru.`,
      ({ at }) => `Proper clean, just no push ${at}. Log day, china.`,
      () => `Mellow and peeling — hang ten and chill.`,
      ({ at }) => `Tiny but tidy ${at}; wax the log, boet.`,
      ({ size }) => `${size} and friendly. Single-fin glide, lekker.`,
      ({ at }) => `Ankle-slappers with shape ${at}. Log or stay home.`,
      ({ at }) => `Small and tidy ${at}. Slide the log out, my bru.`,
      ({ at }) => `Tiny, clean and kiff ${at}. Longboard time.`,
      () => `Little waves, big board, lekker jol.`,
      ({ at }) => `Cross-step conditions ${at}. Take the log.`,
      ({ at }) => `Small stuff ${at}. The more foam, the better, boet.`,
      () => `Shortboards stay in the bakkie. It's a log day.`,
      ({ at }) => `Slow and small ${at}. Trim it on the longboard.`,
      ({ at }) => `Nothing scary ${at}. Longboard and a lekker tan.`,
      ({ at }) => `Party-wave size ${at}. Logs for everyone.`,
      () => `Not much size, lank style. Longboard it.`,
      ({ at }) => `Small and smooth ${at}. Toes on the nose, boet.`,
      () => `Big board, small waves, zero stress.`,
      ({ at }) => `Too small for the shortie ${at}. The log will love it.`,
    ],
    boardShortboard: [
      ({ at }) => `Right in the slot ${at} — grab the daily driver, boet.`,
      ({ at }) => `Punchy and clean ${at}, bru. Thruster weather.`,
      ({ size }) => `${size} with snap; your go-to's gonna love it.`,
      ({ at }) => `Clean and rippable ${at} — get mal on the shortie.`,
      () => `Just enough push for the thruster. Jol.`,
      ({ at }) => `Bread-and-butter ${at}, boet; wax the usual stick.`,
      ({ at }) => `Open faces, decent push ${at}. Shortboard playground.`,
      () => `Crisp and carvable — daily driver's day out.`,
      ({ at }) => `Snappy little walls ${at}. Perfect for the go-to, china.`,
      () => `Standard fun. Shortboard and send.`,
      ({ at }) => `Shortboard o'clock ${at}, boet.`,
      ({ at }) => `Clean walls ${at}. Give the lip a klap on the shortie.`,
      () => `Not too big, not too small. Shortboard, sorted.`,
      ({ at }) => `Kiff little canvas ${at}. Take the shortboard.`,
      ({ at }) => `Pick the shortie and go rip ${at}, my bru.`,
      ({ at }) => `Three to the beach ${at}. Usual shortboard, usual jol.`,
      ({ at }) => `Good shape, good push ${at}. Thruster time.`,
      () => `Your everyday shortboard was made for this.`,
      ({ at }) => `Lekker sections ${at}. Pack the shortie.`,
      ({ at }) => `Fins-out kind of day ${at}. Shortboard, china.`,
      () => `No need to overthink it: standard shortboard.`,
      ({ at }) => `Tidy and lively ${at}. Shortboard for the win.`,
      () => `Wax the shortie, stretch the hammies, go.`,
    ],
    boardStepUp: [
      ({ size, at }) => `${size} and meaning it ${at} — reach for the step-up, boet.`,
      ({ at }) => `Got grunt ${at}, bru; bring the bigger stick.`,
      () => `Long-period power. Respect it.`,
      ({ at }) => `Solid and serious ${at}. Step-up turf.`,
      () => `Heavier than usual — size up or get worked.`,
      ({ at }) => `Proper energy ${at}. Step-up earns its keep.`,
      () => `Drawn-out and powerful — don't go under-gunned, bru.`,
      ({ size, at }) => `${size} and clean ${at}. Extra foam helps.`,
      ({ at }) => `Pushing hard ${at}. Time for the step-up.`,
      () => `Substance, not just size. Step up and commit, china.`,
      ({ at }) => `Brave pants on ${at}. Take the step-up.`,
      ({ at }) => `Yoh, there's size ${at}. Step-up and a strong leash.`,
      () => `Hectic out there. Step-up, and know your limits.`,
      ({ at }) => `Serious water moving ${at}. Pack the step-up, boet.`,
      () => `Leave the fish at home. This needs a step-up.`,
      ({ at }) => `Size ${at}, my bru. More board, more paddle, more better.`,
      () => `Check your leash, then check it again. Step-up day.`,
      ({ at }) => `The ocean's got gees ${at}. Ride the step-up.`,
      ({ at }) => `Chunky sets ${at}. Get in early on a step-up.`,
      () => `If in doubt, don't go out. If you're keen, step-up.`,
      ({ at }) => `Lank water moving ${at}. Take the bigger board.`,
      ({ at }) => `Expect a klap or two ${at}. Step-up, no heroes.`,
      () => `Vasbyt on the paddle out. The step-up will help.`,
    ],
    boardMidlength: [
      ({ at }) => `Long-period and lined-up ${at} — made for the midlength, boet.`,
      ({ at }) => `Clean, spaced sets ${at}. Glide it on the mid.`,
      () => `Drawn-out and gentle — egg it all day.`,
      ({ at }) => `Smooth and organised ${at}. Midlength trim, lekker.`,
      () => `Lined-up walls, no klap. Midlength magic.`,
      ({ at }) => `Glassy and rolling ${at}; bring the 7'0 and flow.`,
      () => `Long-period mellow — the mid's happy place.`,
      ({ at }) => `Open and cruisy ${at}. One for the mid glide, china.`,
      () => `Clean spacing, soft power. Egg it, boet.`,
      ({ at }) => `Peeling and patient ${at}. Midlength heaven.`,
      ({ at }) => `Groundswell and clean faces ${at}. Midlength, my bru.`,
      () => `Long lines, long turns. Take the mid.`,
      ({ at }) => `Midlength mode ${at}: set the rail and go.`,
      ({ at }) => `Kiff lines ${at}. The mid will make it look easy.`,
      ({ at }) => `No rush ${at}. Pick a good one on the mid.`,
      () => `Sit out the back, wait for the set, glide the mid.`,
      ({ at }) => `Big smooth arcs ${at}. Midlength, sorted.`,
      ({ at }) => `Clean lines ${at}. Less hopping, more flowing on the mid.`,
      () => `The mid catches it early and rides it long.`,
      ({ at }) => `Lekker long lines ${at}. Midlength and patience, boet.`,
      () => `One turn where the shortie needs three. Midlength day.`,
      ({ at }) => `Smooth operator stuff ${at}. Grab the midlength.`,
      ({ at }) => `Groomed and spaced out ${at}. The mid is the one.`,
    ],
    boardFish: [
      ({ at }) => `Soft and mushy ${at}, boet — pull out the fish.`,
      () => `Gutless but fun; the fish'll make the most of it.`,
      ({ at }) => `Weak and crumbly ${at}. Go wide — fish day, china.`,
      () => `Not much power, so go fat. Fish or groveler.`,
      ({ at }) => `Mushy peaks ${at}. Speed-and-glide on the fish.`,
      ({ at }) => `Short-period slop with shape ${at}; fish it and jol, bru.`,
      () => `Low energy — float the flats on a fish.`,
      ({ at }) => `Crumbly and slow ${at}. The fish keeps it moving.`,
      () => `Make your own speed. Twin-fin weather, boet.`,
      ({ at }) => `Soft fat little walls ${at}. Groveler or fish, all smiles.`,
      ({ at }) => `Bit of a mess ${at}. The fish doesn't mind.`,
      ({ at }) => `Not pretty ${at}, but the fish makes it a jol.`,
      ({ at }) => `Scrappy ${at}, my bru. Fish or stay dry.`,
      () => `Volume is your friend. Take the fish.`,
      ({ at }) => `Twin fins and low expectations ${at}.`,
      ({ at }) => `Swak surf ${at}. The fish will save it.`,
      () => `Average waves, lekker board. Fish it.`,
      ({ at }) => `More foam, more fun ${at}. Groveler time.`,
      ({ at }) => `Let the fish do the hard work ${at}, boet.`,
      ({ at }) => `Pap little sections ${at}. Fish through the flat bits.`,
      ({ at }) => `It's a grovel ${at}. Short, fat and fishy, please.`,
      ({ at }) => `The shortie will sulk ${at}. Take the fish.`,
      () => `Skip the thruster, china. This one's for the fish.`,
    ],
  },
};

function ratingWord(bandCls) {
  const words = VOICE.befok[bandCls];
  if (!words) return bandCls;
  const date = STATE.days[STATE.dayIdx]?.date || '';
  return words[hashStr(`rating|${bandCls}|${date}`) % words.length];
}

function renderSlogan() {
  const today = new Date().toDateString();
  $('#slogan').textContent = SLOGANS[hashStr(`slogan|${today}`) % SLOGANS.length];
}

// Stable string hash → non-negative int, used to pick a phrasing from a seed.
function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

// Pick one phrasing for `key`. `seed` (e.g. spot id + date) keeps the choice
// steady within a day while varying it from day to day and spot to spot.
function phrase(key, ctx = {}, seed = '') {
  const pack = PHRASES.befok;
  const variants = pack[key];
  if (!variants) return '';
  const arr = Array.isArray(variants) ? variants : [variants];
  const fn = arr[hashStr(`${key}|befok|${seed}`) % arr.length];
  return typeof fn === 'function' ? fn(ctx) : '';
}

function swellScore(parts) {
  const w = WEIGHTS.size + WEIGHTS.period + WEIGHTS.dir;
  return (parts.size * WEIGHTS.size + parts.period * WEIGHTS.period + parts.dir * WEIGHTS.dir) / w;
}

function windScore(parts) {
  return parts.wind;
}

function axisRatings(h) {
  const swellBand = band(swellScore(h.parts || { size: 0, period: 0, dir: 0 }));
  const windBand = band(windScore(h.parts || { wind: 0 }));
  return {
    swell: { label: SWELL_WORDS[swellBand.cls] || swellBand.label, cls: swellBand.cls },
    wind: { label: WIND_WORDS[windBand.cls] || windBand.label, cls: windBand.cls },
  };
}

function ratingPills(h) {
  const axes = axisRatings(h);
  const pill = (label, x) => `<span class="axis-pill ${x.cls}"><i></i><b>${label}</b>${x.label}</span>`;
  return `<div class="axis-pills">${pill('Swell', axes.swell)}${pill('Wind', axes.wind)}</div>`;
}

function windSimple(h, b) {
  const p = profileForHour(b, h);
  const off = angleDiff(h.windDir, offshoreOf(p));
  let direction;
  if (off < 50) direction = 'offshore';
  else if (off < 75) direction = 'cross-offshore';
  else if (off < 105) direction = 'cross-shore';
  else if (off < 130) direction = 'cross-onshore';
  else direction = 'onshore';

  let strength;
  if (h.windSpd < 8) strength = 'light';
  else if (h.windSpd < 18) strength = 'moderate';
  else if (h.windSpd < 28) strength = 'strong';
  else strength = 'howling';
  return `${strength} ${direction}`;
}

function swellApproach(h, b) {
  const p = profileForHour(b, h);
  const off = angleDiff(h.swellDir, p.facing);
  const pick = (arr, key) => arr[hashStr(`${b.id}|${h.time}|${key}`) % arr.length];
  if (off < 20) return pick([
    'straight-on for this spot',
    'square on the bank',
    'coming in pretty straight',
    'a bit shutdown-prone',
    'straight enough to close sections',
    'dead straight at the beach',
    'marching straight in',
    'head-on, so watch for close-outs',
    'walling up more than peeling',
  ], 'approach-straight');
  if (off <= 55) return pick([
    'angled enough to run',
    'lined up with some wall',
    'coming in with a useful angle',
    'peeling enough to link a few',
    'running down the bank nicely',
    'at a kiff angle for a longer ride',
    'angled nicely down the line',
    'set up just right for a wall',
    'coming in on a lekker angle',
  ], 'approach-run');
  if (off <= 90) return pick([
    'side-on and a little shifty',
    'running sideways and a bit cheeky',
    'angled but not perfectly organised',
    'a touch sideways with some wobble',
    'shifty but still worth watching',
    'coming in skew',
    'quite side-on, so pick your peaks',
    'on a skew angle and a bit scattered',
    'hitting the bank from the side',
  ], 'approach-side');
  return pick([
    'mostly wrapping in',
    'wrapping and losing a bit of punch',
    'bending in with less drive',
    'sneaking in around the corner',
    'a little soft from the wrap',
    'taking the long way round',
    'arriving tired after the bend',
    'mostly passing by, with some leaking in',
    'bending a long way to get here',
  ], 'approach-wrap');
}

function periodSimple(p, h, b) {
  const pick = (arr, key) => arr[hashStr(`${b.id}|${h.time}|${key}`) % arr.length];
  if (p >= 12) return pick([
    'long-period lines',
    'spaced-out groundswell',
    'properly spaced lines',
    'longer-period pulses',
    'cleaner pulses with time between sets',
    'organised groundswell lines',
    'lank time between sets',
    'long, strong groundswell',
    'deep-ocean lines with real push',
    'big gaps and proper sets',
    'well-travelled groundswell',
  ], 'period-long');
  if (p >= 9) return pick([
    'decent spacing',
    'tidy spacing',
    'organised enough between sets',
    'fairly clean intervals',
    'enough period to stand up properly',
    'workable lines between the lulls',
    'a steady rhythm',
    'middling period with fair push',
    'reasonable gaps between waves',
    'a decent beat to the sets',
    'not rushed, not epic spacing',
  ], 'period-mid');
  if (p >= 7) return pick([
    'shorter-period peaks',
    'quick little pulses',
    'peaky shorter-period energy',
    'a quicker, punchier rhythm',
    'short-period runners',
    'a bit rushed between sets',
    'waves close behind each other',
    'busy little sets',
    'short gaps and quick peaks',
    'a hurried beat',
    'not much rest between waves',
  ], 'period-short');
  return pick([
    'short, choppy spacing',
    'windy little chop lines',
    'messy short-period bumps',
    'stacked-up little peaks',
    'noisy windswell spacing',
    'short-period crumble',
    'wave on top of wave',
    'washing-machine spacing',
    'jumbled windswell',
    'no real gaps between waves',
    'scrappy, stacked-up chop',
  ], 'period-chop');
}

function swellSimple(h, b) {
  return `${sizeLabel(h.swellH, h.swellPer).text}; ${periodSimple(h.swellPer, h, b)}; ${swellApproach(h, b)}`;
}

function surfSummary(h, b) {
  return {
    wind: windSimple(h, b),
    swell: swellSimple(h, b),
  };
}

/* =========================================================================
   BOARD CALL — read the conditions AND the kind of break, then suggest what
   to wax up. Thresholds and pairings are deliberately simple; tune to taste.
   ========================================================================= */

// Work the break's character out of its note when it isn't set explicitly.
function inferBreakType(note = '') {
  const n = String(note).toLowerCase();
  if (/river\s?mouth/.test(n)) return 'rivermouth';
  if (/\breef\b/.test(n))      return 'reef';
  if (/\bpoint\b/.test(n))     return 'point';
  return 'beach';
}

// Locative words the phrasings drop in, so a point reads unlike a beachie.
function breakWords(t) {
  switch (t) {
    case 'point':      return { kind: 'point',      at: 'down the point' };
    case 'reef':       return { kind: 'reef',       at: 'over the reef' };
    case 'rivermouth': return { kind: 'rivermouth', at: 'at the rivermouth' };
    default:           return { kind: 'beachie',    at: 'on the bank' };
  }
}

// Groomed face? Offshore-ish and not blown out.
function isCleanSurface(b, h) {
  const w = windSimple(h, b);
  return /offshore/.test(w) && !/^(strong|howling)/.test(w);
}

// Which board the day is begging for. Reefs and points hold size and have
// more push, so they reach for the step-up a notch sooner than a beachie.
function boardCall(h, b) {
  const sz = +sizeLabel(h.swellH, h.swellPer).cls.slice(2); // 0 (flat) .. 7 (DOH+)
  const per = h.swellPer;
  const clean = isCleanSurface(b, h);
  const stepUpFrom = (b.breakType === 'reef' || b.breakType === 'point') ? 5 : 6;
  if (sz >= stepUpFrom)   return 'boardStepUp';    // overhead+ power → step-up
  if (sz <= 2 && clean)   return 'boardLongboard'; // small & clean → log
  if (per >= 11 && clean) return 'boardMidlength'; // long-period glass → midlength
  if (per < 8 || !clean)  return 'boardFish';      // short-period / mushy → fish
  return 'boardShortboard';                        // the everyday sweet spot
}

// One line — "just the saying" — for the best hour at a spot.
function renderBoardCall(b, h, day) {
  if (!h) return '';
  const bw = breakWords(b.breakType || inferBreakType(b.note));
  const line = phrase(boardCall(h, b), {
    size: sizeLabel(h.swellH, h.swellPer).text.toLowerCase(),
    wind: windSimple(h, b),
    at: bw.at,
    kind: bw.kind,
  }, `${b.id}|${day?.date || ''}|board`);
  return line ? `<p class="board-call"><span aria-hidden="true">🏄</span> ${line}</p>` : '';
}

function renderTabs() {
  const nav = $('#dayTabs');
  nav.innerHTML = STATE.days.map((d, i) =>
    `<button class="day-tab ${i === STATE.dayIdx ? 'active' : ''}" data-day="${i}">
       <span class="dt-name">${fmtDay(d.date)}</span>
       <span class="dt-date">${d.date.slice(8)}/${d.date.slice(5,7)}</span>
     </button>`).join('');
  nav.querySelectorAll('.day-tab').forEach(btn =>
    btn.onclick = () => { STATE.dayIdx = +btn.dataset.day; render(); });
}

function renderViewTabs() {
  document.querySelectorAll('.view-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === PREFS.view);
    btn.onclick = () => {
      PREFS.view = btn.dataset.view;
      if (PREFS.view === 'surfs') return goSurfs('list');
      STATE.expanded = null;
      STATE.reorder = false;
      savePrefs();
      render();
    };
  });
}

function spotRegions() {
  return ['all', ...[...new Set(BREAKS.map(b => b.region))].sort()];
}

function renderControls() {
  const el = $('#controls');
  const onSpots = PREFS.view === 'spots';
  const regions = spotRegions();
  el.innerHTML = onSpots ? `<div class="spot-filters">
      <label class="search-field"><span>Search</span><input id="spotSearch" value="${esc(PREFS.spotSearch)}" placeholder="Find a spot"></label>
      <label class="search-field region-field"><span>Region</span><select id="regionFilter">
        ${regions.map(r => `<option value="${esc(r)}" ${PREFS.regionFilter === r ? 'selected' : ''}>${r === 'all' ? 'All regions' : esc(r)}</option>`).join('')}
      </select></label>
    </div>` : '';
  const search = $('#spotSearch');
  if (search) search.oninput = () => {
    PREFS.spotSearch = search.value;
    STATE.expanded = null;   // close the open spot so the results show
    savePrefs();
    renderBreaks();
  };
  const regionFilter = $('#regionFilter');
  if (regionFilter) regionFilter.onchange = () => {
    PREFS.regionFilter = regionFilter.value;
    STATE.expanded = null;   // close the open spot so the results show
    savePrefs();
    renderBreaks();
  };
}

/* Swap a favourite with the one shown next to it on Home. Other spots can sit
   between the two in the saved order, so step through the favourites only. */
function moveBreak(id, dir) {
  const shown = PREFS.order.filter(x => PREFS.favs.includes(x));
  const other = shown[shown.indexOf(id) + dir];
  if (!other) return;
  const i = PREFS.order.indexOf(id), j = PREFS.order.indexOf(other);
  [PREFS.order[i], PREFS.order[j]] = [other, id];
  savePrefs(); render();
}

function surfHeadline(card, day) {
  if (!card?.best) return 'Keep an eye on the wind.';
  const b = card.break;
  const h = card.best;
  const size = sizeLabel(h.swellH, h.swellPer).text.toLowerCase();
  const read = surfSummary(h, b);
  const seed = `${b.id}|${day?.date || ''}`;
  if (h.score >= 7) return phrase('headlineGood', { spot: b.name, size, wind: read.wind }, seed);
  if (h.score >= 5.5) return phrase('headlineOk', { spot: b.name, size, wind: read.wind }, seed);
  return phrase('headlinePoor', { spot: b.name, size, wind: read.wind }, seed);
}

function renderHomeRead(cards, day) {
  const top = cards[0];
  if (!top?.best) return '';
  const h = top.best;
  const b = top.break;
  const read = surfSummary(h, b);
  const light = daylightHours(top, day);
  const hasWindow = goWindow(light).kind !== 'none';
  return `
    <section class="home-read">
      <span class="eyebrow">Daily surf read · ${fmtDay(day.date)} ${day.date.slice(8)}/${day.date.slice(5, 7)}</span>
      <h2>${surfHeadline(top, day)}</h2>
      <p>${hasWindow ? phrase('summary', {
        spot: b.name,
        window: windowShort(light).toLowerCase(),
        wind: read.wind,
        swell: read.swell,
      }, `${b.id}|${day?.date || ''}`) : phrase('noWindow', { wind: read.wind, swell: read.swell }, `${b.id}|${day?.date || ''}`)}</p>
      ${renderBoardCall(b, h, day)}
      <div class="today-strip">
        <div><span>Tide at ${fmtTime(h.time)}</span><b>${tideLine(h)}</b></div>
        <div><span>Model agreement</span><b class="${h.conf?.cls || ''}">${confText(h)}</b></div>
      </div>
    </section>`;
}

// Confidence wording from the multi-model spread (blank when only one model ran).
function confText(h) {
  const c = h?.conf;
  if (!c || c.cls === 'conf-unknown') return 'single model';
  return `${c.label}${c.n ? ` · ${c.n} models` : ''}`;
}
function confBadge(h) {
  const c = h?.conf;
  if (!c || c.cls === 'conf-unknown') return '';
  return `<span class="conf-badge ${c.cls}" title="Agreement across ${c.n} forecast models">${c.label} confidence</span>`;
}

function renderQuickRead(c, b, cur, day) {
  const co = components(b, cur);
  const bnd = band(cur.score);
  const read = surfSummary(cur, b);
  return `
    <section class="quick-read">
      <span>Quick overview</span>
      <h3>${ratingWord(bnd.cls)}: ${co.size.text} with ${read.wind} wind.</h3>
      <p>${windowShort(daylightHours(c, day))}. Swell is ${read.swell}, with ${co.clean.text.toLowerCase()} surface.${cur.tideState ? ` The tide is ${tideSentence(cur)}.` : ''}</p>
      ${renderBoardCall(b, cur, day)}
      ${ratingPills(cur)}
      ${confBadge(cur)}
      ${ASK_LIVE ? `<button class="cam-btn ask-why" type="button" data-ask="${cur.time}">Ask Claude about this</button>` : ''}
    </section>`;
}

function renderSpotOverview(c, b, cur, day, tide) {
  const hours = c.dayHours || [];
  const slotWindows = [[4, 6], [6, 8], [8, 10], [10, 12], [12, 14], [14, 16], [16, 18]];
  const slots = [];
  // a turn inside the two hours is the useful bit, otherwise how it starts out
  const slotTide = (start, end, h) => {
    const turn = c.tides.find(t => { const hr = +t.time.slice(11, 13); return hr >= start && hr < end; });
    return turn ? `${turn.type} tide at ${fmtTime(turn.time)}` : tideText(h);
  };
  const isToday = fmtDay(day.date) === 'Today';
  const curHour = cur ? +cur.time.slice(11, 13) : null;
  slotWindows.forEach(([start, end]) => {
    const block = hours.filter(h => {
      const hr = +h.time.slice(11, 13);
      return hr >= start && hr < end;
    });
    if (!block.length) return;
    const avg = block.reduce((sum, h) => sum + h.score, 0) / block.length;
    const first = block[0];
    const isNow = isToday && curHour >= start && curHour < end;
    const displayScore = isNow ? cur.score : avg;
    const cls = heatClass(displayScore);
    const slotRead = surfSummary(isNow ? cur : first, b);
    slots.push(`
      <article class="slot ${cls} ${isNow ? 'now' : ''}">
        <time>${String(start).padStart(2, '0')}-${String(end).padStart(2, '0')}</time>
        <div>
          <b>${ratingWord(band(displayScore).cls)}${isNow ? '<small class="slot-now">Now</small>' : ''}</b>
          <span><strong>Wind:</strong> ${slotRead.wind}</span>
          <span><strong>Swell:</strong> ${slotRead.swell}</span>
          <span><strong>Tide:</strong> ${slotTide(start, end, isNow ? cur : first)}</span>
        </div>
      </article>`);
  });
  const firstLight = day?.sunrise ? shiftTime(day.sunrise, -30) : null;
  const sunrise = day?.sunrise ? fmtTime(day.sunrise) : null;
  const sunset = day?.sunset ? fmtTime(day.sunset) : null;
  return `
    <section class="two-hour-overview" aria-label="Two hour overview">
      ${firstLight ? `<div class="sun-time first-light">First light ${firstLight}</div>` : ''}
      ${sunrise ? `<div class="sun-time sunrise">Sunrise ${sunrise}</div>` : ''}
      ${slots.join('')}
      ${sunset ? `<div class="sun-time sunset">Sunset ${sunset}</div>` : ''}
    </section>
    ${tide ? `<section class="tide-overview"><div class="detail-sub">Tide</div>${tide}</section>` : ''}
    <section class="detail-report">
      <div class="report-title">
        <h3>Detailed report</h3>
      </div>
    </section>`;
}

function renderSpotDayStrip(b) {
  const days = STATE.days.map((day, i) => ({
    day,
    i,
    card: day.breaks.find(c => c.break.id === b.id),
  })).filter(x => x.card?.best);
  if (days.length < 2) return '';
  return `
    <section class="spot-days" aria-label="${esc(b.name)} forecast days">
      <div class="spot-days-head">
        <span>Same spot</span>
        <b>${esc(b.name)}</b>
      </div>
      <div class="spot-day-list">
        ${days.map(({ day, i, card }) => {
          const best = card.best;
          const bnd = band(best.score);
          return `
            <button class="spot-day ${i === STATE.dayIdx ? 'active' : ''}" type="button"
              data-spot-day="${i}" data-spot-id="${esc(b.id)}">
              <span>${fmtDay(day.date)} ${day.date.slice(8)}/${day.date.slice(5, 7)}</span>
              <b>${ratingWord(bnd.cls)}</b>
              <em>${sizeLabel(best.swellH, best.swellPer).text} · ${windowShort(daylightHours(card, day))}${best.tideState ? ` · ${best.tideState.spoken}` : ''}</em>
            </button>`;
        }).join('')}
      </div>
    </section>`;
}

/* One spot as a row: what it's doing, a bar per daylight hour, and its window. */
function renderSpotRow(c, cur, day, { isToday, fav, expanded, reorder, first, last }) {
  const b = c.break;
  const light = daylightHours(c, day);
  return `
    <article class="break-card ${expanded ? 'open' : ''}" data-id="${b.id}">
      <div class="card-head">
        <button class="fav ${fav ? 'on' : ''}" data-fav aria-pressed="${fav}" aria-label="Save ${esc(b.name)} to Home">${fav ? '★' : '☆'}</button>
        <div class="card-main">
          <div class="bname">
            <button class="spot-open" type="button" aria-expanded="${expanded}">${esc(b.name)}</button>
            ${b.camStatus ? `<span class="cam-status ${b.camStatus === 'Online' ? 'online' : 'repair'}">${esc(b.camStatus)}</span>` : ''}
            ${b.oceanEye ? `<a class="cam-ico" data-cam href="https://oceaneye.co.za/spots/${b.oceanEye}/" target="_blank" rel="noopener" title="Live cam (Ocean Eye)" aria-label="Live cam">📹</a>` : ''}
          </div>
          <div class="spot-line">${sizeLabel(cur.swellH, cur.swellPer).text}, ${windSimple(cur, b)}</div>
          <div class="spot-line">${tideLine(cur)}</div>
        </div>
        ${reorder ? `<div class="reorder">
          <button class="rbtn" data-move="up" aria-label="Move ${esc(b.name)} up" ${first ? 'disabled' : ''}>▲</button>
          <button class="rbtn" data-move="down" aria-label="Move ${esc(b.name)} down" ${last ? 'disabled' : ''}>▼</button>
        </div>` : `<div class="card-side">
          ${hourBars(light, isToday ? cur.time : null)}
          <span class="spot-window">${windowShort(light)}</span>
        </div>`}
      </div>
      ${expanded ? renderDetail(c, b, cur, isToday, day) : ''}
    </article>`;
}

/* A bar per daylight hour: taller and greener is better surf. */
function hourBars(hours, nowTime) {
  return `<div class="hour-bars" aria-hidden="true">${hours.map(h =>
    `<i class="${heatClass(h.score)}${h.time === nowTime ? ' now' : ''}" style="height:${Math.round(clamp(h.score, 1, 10) * 10)}%"></i>`).join('')}</div>`;
}

/* All Spots: provinces and their areas keep the order of the spot list, and the
   spots inside each area run A to Z. An area is only named when its province has
   more than one, counting spots the search has hidden so headings stay put. */
function groupSpots(cards) {
  const uniq = xs => [...new Set(xs)];
  return uniq(BREAKS.map(b => b.region)).map(region => {
    const zones = uniq(BREAKS.filter(b => b.region === region).map(b => b.zone));
    return {
      region,
      areas: zones.map(zone => ({
        title: zones.length > 1 ? zone || 'Other spots' : '',
        cards: cards.filter(c => c.break.region === region && c.break.zone === zone)
          .sort((a, b) => a.break.name.localeCompare(b.break.name)),
      })).filter(a => a.cards.length),
    };
  }).filter(g => g.areas.length);
}

function renderBreaks() {
  const day = STATE.days[STATE.dayIdx];
  const list = $('#breakList');
  const isToday = fmtDay(day.date) === 'Today';
  const isHome = PREFS.view !== 'spots';

  // Home uses the user's saved order and keeps its daily read scoped to favourites.
  const byId = Object.fromEntries(day.breaks.map(c => [c.break.id, c]));
  const orderedCards = PREFS.order.map(id => byId[id]).filter(Boolean);
  let cards = [...orderedCards];
  const isFav = id => PREFS.favs.includes(id);
  if (isHome) {
    cards = cards.filter(c => isFav(c.break.id));
  } else {
    const q = PREFS.spotSearch.trim().toLowerCase();
    cards = cards.filter(c => {
      const b = c.break;
      const regionOk = PREFS.regionFilter === 'all' || b.region === PREFS.regionFilter;
      const haystack = `${b.name} ${b.region} ${b.zone || ''}`.toLowerCase();
      return regionOk && (!q || haystack.includes(q));
    });
  }
  const readPool = isHome ? cards : day.breaks;
  const recommendedCards = [...readPool]
    .filter(c => c?.best)
    .sort((a, b) => (b.best?.score ?? 0) - (a.best?.score ?? 0));

  if (!cards.length) {
    list.innerHTML = isHome ? `
      ${renderHomeRead(recommendedCards, day)}
      ${surfPrompt()}
      <section class="empty-state">
        <h2>Your Home is ready</h2>
        <p>Star spots from All Spots and they will live here.</p>
        <button class="cam-btn primary" id="showAllSpots" type="button">Browse all spots</button>
      </section>` : `
      <section class="empty-state">
        <h2>No spots found</h2>
        <p>Try a different search or region.</p>
      </section>`;
    const showAll = $('#showAllSpots');
    if (showAll) showAll.onclick = () => { PREFS.view = 'spots'; savePrefs(); render(); };
    wireSurfPrompt(list);
    return;
  }

  // current reading if today, otherwise the day's best window
  const reading = c => isToday ? c.dayHours[nowIndex(c.dayHours)] : c.best;
  const row = (c, i, all) => {
    const cur = reading(c);
    if (!cur) return '';
    return renderSpotRow(c, cur, day, {
      isToday, fav: isFav(c.break.id), expanded: STATE.expanded === c.break.id,
      reorder: isHome && STATE.reorder, first: i === 0, last: i === all.length - 1,
    });
  };
  const when = isToday && reading(cards[0]) ? `Now, ${fmtTime(reading(cards[0]).time)}` : 'At each best hour';
  if (isHome) {
    list.innerHTML = `
      ${renderHomeRead(recommendedCards, day)}
      ${surfPrompt()}
      <div class="spots-head">
        <h2>Your spots</h2><span>${when}</span>
        ${cards.length > 1 ? `<button class="tool-btn" id="reorderBtn" type="button">${STATE.reorder ? 'Done' : 'Reorder'}</button>` : ''}
      </div>
      <div class="spot-rows">${cards.map(row).join('')}</div>`;
  } else {
    list.innerHTML = groupSpots(cards).map(({ region, areas }, i) => `
      <div class="spots-head"><h2>${esc(region)}</h2>${i === 0 ? `<span>${when}</span>` : ''}</div>
      ${areas.map(a => `${a.title ? `<h3 class="area-head">${esc(a.title)}</h3>` : ''}
      <div class="spot-rows">${a.cards.map(row).join('')}</div>`).join('')}`).join('');
  }
  wireSurfPrompt(list);
  const reorderBtn = $('#reorderBtn');
  if (reorderBtn) reorderBtn.onclick = () => { STATE.reorder = !STATE.reorder; renderBreaks(); };

  // stash the open card's day data for the metric-graph taps
  STAT_DETAIL = null;
  if (STATE.expanded) {
    const oc = cards.find(c => c.break.id === STATE.expanded);
    if (oc) {
      const ocur = isToday ? oc.dayHours[nowIndex(oc.dayHours)] : oc.best;
      if (ocur) STAT_DETAIL = { id: oc.break.id, hours: daylightHours(oc, day), cur: ocur, isToday, card: oc };
    }
  }

  list.querySelectorAll('.break-card').forEach(card => {
    const id = card.dataset.id;
    if (STAT_DETAIL?.id === id) mountSpotMap(card, STAT_DETAIL);
    card.querySelector('.spot-open').onclick = () => {
      // keep the tapped row where it is, even when a card above it closes
      const top = card.getBoundingClientRect().top;
      STATE.expanded = STATE.expanded === id ? null : id;
      render();
      const again = list.querySelector(`.break-card[data-id="${CSS.escape(id)}"]`);
      if (!again) return;
      window.scrollBy(0, again.getBoundingClientRect().top - top);
      again.querySelector('.spot-open').focus({ preventScroll: true });
    };
    card.querySelectorAll('.rbtn').forEach(btn => btn.onclick = e => {
      e.stopPropagation();
      moveBreak(id, btn.dataset.move === 'up' ? -1 : 1);
    });
    const fav = card.querySelector('[data-fav]');
    if (fav) fav.onclick = e => { e.stopPropagation(); toggleFav(id); };

    // tap a stat block → toggle a graph of that value through the day
    const statBtns = card.querySelectorAll('[data-metric]');
    statBtns.forEach(btn => btn.onclick = e => {
      e.stopPropagation();
      const wrap = card.querySelector('[data-stat-graph]');
      if (!wrap || !STAT_DETAIL || STAT_DETAIL.id !== id) return;
      const key = btn.dataset.metric;
      const isOpen = wrap.dataset.open === key && !wrap.hidden;
      statBtns.forEach(x => x.classList.remove('active'));
      if (isOpen) { wrap.hidden = true; wrap.dataset.open = ''; wrap.innerHTML = ''; return; }
      wrap.hidden = false;
      wrap.dataset.open = key;
      btn.classList.add('active');
      wrap.innerHTML = metricGraph(STAT_DETAIL.hours, key, STAT_DETAIL.cur, STAT_DETAIL.isToday, wrap.clientWidth);
    });
    // tap a square in the factor grid → show its numbers, tap again to clear
    const cells = card.querySelectorAll('[data-cell]');
    cells.forEach(btn => btn.onclick = () => {
      if (STAT_DETAIL?.id !== id) return;
      const { cell: key, time } = btn.dataset;
      const again = btn.getAttribute('aria-pressed') === 'true';
      cells.forEach(x => x.setAttribute('aria-pressed', 'false'));
      btn.setAttribute('aria-pressed', String(!again));
      STATE.cell = again ? null : { id, key, time };
      const { card: c } = STAT_DETAIL;
      card.querySelector('[data-cell-read]').innerHTML = again ? CELL_HINT
        : cellReadout(c.break, c.dayHours.find(h => h.time === time), key);
    });
    // switch the hour-by-hour table between words and numbers
    const viewBtns = card.querySelectorAll('[data-table-view]');
    viewBtns.forEach(btn => btn.onclick = () => {
      const view = btn.dataset.tableView;
      if (view === PREFS.tableView) return;
      const from = card.querySelector(`[data-table="${PREFS.tableView}"]`);
      const to = card.querySelector(`[data-table="${view}"]`);
      const along = from.scrollLeft / ((from.scrollWidth - from.clientWidth) || 1);
      PREFS.tableView = view;
      savePrefs();
      from.hidden = true;
      to.hidden = false;
      to.scrollLeft = along * (to.scrollWidth - to.clientWidth);   // stay near the same hours
      viewBtns.forEach(x => {
        x.classList.toggle('on', x === btn);
        x.setAttribute('aria-pressed', String(x === btn));
      });
    });
    // ask Claude about the rating on show
    const why = card.querySelector('[data-ask]');
    if (why) why.onclick = () => openAsk(`Why is ${STAT_DETAIL.card.break.name} rated like this at ${fmtTime(why.dataset.ask)} on ${askDay(day.date)}, and what would make it better?`);
    // let the cam link open in a new tab without toggling the card
    const cam = card.querySelector('[data-cam]');
    if (cam) cam.onclick = e => e.stopPropagation();
    // pop the cam out into its own signed-in window, docked to the right
    const pop = card.querySelector('[data-popcam]');
    if (pop) pop.onclick = () => {
      const w = 540, h = 680;
      const left = Math.max(0, (screen.availWidth || 1280) - w - 20);
      window.open(pop.dataset.popcam, 'oceaneye_cam',
        `popup=yes,width=${w},height=${h},left=${left},top=80`);
    };
  });
  list.querySelectorAll('[data-spot-day]').forEach(btn => btn.onclick = e => {
    e.stopPropagation();
    STATE.dayIdx = +btn.dataset.spotDay;
    STATE.expanded = btn.dataset.spotId;
    render();
  });
}

function renderDetail(c, b, cur, isToday, day) {
  /* --- hard numbers --- */
  // A stat block. Pass a metric key to make it tappable — it opens a graph of
  // that value across the day (wired up in renderBreaks).
  const stat = (k, v, metric) => metric
    ? `<button class="stat tappable" type="button" data-metric="${metric}" title="Tap to graph ${k.toLowerCase()} through the day"><span class="sk">${k}</span><span class="sv">${v}</span></button>`
    : `<div class="stat"><span class="sk">${k}</span><span class="sv">${v}</span></div>`;
  const stats = `
    <h3 class="stat-time">${isToday ? 'Now' : 'Conditions'}, ${fmtTime(cur.time)}</h3>
    <div class="stat-grid">
      ${stat('Swell', `${cur.swellH.toFixed(1)} m`, 'swellH')}
      ${stat('Period', `${Math.round(cur.swellPer)} s`, 'swellPer')}
      ${stat('Swell dir', `${compass(cur.swellDir)} ${Math.round(cur.swellDir)}°`, 'swellDir')}
      ${stat('Total sea', `${cur.waveH.toFixed(1)} m`, 'waveH')}
      ${stat('Wind', `${compass(cur.windDir)} ${Math.round(cur.windSpd)} km/h`, 'windSpd')}
      ${stat('Gusts', `${Math.round(cur.gust)} km/h`, 'gust')}
      ${stat('Water', cur.waterTemp != null ? `${Math.round(cur.waterTemp)}°C` : '—', cur.waterTemp != null ? 'waterTemp' : null)}
      ${stat(isToday ? 'Tide now' : `Tide ${fmtTime(cur.time)}`, cur.tide != null ? `${tideHeight(cur.tide)}${cur.tideState ? `<small>${cur.tideState.text}</small>` : ''}` : '—', cur.tide != null ? 'tide' : null)}
      ${stat('Window', windowShort(daylightHours(c, day)))}
    </div>
    <div class="stat-hint">Tap any value above to see how it changes through the day.</div>
    <div class="stat-graph" data-stat-graph hidden></div>`;

  /* --- tide mini-graph for the day --- */
  const tide = tideGraph(c, cur, isToday);

  const table = hourTable(b, daylightHours(c, day));

  /* --- conditions-through-the-day graph + factor breakdown --- */
  const graph = qualityGraph(c, b, day, cur, isToday);
  const matrix = factorMatrix(c, b, day);

  const daylight = (day?.sunrise && day?.sunset)
    ? `☀ ${fmtTime(day.sunrise)} – ${fmtTime(day.sunset)}` : '';

  return `
    <div class="detail">
      <div class="detail-top">
        ${spotMapPanel(b)}
        <div class="detail-now">
          ${stats}
          ${renderQuickRead(c, b, cur, day)}
        </div>
      </div>
      ${renderSpotOverview(c, b, cur, day, tide)}
      ${camPanel(b)}
      ${graph}
      ${matrix}
      ${table}
      <div class="detail-meta">
        <div><b>Faces</b> ${compass(profileForHour(b, cur).facing)} (${Math.round(profileForHour(b, cur).facing)}°) · <b>Offshore</b> ${compass(offshoreOf(profileForHour(b, cur)))}${profileForHour(b, cur).bestSwell != null ? ` · <b>Best swell</b> ${compass(profileForHour(b, cur).bestSwell)}` : ''} ${daylight ? '· ' + daylight : ''}</div>
        <div class="note">${b.note}</div>
      </div>
      ${renderSpotDayStrip(b)}
    </div>`;
}

/* daylight hours for a break-day */
function daylightHours(c, day) {
  const srH = day?.sunrise ? +day.sunrise.slice(11, 13) : 5;
  const ssH = day?.sunset ? +day.sunset.slice(11, 13) : 18;
  return c.dayHours.filter(h => { const hr = +h.time.slice(11, 13); return hr >= srH && hr <= ssH; });
}

/* TAPPABLE STAT METRICS — each maps a per-hour data key to how it's drawn and
   labelled when the user taps the stat block to see it across the day. */
const STAT_METRICS = {
  swellH:    { label: 'Swell height',    color: '#1f9c83', fmt: v => `${v.toFixed(1)} m`,        axis: v => v.toFixed(1) },
  swellPer:  { label: 'Period',          color: '#2d7dd2', fmt: v => `${Math.round(v)} s`,       axis: v => Math.round(v) },
  swellDir:  { label: 'Swell direction', color: '#7b61ff', dir: true, fmt: v => `${compass(v)} ${Math.round(v)}°`, axis: v => `${Math.round(v)}°` },
  waveH:     { label: 'Total sea',       color: '#0d6b4f', fmt: v => `${v.toFixed(1)} m`,        axis: v => v.toFixed(1) },
  windSpd:   { label: 'Wind speed',      color: '#d7855d', fmt: v => `${Math.round(v)} km/h`,    axis: v => Math.round(v) },
  gust:      { label: 'Gusts',           color: '#e6973a', fmt: v => `${Math.round(v)} km/h`,    axis: v => Math.round(v) },
  waterTemp: { label: 'Water temp',      color: '#d94f45', fmt: v => `${Math.round(v)}°C`,       axis: v => Math.round(v) + '°' },
  tide:      { label: 'Tide',            color: '#2d7dd2', fmt: v => `${v.toFixed(1)} m`,         axis: v => v.toFixed(1) },
};

/* Charts scale with their box, so draw them on a narrower canvas on phones or the
   labels shrink with it. */
const WIDE = window.matchMedia('(min-width: 700px)');
const FULL = window.matchMedia('(min-width: 1060px)');   // iPad on its side
[WIDE, FULL].forEach(q => q.addEventListener('change', () => { if (STATE.days.length && !OWN_PAGE()) renderBreaks(); }));
const chartWidth = wide => FULL.matches ? 1100 : WIDE.matches ? wide : 350;

/* Line graph of a single metric across the day's daylight hours. Returns an SVG
   string, drawn on tap of a stat block, `width` being the room it has. Auto-scales the y-axis to the data. */
function metricGraph(hours, key, cur, isToday, width) {
  const cfg = STAT_METRICS[key];
  if (!cfg) return '';
  const pts = hours
    .map(h => ({ time: h.time, v: h[key] }))
    .filter(p => p.v != null && !Number.isNaN(p.v));
  if (pts.length < 3) return `<div class="mg-empty">Not enough data to graph ${cfg.label.toLowerCase()} today.</div>`;

  const vals = pts.map(p => p.v);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (max - min < 1e-6) { max += 1; min -= 1; }          // flat-line guard
  const padV = (max - min) * 0.15;
  min -= padV; max += padV;
  const span = max - min || 1;

  const W = clamp(width, 350, 700), H = 165, padL = 48, padR = 14, padTop = 26, padBot = 26;
  const plotW = W - padL - padR, plotH = H - padTop - padBot, baseY = padTop + plotH;
  const X = i => padL + (pts.length === 1 ? plotW / 2 : i / (pts.length - 1) * plotW);
  const Y = v => padTop + (1 - (v - min) / span) * plotH;

  const line = pts.map((p, i) => `${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
  const area = `${padL},${baseY.toFixed(1)} ${line} ${(padL + plotW).toFixed(1)},${baseY.toFixed(1)}`;

  // y grid + axis labels at low / mid / high
  const axis = [max - padV, (max + min) / 2, min + padV].map(v =>
    `<line x1="${padL}" y1="${Y(v).toFixed(1)}" x2="${W - padR}" y2="${Y(v).toFixed(1)}" class="mg-grid"/>
     <text x="${padL - 6}" y="${(Y(v) + 4).toFixed(1)}" class="mg-axis" text-anchor="end">${cfg.axis(v)}</text>`
  ).join('');

  const ticks = pts.map((p, i) => ({ p, i }))
    .filter(o => +o.p.time.slice(11, 13) % 3 === 0)
    .map(o => `<text x="${X(o.i).toFixed(1)}" y="${H - 6}" class="mg-tick" text-anchor="middle">${o.p.time.slice(11, 13)}h</text>`)
    .join('');

  const dots = pts.map((p, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="2.2" class="mg-dot" style="fill:${cfg.color}"/>`).join('');

  let nowM = '';
  if (isToday) {
    const ni = pts.findIndex(p => p.time === cur.time);
    if (ni >= 0) {
      const nx = X(ni).toFixed(1);
      nowM = `<line x1="${nx}" y1="${(padTop - 6).toFixed(1)}" x2="${nx}" y2="${baseY.toFixed(1)}" class="mg-now"/>
        <circle cx="${nx}" cy="${Y(pts[ni].v).toFixed(1)}" r="4" class="mg-nowpt" style="fill:${cfg.color}"/>
        <text x="${nx}" y="${(padTop - 11).toFixed(1)}" class="mg-nowt" text-anchor="middle">now</text>`;
    }
  }

  const hi = pts.reduce((a, p) => (p.v > a.v ? p : a), pts[0]);
  const lo = pts.reduce((a, p) => (p.v < a.v ? p : a), pts[0]);
  const curVal = cur[key] != null && !Number.isNaN(cur[key]) ? cfg.fmt(cur[key]) : '—';

  return `
    <div class="mg-head">
      <span class="mg-title"><i style="background:${cfg.color}"></i>${cfg.label} through the day</span>
      <span class="mg-cur">${isToday ? 'Now' : 'Best'}: ${curVal}</span>
    </div>
    <svg class="mg-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${cfg.label} by time of day">
      ${axis}
      <polyline points="${area}" class="mg-area" style="fill:${cfg.color}"/>
      <polyline points="${line}" class="mg-line" style="stroke:${cfg.color}"/>
      ${dots}${nowM}${ticks}
    </svg>
    <div class="mg-foot">High ${cfg.fmt(hi.v)} at ${fmtTime(hi.time)} · Low ${cfg.fmt(lo.v)} at ${fmtTime(lo.time)}</div>`;
}

/* CONDITIONS THROUGH THE DAY — a quality curve (0–10) across daylight so you can
   read the SHAPE of the day against your own schedule: when it's good, and how
   long it holds. No single "best hour" — you decide based on when you can get there. */
function qualityGraph(c, b, day, cur, isToday) {
  const hours = daylightHours(c, day);
  if (hours.length < 3) return '';

  const N = hours.length;
  const hasTide = hours.every(h => h.tide != null);
  const tideH = hasTide ? 40 : 0;            // tide strip under the ratings
  const W = chartWidth(760), H = 245 + tideH, padL = 72, padR = 18, padTop = 18, padBot = 34 + tideH;
  const plotW = W - padL - padR;
  const plotH = H - padTop - padBot;
  const x = i => padL + (N === 1 ? plotW / 2 : i / (N - 1) * plotW);
  const y = score => padTop + (1 - clamp(score, 0, 10) / 10) * plotH;
  const scores = hours.map(h => factorScores(b, h));

  const bands = [
    { from: 8.5, to: 10,  label: 'Excellent', cls: 'excellent' },
    { from: 7.0, to: 8.5, label: 'Good',      cls: 'good' },
    { from: 5.5, to: 7.0, label: 'OK',        cls: 'ok' },
    { from: 4.0, to: 5.5, label: 'Fair',      cls: 'fair' },
    { from: 0.0, to: 4.0, label: 'Poor',      cls: 'poor' },
  ];

  const bandRects = bands.map(band => {
    const yy = y(band.to);
    const hh = y(band.from) - y(band.to);
    return `<rect x="${padL}" y="${yy.toFixed(1)}" width="${plotW}" height="${hh.toFixed(1)}" class="q-band ${band.cls}"/>`;
  }).join('');

  const yAxis = bands.map(band => {
    const yy = (y(band.from) + y(band.to)) / 2 + 4;
    return `<text x="${padL - 8}" y="${yy.toFixed(1)}" class="q-ylabel" text-anchor="end">${band.label}</text>`;
  }).join('') + [4, 5.5, 7, 8.5].map(v =>
    `<line x1="${padL}" y1="${y(v).toFixed(1)}" x2="${W - padR}" y2="${y(v).toFixed(1)}" class="q-grid"/>`
  ).join('');

  const ticks = hours.map((h, i) => {
    const hr = +h.time.slice(11, 13);
    const tick = hr % 2 === 0 ? `<text x="${x(i).toFixed(1)}" y="${H - 8}" class="q-tick" text-anchor="middle">${hr}h</text>` : '';
    return `${tick}<line x1="${x(i).toFixed(1)}" y1="${padTop}" x2="${x(i).toFixed(1)}" y2="${H - padBot}" class="q-vgrid"/>`;
  }).join('');

  const series = [
    { key: 'wind',    label: 'Wind dir',    colour: '#49a7ff', width: 2.0, dash: '' },
    { key: 'speed',   label: 'Wind speed',  colour: '#8ad7ff', width: 2.0, dash: '5 4' },
    { key: 'swell',   label: 'Swell',       colour: '#36d399', width: 2.0, dash: '' },
    { key: 'surface', label: 'Surface',     colour: '#b6f36c', width: 2.0, dash: '' },
    { key: 'spacing', label: 'Spacing',     colour: '#ffd166', width: 2.0, dash: '4 4' },
    { key: 'size',    label: 'Size',        colour: '#ff8a5c', width: 2.0, dash: '' },
  ];

  const lines = series.map(s => {
    const pts = scores.map((sc, i) => `${x(i).toFixed(1)},${y(sc[s.key]).toFixed(1)}`).join(' ');
    const dash = s.dash ? `stroke-dasharray:${s.dash};` : '';
    return `<polyline points="${pts}" class="q-varline ${s.key}" style="stroke:${s.colour};stroke-width:${s.width};${dash}"/>`;
  }).join('');

  let nowM = '';
  if (isToday) {
    const ni = hours.findIndex(h => h.time === cur.time);
    if (ni >= 0) {
      const nx = x(ni).toFixed(1);
      nowM = `<line x1="${nx}" y1="${padTop}" x2="${nx}" y2="${H - padBot}" class="q-now"/>
        <text x="${nx}" y="${padTop - 5}" class="q-nowt" text-anchor="middle">now</text>`;
    }
  }

  // Tide has no good or bad, so it gets its own strip instead of a rating line.
  let tideStrip = '';
  if (hasTide) {
    const vals = hours.map(h => h.tide);
    const lo = Math.min(...vals), span = (Math.max(...vals) - lo) || 1;
    const bot = H - 30, top = H - padBot + 10;
    const pts = hours.map((h, i) => `${x(i).toFixed(1)},${(bot - 3 - (h.tide - lo) / span * (bot - top - 3)).toFixed(1)}`).join(' ');
    tideStrip = `<polygon points="${padL},${bot} ${pts} ${W - padR},${bot}" class="tide-area"/>
      <polyline points="${pts}" class="tide-line q-tide"/>
      <text x="${padL - 8}" y="${(top + bot) / 2 + 4}" class="q-ylabel" text-anchor="end">Tide</text>`;
  }

  const legend = series.map(s =>
    `<span class="q-legend-item"><i style="background:${s.colour}"></i>${s.label}</span>`
  ).join('');

  return `
    <div class="detail-sub">Condition overlap graph</div>
    <div class="go-cap">${overlapSummary(hours, scores)}</div>
    <svg class="q-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Surf conditions by time">
      ${bandRects}${ticks}${yAxis}
      <line x1="${padL}" y1="${padTop}" x2="${padL}" y2="${H - padBot}" class="q-axis"/>
      <line x1="${padL}" y1="${H - padBot}" x2="${W - padR}" y2="${H - padBot}" class="q-axis"/>
      ${lines}${tideStrip}${nowM}
    </svg>
    <div class="q-legend">${legend}</div>
    <div class="go-legend">Use the lines to see which factor is helping or spoiling each hour.</div>`;
}

function overlapWindow(hours, scores, threshold) {
  let bestStart = -1, bestEnd = -1, curStart = -1;
  for (let i = 0; i <= scores.length; i++) {
    if (i < scores.length && scores[i].aligned >= threshold) {
      if (curStart < 0) curStart = i;
    } else if (curStart >= 0) {
      if (i - curStart > bestEnd - bestStart) { bestStart = curStart; bestEnd = i; }
      curStart = -1;
    }
  }
  if (bestStart < 0) return null;
  const start = fmtTime(hours[bestStart].time);
  const endHr = +hours[bestEnd - 1].time.slice(11, 13) + 1;
  return { start, end: `${String(endHr).padStart(2, '0')}:00`, dur: bestEnd - bestStart };
}

function overlapSummary(hours, scores) {
  const good = overlapWindow(hours, scores, 7);
  if (good) return `🟢 <b>All lined up ${good.start}–${good.end}</b> (~${good.dur}h)`;
  const ok = overlapWindow(hours, scores, 5.5);
  if (ok) return `🟡 Mostly workable ${ok.start}–${ok.end} (~${ok.dur}h) — one factor is holding it back`;
  return '🔴 No proper overlap today — at least one key factor stays poor.';
}

/* Longest contiguous "go" window in the day's daylight hours, by quality level.
   Returns { kind:'good'|'ok'|'none', start, end, dur }. */
function goWindow(hours) {
  const run = (thr) => {
    let bs = -1, be = -1, cs = -1;
    for (let i = 0; i <= hours.length; i++) {
      if (i < hours.length && hours[i].score >= thr) { if (cs < 0) cs = i; }
      else { if (cs >= 0 && i - cs > be - bs) { bs = cs; be = i; } cs = -1; }
    }
    return bs < 0 ? null : { s: bs, e: be - 1 };
  };
  const fmt = (r) => {
    const start = fmtTime(hours[r.s].time);
    const endHr = (+hours[r.e].time.slice(11, 13) + 1);     // through the end of the last good hour
    const end = `${String(endHr).padStart(2, '0')}:00`;
    return { start, end, dur: r.e - r.s + 1 };
  };
  const good = run(7);
  if (good) return { kind: 'good', ...fmt(good) };
  const ok = run(5.5);
  if (ok) return { kind: 'ok', ...fmt(ok) };
  return { kind: 'none' };
}

/* Caption above the curve (rich). */
function windowSummary(hours) {
  const w = goWindow(hours);
  if (w.kind === 'good') return `🟢 <b>Good ${w.start}–${w.end}</b> (~${w.dur}h)`;
  if (w.kind === 'ok')   return `🟡 Rideable ${w.start}–${w.end} (~${w.dur}h) — never quite "good"`;
  return '🔴 Marginal / blown out all day.';
}

/* Short window label for cards / stats (no single-hour pick). */
function windowShort(hours) {
  const w = goWindow(hours);
  if (w.kind === 'good') return `Good ${w.start}–${w.end}`;
  if (w.kind === 'ok')   return `OK ${w.start}–${w.end}`;
  return 'No good window';
}

/* Colour step for a 0–10 score, shared by the hourly bars, slots and factor grid. */
function heatClass(score) {
  if (score >= 8.5) return 'best';
  if (score >= 7) return 'good';
  if (score >= 5.5) return 'ok';
  if (score >= 4) return 'watch';
  return 'poor';
}

/* FACTOR BY FACTOR — every indicator stacked on the same hourly timeline so you
   can scan DOWN a column to see WHY a time is good or bad and how long each factor
   holds. (No "best hour" pick — that's what the curve above is for.) */
function factorMatrix(c, b, day) {
  const hours = daylightHours(c, day);
  if (hours.length < 3) return '';
  const scores = hours.map(h => factorScores(b, h));
  const N = hours.length;
  const cell = (key, label, h, sc) => {
    const picked = STATE.cell?.id === b.id && STATE.cell.key === key && STATE.cell.time === h.time;
    const tide = key === 'tide';
    const cls = tide ? `tide ${h.tideState?.level || ''}` : heatClass(sc[key]);
    return `<button type="button" class="gm-cell ${cls}" data-cell="${key}" data-time="${h.time}"
      aria-pressed="${picked}" aria-label="${label} ${fmtTime(h.time)}, ${tide ? tideText(h) : cls}">${tide ? h.tideState?.arrow || '' : ''}</button>`;
  };
  const head = hours.map(h => `<div class="gm-h">${+h.time.slice(11, 13)}</div>`).join('');
  const body = FACTOR_GROUPS.map(group => group.map(({ key, label }) =>
    `<div class="gm-label">${label}</div>` +
    hours.map((h, i) => cell(key, label, h, scores[i])).join('')
  ).join('')).join('<div class="gm-gap"></div>');
  const pickedHour = STATE.cell?.id === b.id && hours.find(h => h.time === STATE.cell.time);
  return `
    <div class="detail-sub">Factor by factor</div>
    <div class="go-matrix-wrap">
      <div class="go-matrix" style="grid-template-columns:66px repeat(${N},minmax(26px,1fr))">
        <div class="gm-corner"></div>${head}
        ${body}
      </div>
    </div>
    <div class="gm-read" data-cell-read aria-live="polite">${pickedHour ? cellReadout(b, pickedHour, STATE.cell.key) : CELL_HINT}</div>
    <div class="go-legend"><span class="lg best"></span>best <span class="lg good"></span>good <span class="lg ok"></span>ok <span class="lg watch"></span>watch <span class="lg poor"></span>poor <span class="lg-note">Scan down a column to see what's limiting it. Tide isn't rated: darker blue is higher water, arrows show which way it's moving.</span></div>`;
}

const degrees = v => `${compass(v)} ${Math.round(v) % 360}°`;
const windChop = h => Math.max(0, h.waveH - h.swellH);

/* The factors in reading order, grouped by swell, wind and tide. The grid and both
   versions of the hour-by-hour table share this, so their rows always line up.
   `word` picks the readout from components(); `number` is the value behind it, with
   its unit on the row label so the cells stay quick to scan. */
const FACTOR_GROUPS = [
  [
    { key: 'size',    label: 'Swell size', word: 'size',    unit: 'm',      number: h => h.swellH.toFixed(1) },
    { key: 'swell',   label: 'Swell dir',  word: 'peel',    unit: '',       number: h => degrees(h.swellDir) },
    { key: 'spacing', label: 'Spacing',    word: 'spacing', unit: 's',      number: h => h.swellPer.toFixed(1) },
  ],
  [
    { key: 'speed',   label: 'Wind speed', word: 'windSpd', unit: 'km/h',   number: h => Math.round(h.windSpd) },
    { key: 'wind',    label: 'Wind dir',   word: 'windDir', unit: '',       number: h => degrees(h.windDir) },
    { key: 'surface', label: 'Surface',    word: 'clean',   unit: 'm chop', number: h => windChop(h).toFixed(1) },
  ],
  [
    { key: 'tide',    label: 'Tide',       word: null,      unit: 'm',
      number: h => h.tide == null ? '—' : tideHeight(h.tide).replace(' m', '') },
  ],
];
const FACTOR_LABELS = Object.fromEntries(FACTOR_GROUPS.flat().map(f => [f.key, f.label]));

/* HOUR BY HOUR — time runs along the x-axis and factors are rows, matching the grid.
   Both versions are drawn and one is hidden, so switching doesn't redraw the card. */
function hourTable(b, hours) {
  const comps = hours.map(h => components(b, h));
  const head = `<tr><th class="rl">Time</th>${hours.map(h => `<th>${fmtTime(h.time)}</th>`).join('')}</tr>`;
  const version = view => {
    const numbers = view === 'numbers';
    const row = f => {
      const unit = numbers && f.unit ? ` <small>${f.unit}</small>` : '';
      const cells = hours.map((h, i) => {
        const word = f.word ? comps[i][f.word] : { text: tideText(h), cls: '' };
        return `<td class="${word.cls}">${numbers ? f.number(h) : word.text}</td>`;
      }).join('');
      return `<tr><td class="rl">${f.label}${unit}</td>${cells}</tr>`;
    };
    return `
    <div class="hr-table-wrap" data-table="${view}" ${PREFS.tableView === view ? '' : 'hidden'}>
      <table class="hr-table hr-wide ${view}">
        <thead>${head}</thead>
        ${FACTOR_GROUPS.map(group => `<tbody>${group.map(row).join('')}</tbody>`).join('')}
      </table>
    </div>`;
  };
  const tab = (view, label) => `<button class="seg-btn ${PREFS.tableView === view ? 'on' : ''}" type="button"
    data-table-view="${view}" aria-pressed="${PREFS.tableView === view}">${label}</button>`;
  return `
    <div class="hr-head">
      <div class="detail-sub">Hour by hour</div>
      <div class="seg" role="group" aria-label="Show the table in">${tab('words', 'Words')}${tab('numbers', 'Numbers')}</div>
    </div>
    ${version('words')}${version('numbers')}`;
}

const CELL_HINT = 'Tap any square to see its numbers.';

/* The numbers behind one square of the factor grid. */
function cellReadout(b, h, key) {
  const p = profileForHour(b, h), co = components(b, h);
  const offshore = offshoreOf(p);
  const kmh = v => `${Math.round(v)} km/h`;
  const read = {
    wind:    () => [degrees(h.windDir), co.windDir.text,
      `${Math.round(angleDiff(h.windDir, offshore))}° away from straight offshore (${degrees(offshore)})`],
    speed:   () => [kmh(h.windSpd), co.windSpd.text.split(' · ')[0], `Gusting ${kmh(h.gust)}`],
    swell:   () => [degrees(h.swellDir), co.peel.text,
      `${Math.round(angleDiff(h.swellDir, p.facing))}° off straight onto the beach, ${h.swellPer.toFixed(1)} s period`],
    surface: () => [`${windChop(h).toFixed(1)} m wind chop`, co.clean.text,
      `Wind ${degrees(h.windDir)} at ${kmh(h.windSpd)}`],
    spacing: () => [`${h.swellPer.toFixed(1)} s`, co.spacing.text, 'Time between waves'],
    size:    () => [`${h.swellH.toFixed(1)} m swell`, co.size.text,
      `About ${faceHeight(h.swellH, h.swellPer).toFixed(1)} m wave faces`],
    tide:    () => h.tide == null ? ['—', 'No tide data', ''] : [tideHeight(h.tide), tideText(h),
      [h.tideState?.at, h.tideState?.next].filter(Boolean)
        .map(t => `${turnText(t)} (${tideHeight(t.v)})`).join(', then ')],
  }[key];
  const [value, word, note] = read();
  const score = key === 'tide' ? '' : ` · ${factorScores(b, h)[key].toFixed(1)}/10`;
  return `<span class="gm-read-k">${FACTOR_LABELS[key]} at ${fmtTime(h.time)}${score}</span>
    <b>${value} <em>${word}</em></b><span>${note}</span>`;
}

/* Live cam (Ocean Eye). The feed is login-gated and browsers block the login from
   carrying into a cross-origin iframe, so the reliable path is a real pop-out window
   (first-party, where you're signed in). */
function camPanel(b) {
  if (!b.oceanEye) return '';
  const url = `https://oceaneye.co.za/spots/${b.oceanEye}/`;
  return `
    <div class="cam">
      <button class="cam-btn primary" data-popcam="${url}">📹 Watch Ocean Eye Cams</button>
    </div>`;
}

/* ------------------------- animated spot map ----------------------------- */

const hasSpotMap = b => BASE_BREAKS.some(s => s.id === b.id);

function spotMapPanel(b) {
  if (!hasSpotMap(b)) return '';
  return `
    <section class="spot-map" data-spot-map aria-label="Swell and wind map">
      <h3>Swell and wind map</h3>
      <div class="map-box">
        <img src="maps/${b.id}.webp" alt="Satellite photo of the coast around ${esc(b.name)}, north up" />
        <canvas aria-hidden="true"></canvas>
        <div class="map-open" data-map-open></div>
        <div class="map-pin" data-map-pin hidden><i></i><b></b></div>
        <div class="map-wind" data-map-wind hidden>
          <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5"/><text x="20" y="8.5">N</text>
            <path data-map-arrow d="M20 9 L27 21 L22 19.5 L22 31 L18 31 L18 19.5 L13 21 Z"/></svg>
          <div><b></b><span></span></div>
        </div>
        <div class="map-scale" data-map-scale></div>
        <div class="map-zoom">
          <button type="button" data-map-in aria-label="Zoom in">+</button>
          <button type="button" data-map-out aria-label="Zoom out">−</button>
        </div>
        <button class="map-play" type="button" data-map-play></button>
        <div class="map-wait" data-map-wait>Working out the swell…</div>
      </div>
      <div class="map-key" data-map-key></div>
      <label class="map-time"><output data-map-time></output>
        <input type="range" min="0" step="1" data-map-hour aria-label="Hour shown on the map" /></label>
    </section>`;
}

/* Swell from behind the cape reaches these spots only by bending around it, and the
   forecast's grid is too coarse to show that. In satellite photos it always arrives from
   about `limit`, so swell forecast from up to 60° behind that is brought back to it. */
const CAPE_LIMIT = {
  jeffreysbay: { limit: 174, behind: 1 },     // 1: the blocked side is clockwise of the limit
  stfrancisbay: { limit: 171, behind: 1 },
  houtbay: { limit: 235, behind: -1 },
  melkbos: { limit: 239, behind: -1 },
};
function swellAtMap(id, from) {
  const cape = CAPE_LIMIT[id];
  if (!cape) return from;
  const past = (from - cape.limit) * cape.behind;
  return past > 0 && past <= 60 ? cape.limit : from;
}

/* The swells worth drawing: the three that carry the most power over the whole day, so
   the same ones stay on the map from hour to hour. The hour's main swell comes first. */
function mapSwells(h, hours) {
  const swellsAt = x => x.swells || [{ id: 0, h: x.swellH, dir: x.swellDir, per: x.swellPer }];
  const day = new Map();
  for (const x of hours) for (const w of swellsAt(x)) day.set(w.id, (day.get(w.id) || 0) + w.h * w.h * w.per);
  const ranked = [...day].sort((a, b) => b[1] - a[1]), now = swellsAt(h), main = now[0].id;
  const ids = ranked.filter(([, power]) => power >= 0.12 * ranked[0][1]).slice(0, 3).map(([id]) => id);
  return [main, ...ids.filter(id => id !== main).slice(0, 2)]
    .map(id => now.find(w => w.id === id)).filter(w => w && (w.id === main || w.h >= 0.15));
}

// How tidy the sea looks: the main swell's own lines, unless another cuts across them
// for most of the day.
function orderText([main, ...others], hours) {
  const overDay = id => mean(hours.map(x => x.swells?.find(w => w.id === id)?.h || 0));
  const crossing = others.some(w => angleDiff(w.dir, main.dir) >= 40 && overDay(w.id) >= 0.5 * overDay(main.id));
  return crossing ? 'Crossed-up swells' : spacingComp(main.per).text;
}

/* How much of the open-sea swell gets to the spot. Words, not metres, because the
   seabed close to shore isn't known well enough for a number. */
function shelterText(share) {
  if (share == null) return '';
  if (share >= 0.8) return 'Nearly full swell';
  if (share >= 0.55) return 'Most of the swell';
  if (share >= 0.3) return 'Partly sheltered';
  return 'Mostly sheltered';
}

/* Start the open card's map. The player stops by itself when the card is redrawn. */
async function mountSpotMap(card, { card: c, hours, cur }) {
  const box = card.querySelector('[data-spot-map]');
  if (!box || !hours.length) return;
  const part = name => box.querySelector(`[data-map-${name}]`);
  let map;
  try { map = await SpotMap.loadSpot(c.break.id); }
  catch (e) { part('wait').textContent = "No map to show here. Check your connection and open the spot again."; return; }
  if (!box.isConnected) return;
  await new Promise(done => setTimeout(done, 30));   // let the photo show before the sums
  if (!box.isConnected) return;

  const player = new SpotMap.Player(box, map);
  const slider = part('hour');
  slider.max = hours.length - 1;
  slider.value = Math.max(0, hours.findIndex(h => h.time === cur.time));

  const paintKey = height => {
    part('key').innerHTML = `<div><span>Swell</span><i style="background:${SpotMap.swellKey}"></i><span>0 to ${(height * 1.1).toFixed(1)} m</span></div>`;
  };
  // Put the name on the land side of the pin: try every direction around it and take
  // the one covering least sea, without leaving the map or going under the other labels.
  let nameSide = null;
  const placeName = () => {
    const pin = part('pin'), tag = pin.querySelector('b'), size = player.css;
    if (pin.hidden || !tag.offsetWidth) return;
    const w = tag.offsetWidth, h = tag.offsetHeight, px = pin.offsetLeft, py = pin.offsetTop, gap = 11;
    const others = ['open', 'wind', 'zoom', 'play'].map(name => box.querySelector(`.map-${name}`));
    const spots = Array.from({ length: 24 }, (_, i) => {
      const ux = Math.cos(i * Math.PI / 12), uy = Math.sin(i * Math.PI / 12);
      const reach = Math.min((w / 2 + gap) / Math.max(1e-6, Math.abs(ux)), (h / 2 + gap) / Math.max(1e-6, Math.abs(uy)));
      const left = px + ux * reach - w / 2, top = py + uy * reach - h / 2;
      const over = (l, t, r, b) => Math.max(0, Math.min(left + w, r) - Math.max(left, l)) * Math.max(0, Math.min(top + h, b) - Math.max(top, t)) / (w * h);
      const hidden = 1 - over(4, 4, size - 4, size - 4)
        + others.reduce((sum, o) => sum + over(o.offsetLeft, o.offsetTop, o.offsetLeft + o.offsetWidth, o.offsetTop + o.offsetHeight), 0);
      const sea = player.seaUnder(left / size, top / size, w / size, h / size);
      // stay on the same side while the map is dragged unless another is clearly better
      return { i, left, top, cost: sea + 3 * hidden + reach / 2000 - (i === nameSide ? 0.12 : 0) };
    });
    const best = spots.reduce((a, b) => b.cost < a.cost ? b : a);
    nameSide = best.i;
    tag.style.left = `${best.left - px}px`;
    tag.style.top = `${best.top - py}px`;
  };
  const showHour = () => {
    const h = hours[+slider.value];
    const swells = mapSwells(h, hours), total = Math.hypot(...swells.map(w => w.h));
    player.show(swells.map(w => ({ id: w.id, h: w.h, from: swellAtMap(c.break.id, w.dir), period: w.per })));
    const [main, ...others] = swells.map(w => `${w.h.toFixed(1)} m ${compass(w.dir)}, ${Math.round(w.per)} s`);
    const wind = `${compass(h.windDir)} ${Math.round(h.windSpd)} km/h`;
    part('open').innerHTML = `<b>${main}</b>${others.map(o => `<em>${o}</em>`).join('')}`
      + `<span>Open sea swell</span><span>${orderText(swells, hours)}</span>`;
    const blow = part('wind'), side = windDirComp(h.windDir, offshoreOf(profileForHour(c.break, h)));
    blow.hidden = false;
    // forecasts name the direction wind comes from; the arrow points where it's going
    part('arrow').setAttribute('transform', `rotate(${Math.round(h.windDir + 180) % 360} 20 20)`);
    blow.querySelector('b').textContent = wind;
    blow.querySelector('span').textContent = `${side.text} wind`;
    const pin = part('pin');
    pin.querySelector('b').innerHTML = `${esc(c.break.name)}<span>${shelterText(player.share(map.pin))}</span>`;
    placeName();
    part('time').textContent = fmtTime(h.time);
    slider.setAttribute('aria-valuetext', `${fmtTime(h.time)}, swell ${[main, ...others].join(' and ')}, wind ${wind}`);
    paintKey(total);
  };
  const paintView = ({ zoom, x, y }) => {
    const pin = part('pin'), left = (map.pin[0] - x) * zoom, top = (map.pin[1] - y) * zoom;
    pin.hidden = left < 0 || top < 0 || left > 1 || top > 1;
    pin.style.left = `${left * 100}%`;
    pin.style.top = `${top * 100}%`;
    placeName();
    const share = m => m / SpotMap.PHOTO_M * zoom, long = [1000, 500, 250, 100].find(m => share(m) <= 0.3);
    part('scale').style.width = `${share(long) * 100}%`;
    part('scale').textContent = long === 1000 ? '1 km' : `${long} m`;
    part('in').disabled = zoom >= SpotMap.MAX_ZOOM;
    part('out').disabled = zoom <= 1;
  };
  const paintPlay = () => {
    part('play').textContent = player.playing ? '❚❚' : '▶';
    part('play').setAttribute('aria-label', player.playing ? 'Pause the animation' : 'Play the animation');
  };

  showHour();
  paintPlay();
  player.onView = paintView;
  paintView(player.view);
  // the buttons zoom in on the spot while it's in sight, otherwise on the middle
  const zoomBy = factor => {
    const { zoom, x, y } = player.view, next = zoom * factor;
    const spot = { x: (map.pin[0] - x) * zoom, y: (map.pin[1] - y) * zoom };
    player.zoomTo(next < 1.1 ? 1 : next, part('pin').hidden ? undefined : spot);
  };
  part('in').onclick = () => zoomBy(1.6);
  part('out').onclick = () => zoomBy(1 / 1.6);
  part('wait').hidden = true;

  let settle;
  slider.oninput = () => {
    part('time').textContent = fmtTime(hours[+slider.value].time);
    clearTimeout(settle);
    settle = setTimeout(showHour, 70);
  };
  part('play').onclick = () => { player.setPlaying(!player.playing); paintPlay(); };
}

/* SVG tide curve for the day, with high/low markers and a "now" line. */
function tideGraph(c, cur, isToday) {
  const hrs = c.dayHours.filter(h => h.tide != null);
  if (hrs.length < 4) return '';
  const vals = hrs.map(h => h.tide);
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = (max - min) || 1;
  const W = chartWidth(700), H = 150, pad = 18, padTop = 22, padBot = 38;
  const X = i => pad + i / (hrs.length - 1) * (W - 2 * pad);
  const Y = v => padTop + (1 - (v - min) / span) * (H - padTop - padBot);

  const line = hrs.map((h, i) => `${X(i).toFixed(1)},${Y(h.tide).toFixed(1)}`).join(' ');
  const area = `${pad},${H - padBot} ${line} ${(W - pad).toFixed(1)},${H - padBot}`;

  // hour ticks every 6h
  const ticks = hrs.map((h, i) => ({ h, i }))
    .filter(o => +o.h.time.slice(11, 13) % 6 === 0)
    .map(o => `<text x="${X(o.i).toFixed(1)}" y="${H - 4}" class="tide-tick" text-anchor="middle">${o.h.time.slice(11, 13)}h</text>`)
    .join('');

  // y-axis scale in metres (high-water and low-water marks)
  const axis = `
    <text x="4" y="${(Y(max) + 4).toFixed(1)}" class="tide-axis">${max.toFixed(1)}m</text>
    <text x="4" y="${(Y(min) + 4).toFixed(1)}" class="tide-axis">${min.toFixed(1)}m</text>`;

  // high/low markers, now with the height in metres
  const marks = c.tides.map(t => {
    const i = clamp((t.mins - toMins(hrs[0].time)) / 60, 0, hrs.length - 1);
    const lx = clamp(X(i), 62, W - 62);   // keep labels near midnight inside the frame
    const yv = Y(t.v), high = t.type === 'High';
    const ly = high ? yv - 10 : yv + 18;
    return `<circle cx="${X(i).toFixed(1)}" cy="${yv.toFixed(1)}" r="4" class="tide-pt"/>
      <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" class="tide-lbl" text-anchor="middle">${high ? 'H' : 'L'} ${t.v.toFixed(1)}m · ${fmtTime(t.time)}</text>`;
  }).join('');

  // now line
  let nowM = '';
  if (isToday) {
    const ni = hrs.findIndex(h => h.time === cur.time);
    if (ni >= 0) {
      const nx = X(ni).toFixed(1);
      nowM = `<line x1="${nx}" y1="${padTop - 6}" x2="${nx}" y2="${H - padBot}" class="tide-now"/>
        <circle cx="${nx}" cy="${Y(hrs[ni].tide).toFixed(1)}" r="3.5" class="tide-nowpt"/>`;
    }
  }

  const times = c.tides.map(t => `<span>${turnText(t)}</span>`).join('');
  return `<div class="tide-times">${times}</div><svg class="tide-svg" viewBox="0 0 ${W} ${H}">
    <polyline points="${area}" class="tide-area"/>
    <polyline points="${line}" class="tide-line"/>
    ${nowM}${marks}${ticks}${axis}
  </svg>`;
}

/* Ask Claude and My surfs: pages that work without the day tabs or a loaded forecast. */
const OWN_PAGE = () => PREFS.view === 'ask' || PREFS.view === 'surfs';

function render() {
  renderSlogan();
  renderViewTabs();
  renderTabs();
  renderControls();
  $('#dayTabs').hidden = OWN_PAGE() || !STATE.days.length;
  if (PREFS.view === 'ask') renderAsk();
  else if (PREFS.view === 'surfs') renderSurfs();
  else if (STATE.days.length) renderBreaks();
  else { $('#breakList').innerHTML = STATE.waiting; wireSurfPrompt($('#breakList')); }
  if (STATE.updated) {
    $('#updated').textContent = 'Updated ' + STATE.updated.toLocaleTimeString('en-ZA',
      { hour: '2-digit', minute: '2-digit' });
  }
}

async function load() {
  const line = LOADING_LINES[Math.floor(Math.random() * LOADING_LINES.length)];
  STATE.waiting = `<div class="loading">${line}</div>`;
  renderViewTabs();
  if (!OWN_PAGE()) $('#breakList').innerHTML = STATE.waiting;
  try {
    const { marine, wind, multiMarine, multiWind } = await fetchAll();
    const series = buildSeries(marine, wind, multiMarine, multiWind);
    STATE.days = groupDays(series);
    STATE.updated = new Date();
    if (STATE.dayIdx >= STATE.days.length) STATE.dayIdx = 0;
    saveForecast();
    // someone may be typing on the other pages
    if (!OWN_PAGE()) render();
  } catch (e) {
    STATE.waiting =
      `<div class="loading error">Couldn't load forecast.<br><small>${esc(e.message)}</small><br>
       <button id="retry" onclick="load()">Retry</button></div>${surfPrompt()}`;
    if (!OWN_PAGE()) { $('#breakList').innerHTML = STATE.waiting; wireSurfPrompt($('#breakList')); }
  }
}

/* Local dev should reload the whole page, because design/code changes live in
   app.js/styles.css. Hosted use keeps this as a forecast-data refresh. */
const LOCAL_DEV_HOSTS = ['127.0.0.1', 'localhost', '::1'];
const isLocalDev = LOCAL_DEV_HOSTS.includes(location.hostname);
$('#refreshBtn').onclick = () => { if (isLocalDev) location.reload(); else { load(); surfSync(); } };
load();
surfSync();

/* PWA service worker. For local development, disable it completely so design/code
   changes appear on a normal browser refresh. Offline caching only runs on a real
   hosted URL. */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  if (isLocalDev) {
    navigator.serviceWorker.getRegistrations()
      .then(regs => Promise.all(regs.map(r => r.unregister())))
      .then(() => caches?.keys?.())
      .then(keys => keys ? Promise.all(keys.map(k => caches.delete(k))) : null)
      .catch(() => {});
  } else {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
