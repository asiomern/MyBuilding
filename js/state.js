// Session-wide in-memory state. Shared data lives ONLY in Supabase;
// localStorage holds just the user's selected building id (a UI preference).
export const state = {
  user: null,          // auth user
  profile: null,       // public.profiles row
  memberships: [],     // my memberships (all buildings, incl. pending) joined with building
  building: null,      // current building row
  membership: null,    // my membership in current building
  members: new Map(),  // user_id → { display_name, apartment, role } for current building
  unread: 0,
  avatars: new Map(),  // user_id → signed URL of profile picture (only neighbours who uploaded one)
};
export const isApproved = () => state.membership?.status === 'approved';
export const isManager = () => isApproved() && ['committee', 'admin'].includes(state.membership.role);
export const isAdmin = () => isApproved() && state.membership.role === 'admin';
export const me = () => state.user?.id;
export const memberName = (uid) => state.members.get(uid)?.display_name || 'דייר/ת';
export const memberApt = (uid) => state.members.get(uid)?.apartment || '';
const KEY = 'mybuilding.currentBuilding';
export const savedBuildingId = () => localStorage.getItem(KEY);
export const saveBuildingId = (id) => id ? localStorage.setItem(KEY, id) : localStorage.removeItem(KEY);
