// Data access layer – every read/write goes through Supabase (RLS enforced server-side).
import { sb, BUCKET } from './supabase.js';
import { state, me } from './state.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
const bid = () => state.building?.id;
// buildings: explicit columns only – invite_code is hidden at the DB level (migration 006)
const BUILDING_COLS = 'id, name, address, created_by, created_at, finance_public';
export const getInviteCode = () => sb.rpc('get_invite_code', { p_building: bid() }).then(must);

// ---------- auth / profile / membership ----------
export const signIn = (email, password) => sb.auth.signInWithPassword({ email, password }).then(must);
export const signUp = (email, password, full_name, privacy_version, terms_version) =>
  sb.auth.signUp({ email, password, options: { data: { full_name, privacy_version, terms_version }, emailRedirectTo: location.origin + location.pathname } }).then(must);
// consent to the terms of use and the privacy policy (migration 012), each with its own version and time:
// { privacy, terms } booleans; null when the server does not have it yet (never blocks anything)
// this resident only (explicit, besides the server rule), this exact version; null = could not check → callers show
// nothing (never "accepted")
export const legalConsent = async (pv, tv) => {
  if (!me()) return null;
  const [p, t] = await Promise.all([sb.from('privacy_consents').select('policy_version').eq('user_id', me()).eq('policy_version', pv).maybeSingle(),
    sb.from('terms_consents').select('terms_version').eq('user_id', me()).eq('terms_version', tv).maybeSingle()]);
  return p.error || t.error ? null : { privacy: !!p.data, terms: !!t.data };
};
export const acceptLegal = (pv, tv) => sb.rpc('accept_legal_documents', { p_privacy: pv, p_terms: tv }).then(must);
export const signOut = () => sb.auth.signOut();
export const requestPasswordReset = (email) =>
  sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + '?reset=1' }).then(must);
export const setNewPassword = (password) => sb.auth.updateUser({ password }).then(must);

export const getProfile = () => sb.from('profiles').select('*').eq('id', me()).maybeSingle().then(must);
export const updateProfile = (patch) => sb.from('profiles').update(patch).eq('id', me()).select().single().then(must);

export const myMemberships = () =>
  sb.from('memberships').select(`*, building:buildings(${BUILDING_COLS})`).eq('user_id', me()).order('created_at').then(must);
export const createBuilding = (name, address, displayName, apartment) =>
  sb.rpc('create_building', { p_name: name, p_address: address, p_display_name: displayName, p_apartment: apartment }).then(must);
export const requestJoin = (code, displayName, apartment) =>
  sb.rpc('request_join', { p_code: code, p_display_name: displayName, p_apartment: apartment }).then(must);
export const updateMyMembership = (patch) =>
  sb.from('memberships').update(patch).eq('building_id', bid()).eq('user_id', me()).select().single().then(must);

export const listMembers = () =>
  sb.from('memberships').select('*').eq('building_id', bid()).order('apartment').then(must);
export const setMember = (userId, patch) =>
  sb.from('memberships').update(patch).eq('building_id', bid()).eq('user_id', userId).select().single().then(must);
export const removeMember = (userId) =>
  sb.from('memberships').delete().eq('building_id', bid()).eq('user_id', userId).then(must);
export const regenerateCode = () => sb.rpc('regenerate_invite_code', { p_building: bid() }).then(must);

// ---------- posts ----------
export function listPosts({ kind, q, limit = 50, pinnedOnly } = {}) {
  let query = sb.from('posts').select('*').eq('building_id', bid())
    .order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(limit);
  if (kind) query = query.eq('kind', kind);
  if (pinnedOnly) query = query.or('pinned.eq.true,kind.eq.announcement');
  if (q) { const s = q.replace(/[%,()]/g, ' '); query = query.or(`title.ilike.%${s}%,body.ilike.%${s}%`); }
  return query.then(must);
}
export const getPost = (id) => sb.from('posts').select('*').eq('id', id).maybeSingle().then(must);
export const createPost = (p) => sb.from('posts').insert({ ...p, building_id: bid(), author_id: me() }).select().single().then(must);
export const updatePost = (id, patch) => sb.from('posts').update(patch).eq('id', id).select().single().then(must);
export const deletePost = (id) => sb.from('posts').delete().eq('id', id).select().then((r) => {
  const rows = must(r); if (!rows.length) throw new Error('forbidden'); return rows;
});

// ---------- comments ----------
export const listComments = (field, id) =>
  sb.from('comments').select('*').eq(field, id).order('created_at').then(must);
export const addComment = (field, id, body) =>
  sb.from('comments').insert({ building_id: bid(), [field]: id, author_id: me(), body }).select().single().then(must);
export const deleteComment = (id) => sb.from('comments').delete().eq('id', id).then(must);

// ---------- requests (borrow / offer help / interest) ----------
export const listRequests = (postId) =>
  sb.from('post_requests').select('*').eq('post_id', postId).order('created_at', { ascending: false }).then(must);
