import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base = process.env.TEST_SUPABASE_URL;
const key = process.env.TEST_SUPABASE_PUBLISHABLE_KEY;
if (!base || !key || !['localhost','127.0.0.1','[::1]'].includes(new URL(base).hostname)) {
  throw new Error('This synthetic integration test requires a loopback TEST_SUPABASE_URL and its local publishable key.');
}
async function request(path, body, token, method = body === undefined ? 'GET' : 'POST', expected = 200) {
  const response = await fetch(base + path, { method, headers: {apikey:key, ...(token ? {Authorization:`Bearer ${token}`} : {}), 'Content-Type':'application/json', Prefer:'return=representation'}, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await response.text();
  let result;
  try { result = JSON.parse(raw); } catch { result = raw; }
  assert.equal(response.status, expected, `${method} ${path}: ${raw}`);
  return result;
}
async function signup() {
  const email = `nutrition-${crypto.randomUUID()}@example.test`;
  const result = await request('/auth/v1/signup',{email,password:'Synthetic-Nutrition-Test-42!'},undefined,'POST',200);
  assert.ok(result.access_token, 'Local signup must return an authenticated session');
  await request('/rest/v1/profiles',{id:result.user.id,email},result.access_token,'POST',201);
  return result;
}
const owner = await signup();
const second = await signup();
const token = owner.access_token;
const rpc = (name,args,status=200) => request(`/rest/v1/rpc/${name}`,args,token,'POST',status);
const insert = async (table,values) => (await request(`/rest/v1/${table}`,values,token,'POST',201))[0];
const rows = (table,filter='') => request(`/rest/v1/${table}?select=*${filter}`,undefined,token);
const food = await insert('nutrition_foods',{name:'Synthetic label food',basis_amount:100,basis_unit:'g',calories_kcal:200,protein_g:10,carbs_g:20,fat_g:8});
const food2 = await insert('nutrition_foods',{name:'Synthetic protein food',basis_amount:100,basis_unit:'g',calories_kcal:200,protein_g:20,carbs_g:10,fat_g:8});
const phase = await insert('phases',{name:'Synthetic phase',start_date:'2026-01-01',nutrition_goal:'maintenance',training_goal:'general',target_calories_kcal:2400});
assert.equal(phase.target_calories_kcal,2400);
await insert('daily_logs',{owner_id:owner.user.id,date:'2026-08-01',calories_kcal:800,weight_kg:80,steps:9000,notes:'Synthetic context',tracking_status:'partial',logging_intent:'excused'});
const item = {food_id:food.id,date:'2026-08-01',meal:'dinner',amount:150,unit:'g',request_id:crypto.randomUUID()};
await rpc('nutrition_log_items',{p_items:[item]},400);
await rpc('nutrition_convert_day',{p_date:item.date},204);
const [logged] = await rpc('nutrition_log_items',{p_items:[item]});
assert.equal(logged.calories_kcal,300);
assert.equal(logged.protein_g,15);
assert.equal(logged.sodium_mg,null);
assert.deepEqual((await rpc('nutrition_log_items',{p_items:[item]})).map(e=>e.id),[logged.id]);
await rpc('nutrition_log_items',{p_items:[{...item,amount:300}]},400);
let [day] = await rows('daily_logs',`&date=eq.${item.date}`);
assert.deepEqual([day.calories_kcal,day.weight_kg,day.steps,day.notes,day.tracking_status,day.logging_intent],[300,80,9000,'Synthetic context','partial','excused']);
const recipe = await rpc('nutrition_save_recipe',{p_id:null,p_name:'Synthetic drink batch',p_servings:4,p_ingredients:[{food_id:food.id,amount:200,unit:'g'},{food_id:food2.id,amount:400,unit:'g'}]});
const portion = await rpc('nutrition_recipe_portion',{p_recipe:recipe,p_amount:1.5});
assert.deepEqual([portion.calories_kcal,portion.protein_g],[450,37.5]);
await insert('nutrition_aliases',{alias:' Usual   coffee ',recipe_id:recipe,default_amount:1,default_unit:'serving'});
const [aliasEntry] = await rpc('nutrition_log_items',{p_items:[{alias:'usual coffee',multiplier:3,date:'2026-08-02',meal:'breakfast',request_id:crypto.randomUUID()}]});
assert.deepEqual([aliasEntry.calories_kcal,aliasEntry.protein_g,aliasEntry.amount],[900,75,3]);
const recipeItem={recipe_id:recipe,date:'2026-08-01',meal:'dinner',amount:1.5,unit:'serving',request_id:crypto.randomUUID()};
const [recipeEntry]=await rpc('nutrition_log_items',{p_items:[recipeItem]});
await rpc('nutrition_save_recipe',{p_id:recipe,p_name:'Synthetic changed batch',p_servings:3,p_ingredients:[{food_id:food.id,amount:100,unit:'g'}]});
assert.equal((await rows('nutrition_entries',`&id=eq.${recipeEntry.id}`))[0].calories_kcal,450);
assert.equal((await rows('nutrition_entries',`&id=eq.${recipeEntry.id}`))[0].source_snapshot.ingredients.length,2);
// Substitute, add and remove ingredients, and create a one-off copy independently.
await rpc('nutrition_save_recipe',{p_id:recipe,p_name:'Synthetic changed batch',p_servings:3,p_ingredients:[{food_id:food2.id,amount:100,unit:'g'}]});
assert.equal((await rpc('nutrition_recipe_portion',{p_recipe:recipe,p_amount:3})).protein_g,20);
await rpc('nutrition_save_recipe',{p_id:recipe,p_name:'Synthetic changed batch',p_servings:3,p_ingredients:[{food_id:food2.id,amount:100,unit:'g'},{food_id:food.id,amount:100,unit:'g'}]});
assert.equal((await rpc('nutrition_recipe_portion',{p_recipe:recipe,p_amount:3})).protein_g,30);
const copy = await rpc('nutrition_save_recipe',{p_id:null,p_name:'Synthetic modified copy',p_servings:2,p_ingredients:[{food_id:food2.id,amount:50,unit:'g'}]});
assert.notEqual(copy,recipe);
assert.equal((await rpc('nutrition_recipe_portion',{p_recipe:recipe,p_amount:3})).calories_kcal,400);
assert.equal((await rpc('nutrition_recipe_portion',{p_recipe:copy,p_amount:2})).calories_kcal,100);
await rpc('nutrition_edit_entry',{p_id:recipeEntry.id,p_date:'2026-08-03',p_meal:'lunch',p_amount:0.5},204);
assert.equal((await rows('nutrition_entries',`&id=eq.${recipeEntry.id}`))[0].calories_kcal,150);
assert.equal((await rows('daily_logs','&date=eq.2026-08-01'))[0].calories_kcal,300);
assert.equal((await rows('daily_logs','&date=eq.2026-08-03'))[0].calories_kcal,150);
const volume = await insert('nutrition_foods',{name:'Synthetic milk',barcode:'0012345678905',basis_amount:100,basis_unit:'mL',calories_kcal:60,protein_g:3});
await insert('nutrition_aliases',{alias:'milk',food_id:volume.id,default_amount:250,default_unit:'mL'});
const [milk]=await rpc('nutrition_log_items',{p_items:[{alias:'milk',amount:750,unit:'mL',date:'2026-08-02',meal:'breakfast',request_id:crypto.randomUUID()}]});
assert.deepEqual([milk.amount,milk.calories_kcal,milk.protein_g],[750,450,22.5]);
await rpc('nutrition_log_items',{p_items:[{food_id:volume.id,amount:750,unit:'g',date:'2026-08-02',meal:'breakfast',request_id:crypto.randomUUID()}]},400);
const crossRead=await request(`/rest/v1/nutrition_entries?select=id&id=eq.${logged.id}`,undefined,second.access_token);
assert.deepEqual(crossRead,[]);
await request('/rest/v1/nutrition_foods',{owner_id:owner.user.id,name:'Cross-owner',basis_amount:100,basis_unit:'g'},second.access_token,'POST',403);
await request('/rest/v1/nutrition_recipe_ingredients',{recipe_id:recipe,food_id:food.id,amount:100,unit:'g'},second.access_token,'POST',400);
await request('/rest/v1/nutrition_entries?select=id',undefined,undefined,'GET',401);
await request('/rest/v1/rpc/nutrition_log_items',{p_items:[item]},undefined,'POST',401);
await request(`/rest/v1/nutrition_entries?id=eq.${logged.id}`,undefined,token,'DELETE',200);
await rpc('nutrition_log_items',{p_items:[item]},400);
assert.equal((await rows('daily_logs','&date=eq.2026-08-01'))[0].calories_kcal,null);
// Existing bodyweight and intent write patterns retain derived totals and unrelated data.
await request('/rest/v1/daily_logs?owner_id=eq.'+owner.user.id+'&date=eq.2026-08-03',{weight_kg:81,calories_kcal:999,logging_intent:'attempted'},token,'PATCH',200);
[day]=await rows('daily_logs','&date=eq.2026-08-03');
assert.deepEqual([day.weight_kg,day.calories_kcal,day.logging_intent],[81,150,'attempted']);
// Basic workout persistence still works alongside itemized days.
const exercise=await insert('exercises',{name:'Synthetic bench'});
const template=await insert('workout_templates',{name:'Synthetic training'});
const session=await insert('workout_sessions',{template_id:template.id,phase_id:phase.id,status:'active'});
const sessionExercise=await insert('session_exercises',{session_id:session.id,exercise_id:exercise.id,position:0});
const set=await insert('workout_sets',{session_exercise_id:sessionExercise.id,set_number:1,set_type:'working',weight_kg:60,reps:8});
assert.equal((await rows('workout_sets',`&id=eq.${set.id}`))[0].reps,8);
console.log('Authenticated local API integration passed: food/recipe/alias logging, snapshot history, retries, legacy conversion, owner isolation, anonymous denial and workout/bodyweight/intent regression.');
