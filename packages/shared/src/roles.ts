/** Access levels, lowest to highest. Permissions are cumulative. */
export const ROLES = ['player', 'staff', 'moderator', 'admin', 'senior_admin', 'owner'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  player: 'Player',
  staff: 'Staff',
  moderator: 'Moderator',
  admin: 'Administrator',
  senior_admin: 'Senior Administrator',
  owner: 'Owner',
};

/** Minimum role that holds each permission. */
export const PERMISSIONS = {
  'dashboard.view': 'staff',
  'players.view': 'staff',
  'chatlog.view': 'staff',
  'moderation.warn': 'moderator',
  'moderation.mute': 'moderator',
  'moderation.kick': 'moderator',
  'moderation.tempban': 'moderator',
  'audit.view': 'moderator',
  'moderation.ban': 'admin',
  'players.manage': 'admin',
  'economy.view': 'admin',
  'economy.adjust': 'admin',
  'content.manage': 'admin',
  'ui.edit': 'admin',
  'announcements.manage': 'admin',
  'ui.publish': 'senior_admin',
  'config.manage': 'senior_admin',
  'roles.manage': 'owner',
  'backups.manage': 'owner',
} as const satisfies Record<string, Role>;
export type Permission = keyof typeof PERMISSIONS;

export const rank = (role: Role): number => ROLES.indexOf(role);
export const hasPermission = (role: Role, permission: Permission): boolean =>
  rank(role) >= rank(PERMISSIONS[permission]);
export const permissionsFor = (role: Role): Permission[] =>
  (Object.keys(PERMISSIONS) as Permission[]).filter((p) => hasPermission(role, p));
/** Staff may only act on accounts strictly below them (owners may act on anyone but themselves). */
export const canActOn = (actor: Role, target: Role): boolean => actor === 'owner' || rank(actor) > rank(target);
