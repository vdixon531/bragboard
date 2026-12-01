export interface Profile {
  id: string;
  display_name: string;
  avatar: string;
  color: string;
  onboarded: boolean;
  /** IANA timezone saved from the browser; null until the app has been opened since it was added. */
  timezone?: string | null;
  /** Today's card: games added on top of your leagues' games, and games hidden from it. */
  card_add?: string[];
  card_hide?: string[];
}

export interface League {
  id: string;
  name: string;
  invite_code: string;
  theme: string;
  games: string[];
  created_by: string;
  created_at: string;
}

export interface Member {
  user_id: string;
  role: 'owner' | 'member';
  joined_at: string;
  profile: Profile;
}

export interface Score {
  id: number;
  user_id: string;
  game_id: string;
  day: string;
  score: number;
  points: number;
  display: string;
  failed: boolean;
  puzzle: string | null;
  meta: Record<string, unknown>;
  source: string;
  created_at: string;
}