export const createRequest = (postId, r) =>
  sb.from('post_requests').insert({ ...r, post_id: postId, building_id: bid(), requester_id: me() }).select().single().then(must);
export const setRequestStatus = (id, status) =>
  sb.from('post_requests').update({ status }).eq('id', id).select().single().then(must);

// ---------- issues ----------
export function listIssues({ status } = {}) {
  let q = sb.from('issues').select('*').eq('building_id', bid()).order('created_at', { ascending: false }).limit(100);
  if (status) q = q.eq('status', status);
  return q.then(must);
}
export const getIssue = (id) => sb.from('issues').select('*').eq('id', id).maybeSingle().then(must);
export const createIssue = (i) => sb.from('issues').insert({ ...i, building_id: bid(), reporter_id: me() }).select().single().then(must);
export const updateIssue = (id, patch) => sb.from('issues').update(patch).eq('id', id).select().single().then(must);
export const deleteIssue = (id) => sb.from('issues').delete().eq('id', id).then(must);

// ---------- notifications ----------
export const listNotifications = () =>
  sb.from('notifications').select('*').eq('user_id', me()).order('created_at', { ascending: false }).limit(50).then(must);
export const unreadCount = () =>
  sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', me()).eq('is_read', false)
    .then((r) => { if (r.error) throw r.error; return r.count || 0; });
export const markRead = (id) => sb.from('notifications').update({ is_read: true }).eq('id', id).then(must);
export const markAllRead = () => sb.from('notifications').update({ is_read: true }).eq('user_id', me()).eq('is_read', false).then(must);

// ---------- history ----------
export const history = (table, rowId) =>
  sb.from('audit_log').select('*').eq('table_name', table).eq('row_id', rowId).order('id', { ascending: false }).then(must);

// ---------- storage ----------
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export async function uploadImages(files) {
  const paths = [];
  for (const f of [...files].slice(0, 6)) {
    if (!TYPES.includes(f.type)) throw new Error(`הקובץ ${f.name} אינו תמונה נתמכת`);
    const file = f.size > 1.5 * 1024 * 1024 ? await shrink(f) : f;
    if (file.size > MAX_BYTES) throw new Error(`הקובץ ${f.name} גדול מ-5MB`);
    const ext = file.type.split('/')[1].replace('jpeg', 'jpg');
    const path = `${bid()}/${me()}/${crypto.randomUUID()}.${ext}`;
    must(await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false }));
    paths.push(path);
  }
  return paths;
}
export async function removeImages(paths) { if (paths?.length) await sb.storage.from(BUCKET).remove(paths); }

const urlCache = new Map();
export async function signedUrls(paths) {
  const missing = paths.filter((p) => !urlCache.has(p));
  if (missing.length) {
    const data = must(await sb.storage.from(BUCKET).createSignedUrls(missing, 3600));
    data.forEach((d) => d.signedUrl && urlCache.set(d.path, d.signedUrl));
  }
  return paths.map((p) => urlCache.get(p)).filter(Boolean);
}

