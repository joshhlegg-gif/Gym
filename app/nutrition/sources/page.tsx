import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function SourcesPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub) redirect("/login");
  return <main className="app-shell">
    <header className="topbar"><h1>Food data sources</h1><Link href="/nutrition">Nutrition</Link></header>
    <section className="section"><h2>Australian Food Composition Database</h2>
      <p>© Food Standards Australia New Zealand. Australian Food Composition Database, Release 3 (December 2025). Based on Australian data, which may not be appropriate for other countries.</p>
      <p>This app projects the published name, energy with dietary fibre, protein, available carbohydrate with sugar alcohols, total fat and sodium. Energy is converted from kJ to kcal. The published per-100 g and per-100 mL profiles remain distinct. Your corrected saved foods may differ from the reference.</p>
      <p><a href="https://www.foodstandards.gov.au/science-data/food-nutrient-databases/afcd/data-files">Original data</a> · <a href="https://www.foodstandards.gov.au/science-data/monitoringnutrients/afcd/datauserlicenceagreement">FSANZ Data User Licence Agreement and warranty disclaimer</a></p>
      <p>The data and this reference projection are provided under the FSANZ licence based on Creative Commons Attribution-ShareAlike 3.0 Australia. FSANZ does not endorse this app.</p>
      <p>Food composition values describe samples and averages. Values can differ by batch, brand, season, processing, ingredient source and calculation method. Check the actual product label where available.</p>
    </section>
    <section className="section"><h2>Open Food Facts</h2>
      <p>Product information is provided by Open Food Facts contributors under the Open Database License. Individual contents use the Database Contents License. Data can be incomplete or incorrect. Review your label before saving.</p>
      <p><a href="https://world.openfoodfacts.org">Open Food Facts</a> · <a href="https://world.openfoodfacts.org/terms-of-use">Terms of use and reuse</a> · <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a> · <a href="https://opendatacommons.org/licenses/dbcl/1-0/">Database Contents License</a></p>
      <p>Lookups send only explicit food search words or a barcode. This app saves selected product values for private reuse. It does not upload corrections to Open Food Facts.</p>
    </section>
  </main>;
}
