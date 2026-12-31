# Nutrition source setup

AFCD Release 3 is a separate reference projection in `data/nutrition/afcd-release-3.json`. The source workbook is not needed at runtime. Rebuild it with Python 3 using the pinned source URL and SHA-256 in `scripts/import-afcd.py`.

```sh
curl --fail --location 'https://www.foodstandards.gov.au/sites/default/files/2025-12/AFCD%20Release%203%20-%20Nutrient%20profiles.xlsx' --output /tmp/afcd-release-3.xlsx
python3 scripts/import-afcd.py --input /tmp/afcd-release-3.xlsx --output data/nutrition/afcd-release-3.json
```

The importer checks the workbook checksum and column labels, retains blank values, and creates 1,588 per-100 g plus 213 published per-100 mL records. It projects E energy with fibre, H protein, J total fat, AN available carbohydrate with sugar alcohols and BU sodium. Source IDs include the declared unit. The application converts kJ using 4.184. No inferred density or macro-derived energy is used.

© Food Standards Australia New Zealand. Australian Food Composition Database, Release 3. The reference projection is adapted by selecting columns and representing them as JSON. The reference data and this adaptation use the [FSANZ Data User Licence Agreement](https://www.foodstandards.gov.au/science-data/monitoringnutrients/afcd/datauserlicenceagreement), based on CC BY-SA 3.0 Australia, including its disclaimers. Based on Australian data, which may be unsuitable elsewhere. FSANZ does not endorse this app. Keep this notice with any distribution of the reference projection.

FSANZ's required limitation statement accompanies the projection in `data/nutrition/AFCD-NOTICE.txt`. That licence is specific to the reference data. Private diary records are not part of the distributed reference projection. [Original release files](https://www.foodstandards.gov.au/science-data/food-nutrient-databases/afcd/data-files).

Open Food Facts lookup runs only when Josh submits a food search or a barcode, with a custom `PersonalGymLogger/0.1` User-Agent and the public project URL as contact. Barcode reads use API v3.6. Plain-name Australian search uses the documented legacy `/cgi/search.pl` endpoint, since v3 has no plain-text search. No image fields are requested. Selected values retain source ID/version and user corrections in the owner's saved library. No bulk OFF dataset is bundled or exported. [API documentation](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/).

A database-backed per-owner budget allows at most one product request per five seconds and one search per seven seconds. This private single-owner app stays below the documented 15 product and 10 search requests/minute/IP. If hosted alongside other OFF clients on the same egress IP, their combined traffic can still reach the provider limit. Timeouts and non-success responses leave manual entry working. Search runs on a button press.

Set `OPEN_FOOD_FACTS_STAGING=true` for API tests, which uses the documented staging endpoint and its public test basic authentication. Leave it unset for regular lookup. It is not a secret. No new API key is required.

Reuse is under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) and [Database Contents License](https://opendatacommons.org/licenses/dbcl/1-0/), with attribution in the lookup UI and source page. Private caching is permitted. Public redistribution of an OFF-derived database must preserve the applicable licence, attribution and share-alike requirements. Never publish the private food library or diary. [OFF reuse terms](https://world.openfoodfacts.org/terms-of-use).

Scanner dependencies are pinned `@zxing/browser` 0.2.1 (MIT) and `@zxing/library` 0.23.0 (Apache-2.0). The one-dimensional reader loads only when the owner requests camera scanning. HTTPS and camera permission are needed on iPhone. No images are stored or uploaded. A physical iPhone camera check is required before claiming device compatibility.