// Downscale large photos (phones produce 4–12MB images) to max 1600px JPEG
function shrink(file) {
  return new Promise((resolve) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => resolve(b ? new File([b], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

// ---------- generic helpers for stage-3 modules (building-scoped, RLS enforced) ----------
/** list rows of the current building. opts: { order: [col, asc], eq: {col: val}, limit } */
export function list(table, { order = ['created_at', false], eq = {}, limit = 200, select = '*' } = {}) {
  let q = sb.from(table).select(select).eq('building_id', bid()).order(order[0], { ascending: order[1] }).limit(limit);
  for (const [k, v] of Object.entries(eq)) q = q.eq(k, v);
  return q.then(must);
}
export const insert = (table, row) => sb.from(table).insert({ ...row, building_id: bid() }).select().single().then(must);
export const update = (table, match, patch) => {
  let q = sb.from(table).update(patch);
  for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
  return q.select().then((r) => { const rows = must(r); if (!rows.length) throw new Error('forbidden'); return rows[0]; });
};
export const remove = (table, match) => {
  let q = sb.from(table).delete();
  for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
  return q.select().then((r) => { const rows = must(r); if (!rows.length) throw new Error('forbidden'); return rows; });
};
export const myVotes = (pollIds) => pollIds.length
  ? sb.from('poll_votes').select('poll_id, option_index').in('poll_id', pollIds).eq('user_id', me()).then(must) : Promise.resolve([]);
export const setBuilding = (patch) => sb.from('buildings').update(patch).eq('id', bid()).select(BUILDING_COLS).single().then(must);

// ---------- messages ----------
export const myMessages = () =>
  sb.from('messages').select('*').eq('building_id', bid()).or(`sender_id.eq.${me()},recipient_id.eq.${me()}`)
    .order('created_at', { ascending: true }).limit(1000).then(must);
export const sendMessage = (to, body) =>
  sb.from('messages').insert({ building_id: bid(), sender_id: me(), recipient_id: to, body }).select().single().then(must);
export const markThreadRead = (from) =>
  sb.from('messages').update({ read_at: new Date().toISOString() }).eq('recipient_id', me()).eq('sender_id', from).is('read_at', null).then(must);
export const unreadMessages = () =>
  sb.from('messages').select('id', { count: 'exact', head: true }).eq('recipient_id', me()).is('read_at', null)
    .then((r) => { if (r.error) throw r.error; return r.count || 0; });

// ---------- documents (PDF/images); committee-only files go under .../private/ ----------
export async function uploadDocument(file, committeeOnly) {
  const okType = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.type);
  if (!okType) throw new Error('ניתן להעלות קובצי PDF או תמונות בלבד');
  if (file.size > 10 * 1024 * 1024) throw new Error('הקובץ גדול מ-10MB');
  const ext = file.type === 'application/pdf' ? 'pdf' : file.type.split('/')[1].replace('jpeg', 'jpg');
  const path = `${bid()}/${me()}/${committeeOnly ? 'private/' : 'docs/'}${crypto.randomUUID()}.${ext}`;
  must(await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type }));
  return path;
}

// ---------- stage 4: profile picture (optional), search, feedback, push ----------
const AVATARS = 'avatars';
/** crop to a centred square, 400px JPEG – small and fast for neighbours to load */
function squareJpeg(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(img.width, img.height), out = Math.min(400, s), c = document.createElement('canvas');
      c.width = c.height = out;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, out, out);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('לא ניתן לעבד את התמונה'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('הקובץ אינו תמונה תקינה')); };
    img.src = url;
  });
}
export async function setAvatar(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('יש לבחור תמונה (JPG או PNG)');
  if (file.size > 15 * 1024 * 1024) throw new Error('התמונה גדולה מדי');
  const blob = await squareJpeg(file);
  const path = `${me()}/${crypto.randomUUID()}.jpg`;
  must(await sb.storage.from(AVATARS).upload(path, blob, { contentType: 'image/jpeg' }));
  const old = state.profile?.avatar_path;
  const profile = await updateProfile({ avatar_path: path });
  if (old) sb.storage.from(AVATARS).remove([old]).catch(() => {});
  return profile;
}
export async function removeAvatar() {
  const old = state.profile?.avatar_path;
  const profile = await updateProfile({ avatar_path: null });
  if (old) await sb.storage.from(AVATARS).remove([old]).catch(() => {});
  return profile;
}
/** uid → signed URL for everyone in `uids` who has a picture (RLS: only neighbours) */
export async function avatarUrls(uids) {
  if (!uids.length) return new Map();
  const rows = must(await sb.from('profiles').select('id, avatar_path').in('id', uids).not('avatar_path', 'is', null));
  if (!rows.length) return new Map();
  const signed = must(await sb.storage.from(AVATARS).createSignedUrls(rows.map((r) => r.avatar_path), 86400));
  const byPath = new Map(signed.filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
  return new Map(rows.filter((r) => byPath.has(r.avatar_path)).map((r) => [r.id, byPath.get(r.avatar_path)]));
}

export const search = (q) => sb.rpc('search_community', { p_building: bid(), p_q: q }).then(must);

export const sendFeedback = ({ kind, message }) => sb.from('app_feedback').insert({
  kind, message, building_id: bid() || null,
  page: (state.prevPage || location.hash || '').slice(0, 200), user_agent: navigator.userAgent.slice(0, 400),
}).then(must);

export const savePushSubscription = (s) => sb.rpc('save_push_subscription', { p_endpoint: s.endpoint, p_p256dh: s.keys.p256dh, p_auth: s.keys.auth }).then(must);
export const deletePushSubscription = (endpoint) => sb.from('push_subscriptions').delete().eq('endpoint', endpoint).then(must);

// ---------- V2 parking ----------
export const reserveParking = (id) => sb.rpc('reserve_parking', { p_offer: id }).then(must);
export const releaseParking = (id) => sb.rpc('release_parking', { p_offer: id }).then(must);
export const listParking = () => sb.from('parking_offers').select('*').eq('building_id', bid())
  .gt('ends_at', new Date().toISOString()).in('status', ['available', 'pending', 'booked']).order('starts_at').then(must);
export const publishParking = (row) => insert('parking_offers', row);
export const lastSpotLabel = () => sb.from('parking_offers').select('spot_label').eq('building_id', bid()).eq('owner_id', me())
  .order('created_at', { ascending: false }).limit(1).then(must).then((r) => r[0]?.spot_label || '');

// ---------- V2 onboarding & push ----------
export const sendTestPush = () => sb.rpc('send_test_push').then(must);
export const myPushDevices = () => sb.rpc('my_push_devices').then(must);
export const isOnboardedV2 = () => sb.from('onboarding_v2').select('user_id').eq('user_id', me()).maybeSingle()
  .then(({ data, error }) => (error ? null : !!data));   // null = table missing (migration 009 not applied)
export const markOnboardedV2 = () => sb.from('onboarding_v2').insert({ user_id: me() }).then(must);
export const savePushPrefs = (prefs) => updateProfile({ push_prefs: prefs });
