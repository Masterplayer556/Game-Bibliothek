// Raw rows, as read from the database.
import type { TimeToBeat } from "../igdb/time-to-beat";
import type { ConnectionStatus, DeviceKind, GameStatus, LocalDate, PlatformId } from "../types";

export interface GameRow {
  id: string;
  title: string;
  cover_url: string | null;
  genres: string[] | null;
  release_year: number | null;
  igdb_id: number | null;
  /** How long the game takes (IGDB), in minutes; null = unknown. */
  time_to_beat: TimeToBeat | null;
}

export interface PlatformGameRow {
  id: string;
  game_id: string | null;
  platform: PlatformId;
  source: string;
  external_id: string;
  title: string;
  cover_url: string | null;
  device_kind: DeviceKind | null;
  owned: boolean;
  first_played_at: string | null;
  last_played_at: string | null;
  total_playtime_minutes: number;
  achievements_unlocked: number | null;
  achievements_total: number | null;
}

export interface DeviceRow {
  id: string;
  platform: PlatformId;
  kind: DeviceKind;
  label: string;
}

export interface DailyPlaytimeRow {
  /** Row id and last change: only used to read changes again («nur Änderungen laden»). */
  id?: number;
  updated_at?: string;
  platform_game_id: string;
  device_id: string;
  play_date: LocalDate;
  minutes: number;
  source: string;
  estimated: boolean;
}

export interface SnapshotRow {
  platform_game_id: string;
  taken_at: string;
  total_minutes: number;
  last_played_at: string | null;
}

export interface AchievementRow {
  /** Row id and last change: only used to read changes again («nur Änderungen laden»). */
  id?: number;
  updated_at?: string;
  platform_game_id: string;
  external_id: string;
  name: string;
  description: string | null;
  icon_url: string | null;
  unlocked_at: string | null;
  rarity_percent: number | null;
  tier: string | null;
  /** Hidden («secret») trophy or achievement: its name and text are spoilers until it is unlocked */
  hidden?: boolean | null;
}

export interface UserDataRow {
  game_id: string;
  status: GameStatus | null;
  favorite: boolean;
  note: string | null;
  hide_from_pile: boolean;
  hidden: boolean;
  /** 1 to 10, null = not rated. */
  rating: number | null;
  /** «Durchgespielt am». */
  completed_on: LocalDate | null;
  /** Price paid in CHF; null = not entered. (Missing in copies cached before it existed.) */
  price_chf?: number | null;
  /** How I got the game; null = not entered. */
  acquired_via?: AcquiredVia | null;
}

export const ACQUIRED_VIA = ["bought", "gift", "subscription", "free"] as const;
export type AcquiredVia = (typeof ACQUIRED_VIA)[number];

export interface ConnectionRow {
  adapter_id: string;
  platform: PlatformId;
  status: ConnectionStatus;
  enabled: boolean;
  configured: boolean;
  last_sync_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  data_since: LocalDate | null;
  token_expires_at: string | null;
  details: Record<string, unknown> | null;
}

/** One «Spieltagebuch» entry. */
export interface JournalRow {
  id: string;
  game_id: string;
  entry_date: LocalDate;
  body: string;
}

export interface RawData {
  games: GameRow[];
  platformGames: PlatformGameRow[];
  devices: DeviceRow[];
  daily: DailyPlaytimeRow[];
  snapshots: SnapshotRow[];
  achievements: AchievementRow[];
  userData: UserDataRow[];
  connections: ConnectionRow[];
  settings: Record<string, unknown>;
  /** «Spieltagebuch»; missing in copies cached before it existed. */
  journal?: JournalRow[];
}
