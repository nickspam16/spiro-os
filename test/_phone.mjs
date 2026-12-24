// A synthetic phone user for the whole app: a fake signed-in client over made-up records.
// Not a test by itself (no .test. in the name). All names and addresses are invented.
import { copyFileSync, mkdtempSync, writeFileSync, cpSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { APP_PATH } from './_lib.mjs';

export const playwright = createRequire(import.meta.url)('playwright');

// Local calendar dates, as the app counts them (toISOString would give tomorrow on a Pacific evening).
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const ts = (n, h = 17) => day(n) + 'T' + String(h).padStart(2, '0') + ':00:00+00:00';

export function fixtures() {
  const P = (i) => 'p' + i + '000000-0000-0000-0000-000000000000';
  const buyers = [
    { id: 'b1', name: 'Alpha Sample', contact: 'alpha@example.com', status: 'Active', budget_min: '2,000,000', budget_max: '3,500,000', budget_min_num: 2000000, budget_max_num: 3500000, areas: 'Brentwood, Santa Monica', must_haves: 'pool', timeline: 'ASAP', notes: 'Made-up buyer', contact_id: 'c1', extra: { criteria: { areas: ['Brentwood'] } } },
    { id: 'b2', name: 'Bravo Sample and Charlie Sample-Longername', contact: '310-555-0100', status: 'Active', budget_max: '12,000', budget_max_num: 12000, areas: 'Venice', timeline: '3-6 months', extra: { rental: true } },
    { id: 'b3', name: 'Delta Sample', budget_min_num: 5000000, budget_max_num: 8000000, budget_min: '5,000,000', budget_max: '8,000,000', areas: '', extra: {} },
  ];
  const listings = [
    { id: 'l1', address: '100 Example St', status: 'Active', listing_type: 'Sale', price: '2,495,000', price_num: 2495000, beds: 3, baths: 2, sqft: 1800, seller_name: 'Sample Seller', seller_contact: 'seller@example.com', property_id: P(1), extra: {}, updated_at: ts(-2) },
    { id: 'l2', address: '200 Example Ave #B', status: 'Pending', listing_type: 'Sale', price: '1,750,000', price_num: 1750000, beds: 2, baths: 2, sqft: 1500, property_id: P(2), extra: {}, updated_at: ts(-1) },
    { id: 'l3', address: '300 A Very Long Sample Street Name Boulevard North Unit 1204', status: 'Coming Soon', listing_type: 'Lease', price: '14,500', price_num: 14500, property_id: P(3), extra: {}, updated_at: ts(-5) },
    { id: 'l4', address: '400 Example Way', status: 'Sold', listing_type: 'Sale', price: '3,100,000', price_num: 3100000, property_id: P(4), extra: {}, updated_at: ts(-40) },
    { id: 'l5', address: '500 Example Ct', status: 'Prep', listing_type: 'Sale', price: '', property_id: P(5), extra: { prep_tasks: [{ id: 't1', label: 'Order photos', due: day(2), done: false }, { id: 't2', label: 'Stage living room', due: day(-3), done: false }] } },
  ];
  const offmarket = [
    { id: 'o1', address_area: '600 Sample Dr — Bird Streets', price: '4.2M', price_num: 4200000, priority: 'Hot', source: 'agent text', beds: 4, baths: 4, sqft: 3200, lot_sqft: 9000, property_id: P(6), list_agent_id: 'a1', extra: {}, updated_at: ts(-3) },
    { id: 'o2', address_area: 'Somewhere in Brentwood (address withheld)', price: '', priority: 'Warm', source: 'dinner', extra: {}, updated_at: ts(-30) },
  ];
  const transactions = [
    { id: 't1', address: '200 Example Ave #B', status: 'Pending', side: 'Seller', client_name: 'Sample Seller', contract_price: '1,720,000', contract_price_num: 1720000, contingency_date: day(4), closing_date: day(21), property_id: P(2), source_listing_id: 'l2', extra: {}, created_at: ts(-8) },
    { id: 't2', address: '400 Example Way', status: 'Sold', side: 'Buyer', client_name: 'Delta Sample', contract_price: '3,050,000', contract_price_num: 3050000, closing_date: day(-40), property_id: P(4), extra: {}, created_at: ts(-80) },
    { id: 't3', address: '700 Old Paper Rd', extra: { reconstructed: true }, created_at: ts(-900) },
  ];
  const prospects = [
    { id: 'pr1', address: '800 Sample Ln, Los Angeles, CA 90049', type: 'Seller lead', priority: 'Hot', status: 'lead_draft', owner_name: 'Owner One', owner_contact: '310-555-0100', extra: {}, property_id: P(7) },
    { id: 'pr2', address: '900 Sample Ln, Los Angeles, CA 90049', type: 'Cold Prospect', priority: 'Warm', status: 'lead_draft', extra: { triage: 'pursue' }, property_id: P(8) },
    { id: 'pr3', address: '950 Sample Ln, Los Angeles, CA 90049', type: 'Cold Prospect', priority: 'Cold', status: 'lead_draft', extra: { triage: 'pass' } },
  ];
  const agents = [
    { id: 'a1', name: 'Agent Sample', brokerage: 'Example Realty', email: 'agent@example.com', phone: '310-555-0100', areas: 'Bird Streets', price_min_num: 3000000, price_max_num: 9000000, extra: {}, contact_id: 'c2' },
    { id: 'a2', name: 'Second Agent', extra: {} },
  ];
  const contacts = [
    { id: 'c1', display_name: 'Alpha Sample', name_key: 'alpha sample', kind: 'person', email: 'alpha@example.com', extra: {}, created_at: ts(-50) },
    { id: 'c2', display_name: 'Agent Sample', name_key: 'agent sample', kind: 'person', extra: {}, created_at: ts(-50) },
    { id: 'c3', display_name: 'Vendor Sample', name_key: 'vendor sample', kind: 'vendor', phone: '310-555-0100', extra: {}, created_at: ts(-50) },
    { id: 'c4', display_name: 'Past Client Sample', name_key: 'past client sample', kind: 'person', extra: { reengage: { status: 'candidate', side: 'buyer', reason: 'Wrote an offer, never closed' } }, created_at: ts(-500) },
  ];
  const matches = [
    { id: 'm1', buyer_id: 'b1', target_type: 'listings', target_id: 'l1', score: 9, rationale: 'In Brentwood and in budget', status: 'suggested', created_at: ts(-1) },
    { id: 'm2', buyer_id: 'b1', target_type: 'offmarket', target_id: 'o1', score: 7, rationale: 'Near miss', status: 'suggested', created_at: ts(-2) },
    { id: 'm3', buyer_id: 'b3', target_type: 'off_market_listings', target_id: 'om1', score: 8, rationale: 'Fits size', status: 'suggested', created_at: ts(-3), target_address: '1000 Pocket Pl' },
    { id: 'm4', buyer_id: 'b1', target_type: 'listings', target_id: 'l2', score: 8, status: 'confirmed', sent_at: ts(-6), created_at: ts(-7) },
  ];
  const followups = [
    { id: 'f1', action_text: 'Call Alpha Sample about the showing', status: 'open', due_date: day(-2), manual: true, urgency: 'now', record_type: 'buyers', record_id: 'b1' },
    { id: 'f2', action_text: 'Send disclosures', status: 'open', due_date: day(0), manual: true, urgency: 'soon' },
    { id: 'f3', action_text: 'Check in next week', status: 'open', due_date: day(6), manual: true },
    { id: 'f4', action_text: 'Mailer follow-up: 800 Sample Ln', status: 'open', due_date: day(-1), manual: false, record_type: 'prospects', record_id: 'pr1' },
  ];
  const showings = [
    { id: 's1', buyer_id: 'b1', side: 'buy', property_ref: '100 Example St', showing_ts: ts(-1), status: 'done' },
    { id: 's2', buyer_id: 'b1', side: 'buy', property_ref: '600 Sample Dr', showing_ts: ts(2), status: 'scheduled' },
    { id: 's3', side: 'list', property_id: P(1), property_ref: '100 Example St', showing_ts: ts(3), status: 'scheduled', notes: 'Second showing' },
  ];
  const off_market_listings = [
    { id: 'om1', source: 'tan', deal_type: 'sale', address: '1000 Pocket Pl', neighborhood: 'Brentwood', city: 'Los Angeles', list_price: 3400000, beds: 4, baths: 3, sqft: 2900, status: 'active', expected_mls_date: day(3), list_agent: 'Agent Sample', description: 'Made-up pocket listing', first_seen_at: ts(-2) },
    { id: 'om2', source: 'rebingy', deal_type: 'lease', price_period: 'month', address_withheld: true, neighborhood: 'Venice', list_price: 9500, status: 'active', list_agent: 'agent2@example.com', list_agent_phone: '3105550100', first_seen_at: ts(-9) },
    { id: 'om3', source: 'tan', deal_type: 'sale', address: '1100 Pocket Pl', neighborhood: 'Bel Air', list_price: 7000000, list_price_max: 7500000, price_is_range: true, status: 'active', expected_mls_date: day(-10), first_seen_at: ts(-20) },
    { id: 'om4', source: 'tan', deal_type: 'sale', address: '1200 Pocket Pl', neighborhood: 'Santa Monica', status: 'expired', on_mls: false, first_seen_at: ts(-90) },
  ];
  const market_events = [
    { id: 'e1', event_type: 'new', event_date: day(-1), neighborhood: 'Brentwood', address: '1300 Market Rd', list_price: 2800000, review_status: 'pending', extra: {} },
    { id: 'e2', event_type: 'price_change', event_date: day(-2), neighborhood: 'Brentwood', address: '1400 Market Rd', list_price: 5100000, review_status: 'pending', extra: {} },
    { id: 'e3', event_type: 'sold', event_date: day(-30), neighborhood: 'Brentwood', address: '1500 Market Rd', sold_price: 2950000, sqft: 2000, review_status: 'dismissed', extra: {} },
  ];
  const roster = [
    { section: 'In escrow', section_order: 1, name: 'Sample Seller', record_type: 'listings', record_id: 'l2', status: 'Pending', one_line_ask: 'Selling 200 Example Ave', days_quiet: 0 },
    { section: 'Buyers', section_order: 2, name: 'Alpha Sample', record_type: 'buyers', record_id: 'b1', status: 'Active', one_line_ask: 'Pool, to $3.5M', days_quiet: 25, next_followup_text: 'Call', next_followup_date: day(-2) },
    { section: 'Buyers', section_order: 2, name: 'Delta Sample', record_type: 'buyers', record_id: 'b3', status: 'Active' },
  ];
  const tables = {
    followups, buyers, listings, offmarket, transactions, prospects, agents, contacts, matches, showings, off_market_listings, market_events,
    v_client_roster: roster,
    capture_inbox: [{ id: 'ci1', text: 'Made-up note about a house', status: 'routed', routed_to: 'offmarket:0f000000-0000-4000-8000-000000000001 (already in Spiro OS — dedupe, no new insert)', created_at: ts(-1) }],
    events: [{ ts: ts(-1), entity_type: 'buyers', entity_id: 'b1', event_type: 'note.added', actor: 'owner', source: 'app', summary: 'Note added for Alpha Sample' }],
    memories: [{ id: 'me1', entity_type: 'buyers', entity_id: 'b1', kind: 'preference', content: 'Likes light', confidence: 0.8 }],
    offmarket_potential_buyers: [{ offmarket_id: 'o1', buyer_id: 'b1' }],
    transaction_deadlines: [{ id: 'd1', transaction_id: 't1', kind: 'Inspection', due_date: day(1), status: 'open' }, { id: 'd2', transaction_id: 't1', kind: 'Closing', due_date: day(21), status: 'open' }],
    esign_envelopes: [{ id: 'es1', envelope_id: 'E1', doc_name: 'Offer 700 Old Paper Rd', status: 'completed', transaction_id: 't3', recipients: { signers: [{ name: 'Sample Person', email: 'p@example.com' }] }, completed_at: ts(-800) }, { id: 'es2', envelope_id: 'E2', doc_name: 'RPA 1600 Unfiled St', status: 'completed', recipients: { signers: [] }, completed_at: ts(-100) }],
    open_houses: [{ listing_key: 'l1', start_ts: ts(4), end_ts: ts(4, 20), oh_type: 'Public', remarks: 'Sunday' }],
    area_centroids: [{ name: 'Brentwood', lat: 34.059, lng: -118.474 }, { name: 'Santa Monica', lat: 34.019, lng: -118.491 }, { name: 'Venice', lat: 33.985, lng: -118.47 }, { name: 'Bird Streets', lat: 34.097, lng: -118.384 }, { name: 'Bel Air', lat: 34.1, lng: -118.46 }],
    app_config: [{ id: 1, zipform_webhook_url: null, ics_feed_token: 'sample' }],
    agent_deals: [{ id: 'ad1', agent_id: 'a1', address: '400 Example Way', side: 'buyer', price: 3050000, closed_on: day(-40) }],
    properties: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ id: P(i), display_address: i + '00 Example St', address_key: i + '00 example', lat: 34.05 + i / 1000, lng: -118.47, city: 'Los Angeles' })),
    property_photos: [], property_listing_agents: [], share_links: [{ id: 'sl1', slug: 'abc123', kind: 'property', label: 'Sample link', offmarket_id: 'o1', created_at: ts(-4), archived: false, recipient_agent_id: 'a1', expires_at: ts(60) }],
    share_link_views: [{ link_id: 'sl1', ts: ts(-3) }], area_aliases: [{ alias: 'BHPO', canonical_name: 'Brentwood' }],
    calendar_suggestions: [{ id: 'cs1', title: 'Showing 100 Example St', start_ts: ts(2), status: 'pending', location: '100 Example St', matched_listing_id: 'l1' }],
    transaction_tasks: [{ id: 'tk1', transaction_id: 't1', phase: 'Opening', template_key: 'deposit', label: 'Deliver deposit', status: 'open', due_date: day(-1), sort_order: 1 }],
    tc_task_templates: [{ id: 'tt1', template_key: 'deposit', label: 'Deliver deposit', phase: 'Opening', deal_kinds: ['traditional'], broker_confirmed: false, sort_order: 1 }],
    transaction_commission_items: [], tc_template_feedback: [],
    transaction_documents: [{ id: 'td1', transaction_id: 't1', label: 'Purchase agreement', doc_key: 'rpa', category: 'agreement', status: 'required' }],
    tc_document_templates: [], transaction_parties: [],
    architect_registry: [{ id: 'ar1', architect: 'Sample Architect', address: '1700 Design Way', neighborhood: 'Brentwood', city: 'Los Angeles', status: 'standing', year_built: 1958, prospecting_tier: 'A', norm_address: '1700designway', last_sale_date: '2001-05-01', last_sale_price: 900000, sale_count: 1, current_owner_tenure_years: 25, sale_lookup_status: 'found' }],
    architect_ig_content: [],
    monitor_config: [{ neighborhood: 'Brentwood', active: true }], market_snapshots: [],
    market_rates: [{ series: 'MORTGAGE30US', rate_date: day(-6), value: 6.4 }, { series: 'MORTGAGE15US', rate_date: day(-6), value: 5.7 }],
    v_om_card_link: [{ off_market_listing_id: 'om1', url: 'https://example.com/listing' }],
    v_seller_leads_ranked: [], listing_preview_agents: [], beliefs: [], listing_address_candidates: [], push_subscriptions: [], comps_sets: [], comps_members: [], photos: [], signals: [], client_errors: [],
  };
  const card = (id, buyer, bid, addr, price) => ({ match_id: id, buyer, buyer_id: bid, address: addr, hood: 'Brentwood', price, beds: 3, baths: 2, sqft: 1800, year_built: 1950, why: 'In area and budget', mls: '000000' });
  const rpc = {
    fn_app_switches: {},
    fn_feed_health_scan: [],
    fn_duplicate_identities_open: [],
    fn_buyer_completeness_all: [{ buyer_id: 'b3', missing: ['areas'], blocking: true }],
    fn_match_review_queue: [{ buyer_id: 'b1', buyer_name: 'Alpha Sample', total: 2, top: [{ match_id: 'm1', score: 9, address: '100 Example St', rationale: 'In budget' }] }],
    fn_buyer_penalties: [{ buyer_id: 'b1', kind: 'area', evidence: 'Passed 3 times on busy streets', penalty: -2 }],
    fn_daily_five_open: { ok: true, day: day(0), items: [
      { item_key: 'k1', kind: 'house', title: '100 Example St for Alpha Sample', payload: { match_id: 'm1', address: '100 Example St', price: 2495000, why: 'In budget' }, actions: [{ id: 'love', label: 'Love' }, { id: 'pass', label: 'Pass' }, { id: 'later', label: 'Later' }] },
      { item_key: 'k2', kind: 'followup', title: 'Call Alpha Sample', payload: { followup_id: 'f1' }, actions: [{ id: 'done', label: 'Done' }, { id: 'later', label: 'Later' }] },
    ] },
    fn_pull_deck: { cards: [card('m1', 'Alpha Sample', 'b1', '100 Example St', 2495000), card('m3', 'Delta Sample', 'b3', '1000 Pocket Pl', 3400000)], reasons: [{ code: 'price', label: 'Price' }, { code: 'area', label: 'Area' }], reasons_positive: [{ code: 'light', label: 'Light' }], groups: [{ buyer_id: 'b1', buyer: 'Alpha Sample', count: 2, best_score: 9, timeline: 'ASAP' }], waiting_total: 2 },
    fn_pull_waiting: { groups: [], cards: [card('m2', 'Alpha Sample', 'b1', '600 Sample Dr', 4200000)] },
    fn_report_card_candidates: [{ buyer_id: 'b1', name: 'Alpha Sample', timeline: 'ASAP', days_quiet: 25, waiting_count: 2, completeness: [], why: 'quiet 25 days' }],
    fn_prospect_triage_queue: [{ id: 'pr1', address: '800 Sample Ln, Los Angeles, CA 90049', source: 'walk', batch_date: day(-10), batch_n: 2, owner_name: 'Owner One' }],
    fn_lists_overview: [{ id: 'li1', name: 'Sample list', members: 2, member_count: 2, updated_at: ts(-3) }],
    fn_list_get: { id: 'li1', name: 'Sample list', members: [{ id: 'lm1', name: 'Agent Sample', email: 'agent@example.com', phone: '310-555-0100' }] },
    fn_saved_invites: [],
    fn_save_invite_list: { ok: true, saved: 1, skipped: [] },
    fn_mark_match_shown: 'Marked shown',
    fn_agent_invite_list: [{ agent_id: 'a1', name: 'Agent Sample', brokerage: 'Example Realty', email: 'agent@example.com', phone: '310-555-0100', score: 8, reasons: ['works the area'] }],
    fn_rm_plans_for_property: [{ id: 'rm1', name: 'Version 1', updated_at: ts(-2), rooms: 3 }],
    fn_hero_search: [{ id: 'h1', address: '1700 Design Way', neighborhood: 'Brentwood', architect: 'Sample Architect', year_built: 1958, score: 8, why: ['tenure 25 years'] }],
    fn_house_memory: { address: '100 Example St', neighborhood: 'Brentwood', property_id: P(1), match_state: 'one', signals: 0, posts: 0, hero: null, prospect: null, nick_sold: null, nick_listed: null, market_history: null, buyers_who_wanted_it: null },
    fn_house_timeline: [{ property_id: P(1), ts: ts(-2), kind: 'listing', detail: 'Listing · Active', ref: 'l1' }],
    fn_date_state_debuts: [],
    fn_match_gate: null, fn_match_score: { score: 7, why: ['budget'], known: ['beds'], confidence: 'medium' },
    fn_criteria_proposals: [],
    fn_listing_build_read: null,
    fn_build_comps: { ok: false },
  };
  const http = {
    'portal-bridge': { ok: true, buyers: [{ id: 'pb1', name: 'Alpha Sample', email: 'alpha@example.com', active: true, shared_listings: [], unnotified: 0, listings_shared: 0, crm_buyer_id: 'b1' }], listings: [{ id: 'pl1', title: '100 Example St', area: 'Brentwood', status: 'review', source_ref: 'crmlisting:l1' }, { id: 'pl2', title: '600 Sample Dr', area: 'Bird Streets', status: 'published', source_ref: 'crm:o1' }], summary: { published: 1 } },
    'photo-stage': { ok: true, listings: [{ id: 'pl1', title: '100 Example St', address: '100 Example St', area: 'Brentwood', status: 'published', mine: true, price: 2495000, photos: [], n: 0 }], inbox: [{ id: 'in1', address_hint: '100 Example St', sender: 'sender@example.com', source: 'email', paths: [] }], jobs: [], engine: 'sample', spend_usd: 0, needs_photos: 1, needs_photos_mine: 1, urls: {} },
    'photo-links': { ok: true, links: {} },
    push: { key: '' },
  };
  return { tables, rpc, http, functions: { ask: { brief: 'Made-up morning brief.', focus: 'Made-up focus.', answer: 'Made-up answer.' } } };
}

