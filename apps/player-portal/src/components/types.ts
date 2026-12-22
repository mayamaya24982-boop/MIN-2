export type Character = {
  id: string; slot: number; name: string; firstName: string; lastName: string; backstory: string; level: number; xp: number; reputation: number;
  playtimeSeconds: number; cash: number; bank: number; job: string | null; active: boolean;
};
export type Me = {
  account: { id: string; username: string; role: string; roleLabel: string; createdAt: number; lastLoginAt: number | null; mutedUntil: number | null };
  permissions: string[];
  sessionId: string;
  link: { uuid: string; name: string; linked_at: number; last_seen_at: number | null } | null;
  characters: Character[];
  maxCharacters: number;
  adminUrl: string | null;
  minecraftAddress: string;
};