// Runs inside the page in place of supabase.js.
const STUB = `(function () {
  var FX = window.__FX;
  window.__writes = []; window.__rpc = [];
  function get(row, col) { var p = col.split('->>'); return p.length > 1 ? (row[p[0]] || {})[p[1]] : row[col]; }
  function builder(table) {
    var f = [], ord = [], lim = null, from = null, to = null, one = false, maybe = false, write = null;
    var q = {
      select: function () { return q; },
      insert: function (v) { write = { op: 'insert', table: table, v: v }; return q; },
      update: function (v) { write = { op: 'update', table: table, v: v }; return q; },
      upsert: function (v) { write = { op: 'upsert', table: table, v: v }; return q; },
      delete: function () { write = { op: 'delete', table: table }; return q; },
      eq: function (c, v) { f.push(function (r) { var x = get(r, c); if (c === 'archived' && x === undefined) x = false; return String(x) === String(v); }); return q; },
      neq: function (c, v) { f.push(function (r) { return String(get(r, c)) !== String(v); }); return q; },
      in: function (c, a) { f.push(function (r) { return a.map(String).indexOf(String(get(r, c))) !== -1; }); return q; },
      is: function (c, v) { f.push(function (r) { var x = get(r, c); return v === null ? x == null : x === v; }); return q; },
      not: function (c, op, v) { f.push(function (r) { var x = get(r, c); if (op === 'is') return v === null ? x != null : x !== v; return String(x) !== String(v); }); return q; },
      or: function () { return q; }, contains: function () { return q; }, ilike: function () { return q; }, match: function () { return q; }, abortSignal: function () { return q; },
      gte: function (c, v) { f.push(function (r) { return get(r, c) >= v; }); return q; },
      lte: function (c, v) { f.push(function (r) { return get(r, c) <= v; }); return q; },
      gt: function (c, v) { f.push(function (r) { return get(r, c) > v; }); return q; },
      lt: function (c, v) { f.push(function (r) { return get(r, c) < v; }); return q; },
      order: function (c, o) { ord.push([c, !o || o.ascending !== false]); return q; },
      limit: function (n) { lim = n; return q; },
      range: function (a, b) { from = a; to = b; return q; },
      single: function () { one = true; return q; },
      maybeSingle: function () { one = true; maybe = true; return q; },
      then: function (res, rej) {
        var data;
        if (write) {
          window.__writes.push(write);
          if (FX.writeError) return Promise.resolve({ data: null, error: { message: FX.writeError } }).then(res, rej);
          var rows = [].concat(write.v || {}).map(function (v, i) { return Object.assign({ id: 'new' + window.__writes.length + '-' + i }, v); });
          data = one ? rows[0] : rows;
        } else {
          data = (FX.tables[table] || []).filter(function (r) { return f.every(function (g) { return g(r); }); }).slice();
          ord.slice().reverse().forEach(function (o) { data.sort(function (a, b) { var x = a[o[0]], y = b[o[0]]; if (x == y) return 0; if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : 1) * (o[1] ? 1 : -1); }); });
          if (from !== null) data = data.slice(from, to + 1);
          if (lim !== null) data = data.slice(0, lim);
          data = JSON.parse(JSON.stringify(data));
          if (one) data = data[0] || null;
        }
        return Promise.resolve({ data: data, error: null }).then(res, rej);
      }
    };
    return q;
  }
  var session = window.__SIGNED_OUT ? null : { access_token: 'sample-token', user: { id: 'u1', email: 'owner@example.com' } };
  var client = {
    from: builder,
    rpc: function (name, args) {
      window.__rpc.push({ name: name, args: args || {} });
      var v = Object.prototype.hasOwnProperty.call(FX.rpc, name) ? FX.rpc[name] : { ok: true };
      var p = Promise.resolve({ data: JSON.parse(JSON.stringify(v)), error: null });
      p.abortSignal = function () { return p; };
      return p;
    },
    functions: { invoke: function (name, o) { window.__rpc.push({ name: 'fn:' + name, args: (o || {}).body }); return Promise.resolve({ data: FX.functions[name] || { ok: true }, error: null }); } },
    storage: { from: function () { return { remove: function () { return Promise.resolve({ error: null }); }, upload: function () { return Promise.resolve({ error: null }); }, createSignedUrl: function () { return Promise.resolve({ data: { signedUrl: '' }, error: null }); }, createSignedUrls: function () { return Promise.resolve({ data: [], error: null }); }, getPublicUrl: function () { return { data: { publicUrl: '' } }; } }; } },
    auth: {
      getSession: function () { return Promise.resolve({ data: { session: session } }); },
      onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
      signOut: function () { return Promise.resolve({}); },
      signInWithOtp: function () { return Promise.resolve({ error: null }); },
      verifyOtp: function () { return Promise.resolve({ error: null }); }
    }
  };
  window.supabase = { createClient: function () { return client; } };
})();`;

export function stageApp(appPath = APP_PATH) {
  const dir = mkdtempSync(join(tmpdir(), 'spiro-phone-'));
  copyFileSync(appPath, join(dir, 'index.html'));
  writeFileSync(join(dir, 'supabase.js'), STUB);
  const imp = join(dirname(appPath), 'mls-import.js');
  try { copyFileSync(imp, join(dir, 'mls-import.js')); } catch { /* older trees have none */ }
  writeFileSync(join(dir, 'version.json'), '{}');
  try { cpSync(join(dirname(appPath), 'assets'), join(dir, 'assets'), { recursive: true }); } catch { /* older trees have none */ }
  return join(dir, 'index.html');
}

// Opens the app as a signed-in phone. `log` collects everything that went wrong or left the page.
export async function openPhone(browser, staged, { fx = fixtures(), signedOut = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const log = { pageErrors: [], console: [], failed: [], requests: [], dialogs: [], opened: [] };
  page.on('pageerror', (e) => log.pageErrors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.console.push(m.text()); });
  page.on('requestfailed', (r) => log.failed.push(r.url()));
  page.on('dialog', (d) => { log.dialogs.push(d.type() + ': ' + d.message()); d.dismiss().catch(() => {}); });
  page.on('popup', (p) => { log.opened.push(p.url()); p.close().catch(() => {}); });
  await ctx.route(/^https?:/, (route) => {   // context-wide, so popups never leave the machine either
    const u = new URL(route.request().url());
    const fn = (u.pathname.match(/\/functions\/v1\/([^/]+)/) || [])[1];
    log.requests.push(fn || u.hostname + u.pathname);
    if (fn) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(fx.http[fn] || { ok: true }) });
    if (/leaflet.*\.js$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.L=(function(){var c=new Proxy(function(){return c},{get:function(t,k){return k==="then"?undefined:c},apply:function(){return c}});return c})();' });
    if (/\.js$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
    return route.fulfill({ status: 200, contentType: /\.css$/.test(u.pathname) ? 'text/css' : 'text/plain', body: '' });
  });
  await page.addInitScript(([f, out]) => { window.__FX = f; window.__SIGNED_OUT = out; }, [fx, signedOut]);
  await page.goto('file://' + staged);
  await page.waitForTimeout(450);
  return { page, ctx, log };
}
