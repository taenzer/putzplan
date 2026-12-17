import {
  bigserial,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { AdapterAccountType } from "next-auth/adapters";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });

// ---------------------------------------------------------------------------
// Auth.js tables (names and columns as expected by @auth/drizzle-adapter)
// ---------------------------------------------------------------------------

export const users = pgTable("user", {
  id: id(),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),
  /** Set when the account was deleted; the row stays for history (anonymised). */
  deletedAt: ts("deleted_at"),
  /** Chosen profile colour (a key of AVATAR_COLORS); null = derived from the id. */
  avatarColor: text("avatar_color"),
  /** Version of the uploaded profile picture (in its URL, for caching); null = none. */
  avatarVersion: integer("avatar_version"),
});

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/** Uploaded profile pictures, apart from `user` so they are only loaded when shown. */
export const userAvatars = pgTable("user_avatar", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(),
  data: bytea("data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const accounts = pgTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

// ---------------------------------------------------------------------------
// Households & membership
// ---------------------------------------------------------------------------

export const households = pgTable("household", {
  id: id(),
  name: text("name").notNull(),
  // Draft settings (SPEC §5.2); snapshotted into each round when it starts.
  timezone: text("timezone").notNull().default("Europe/Berlin"),
  roundLengthWeeks: integer("round_length_weeks").notNull().default(1),
  startWeekday: integer("start_weekday").notNull().default(1),
  fairnessThreshold: integer("fairness_threshold").notNull().default(2),
  settingsUpdatedAt: ts("settings_updated_at").notNull().defaultNow(),
  planStartedAt: ts("plan_started_at"),
  firstRoundStartsAt: ts("first_round_starts_at"),
  /** Blocks assigned by hand for the first round (block id → user id), SPEC §6.1. */
  firstRoundAssignments: jsonb("first_round_assignments").$type<Record<string, string>>(),
  createdAt: createdAt(),
});

export type MemberRole = "admin" | "member";

export const memberships = pgTable(
  "membership",
  {
    id: id(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    role: text("role").$type<MemberRole>().notNull().default("member"),
    joinedAt: ts("joined_at").notNull().defaultNow(),
    leftAt: ts("left_at"),
  },
  (t) => [
    uniqueIndex("membership_active_unique")
      .on(t.householdId, t.userId)
      .where(sql`${t.leftAt} is null`),
    index("membership_user_idx").on(t.userId),
  ],
);

/** One multi-use invite link per household (SPEC §4). */
export const invites = pgTable("invite", {
  householdId: text("household_id")
    .primaryKey()
    .references(() => households.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: ts("expires_at").notNull(),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Configuration (draft)
// ---------------------------------------------------------------------------

export const blocks = pgTable(
  "block",
  {
    id: id(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    archivedAt: ts("archived_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("block_household_idx").on(t.householdId)],
);

export const tasks = pgTable(
  "task",
  {
    id: id(),
    blockId: text("block_id")
      .notNull()
      .references(() => blocks.id, { onDelete: "cascade" }),
    /** Set for subtasks (exactly one level). */
    parentTaskId: text("parent_task_id"),
    name: text("name").notNull(),
    /** Optional short description, max. 255 characters (validated in the service). */
    description: text("description"),
    position: integer("position").notNull(),
    intervalRounds: integer("interval_rounds").notNull().default(1),
    archivedAt: ts("archived_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("task_block_idx").on(t.blockId), index("task_parent_idx").on(t.parentTaskId)],
);

/**
 * Pause of one member (userId set) or the whole household (userId null).
 * Selected as rounds in the UI, stored as the start dates of the first and last
 * paused round (household time zone, inclusive) – SPEC §19.8.
 */
export const pauses = pgTable(
  "pause",
  {
    id: id(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id),
    fromDate: date("from_date").notNull(),
    toDate: date("to_date").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("pause_household_idx").on(t.householdId)],
);

// ---------------------------------------------------------------------------
// Rounds (frozen snapshots)
// ---------------------------------------------------------------------------

export type RoundStatus = "active" | "closed" | "paused";

export interface RoundSettingsSnapshot {
  timezone: string;
  roundLengthWeeks: number;
  startWeekday: number;
  fairnessThreshold: number;
}

export const rounds = pgTable(
  "round",
  {
    id: id(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    /** Counts only non-paused rounds; null for paused rounds. */
    activeSeq: integer("active_seq"),
    startsAt: ts("starts_at").notNull(),
    endsAt: ts("ends_at").notNull(),
    status: text("status").$type<RoundStatus>().notNull(),
    settings: jsonb("settings").$type<RoundSettingsSnapshot>().notNull(),
    createdAt: createdAt(),
    /** When the admin last applied the configuration to this round right away (SPEC §5.3). */
    configAppliedAt: ts("config_applied_at"),
    closedAt: ts("closed_at"),
  },
  (t) => [uniqueIndex("round_household_seq_unique").on(t.householdId, t.seq)],
);

/** Every member at the start of a round, including paused ones. */
export const roundMembers = pgTable(
  "round_member",
  {
    roundId: text("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    paused: boolean("paused").notNull(),
    quota: integer("quota").notNull().default(0),
    gotExtra: boolean("got_extra").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.roundId, t.userId] })],
);

export const roundBlocks = pgTable(
  "round_block",
  {
    id: id(),
    roundId: text("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    blockId: text("block_id")
      .notNull()
      .references(() => blocks.id),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    /** Original assignment – the basis of the rotation. */
    assignedUserId: text("assigned_user_id").references(() => users.id),
    /** Current holder of the block (changes with block handovers); null = orphaned. */
    holderId: text("holder_id").references(() => users.id),
  },
  (t) => [index("round_block_round_idx").on(t.roundId)],
);

export const roundItems = pgTable(
  "round_item",
  {
    id: id(),
    roundId: text("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    roundBlockId: text("round_block_id")
      .notNull()
      .references(() => roundBlocks.id, { onDelete: "cascade" }),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id),
    /** Container item for subtasks. */
    parentItemId: text("parent_item_id"),
    name: text("name").notNull(),
    description: text("description"),
    position: integer("position").notNull(),
    isLeaf: boolean("is_leaf").notNull(),
    intervalRounds: integer("interval_rounds"),
    /** null = orphaned */
    responsibleId: text("responsible_id").references(() => users.id),
    completedAt: ts("completed_at"),
    /** Leaves only; containers are completed implicitly. */
    completedBy: text("completed_by").references(() => users.id),
  },
  (t) => [
    index("round_item_round_idx").on(t.roundId),
    index("round_item_block_idx").on(t.roundBlockId),
    index("round_item_task_idx").on(t.taskId),
  ],
);

// ---------------------------------------------------------------------------
// Handovers, events, comments, notifications
// ---------------------------------------------------------------------------

export const handovers = pgTable(
  "handover",
  {
    id: id(),
    roundId: text("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    roundBlockId: text("round_block_id")
      .notNull()
      .references(() => roundBlocks.id, { onDelete: "cascade" }),
    /** null = the whole block was handed over */
    rootItemId: text("root_item_id").references(() => roundItems.id, { onDelete: "cascade" }),
    fromUserId: text("from_user_id")
      .notNull()
      .references(() => users.id),
    toUserId: text("to_user_id")
      .notNull()
      .references(() => users.id),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
    rejectedAt: ts("rejected_at"),
    rejectReason: text("reject_reason"),
  },
  (t) => [index("handover_round_idx").on(t.roundId)],
);

export const handoverItems = pgTable(
  "handover_item",
  {
    handoverId: text("handover_id")
      .notNull()
      .references(() => handovers.id, { onDelete: "cascade" }),
    roundItemId: text("round_item_id")
      .notNull()
      .references(() => roundItems.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.handoverId, t.roundItemId] })],
);

export type EventType =
  | "round_started"
  | "round_closed"
  | "checked"
  | "unchecked"
  | "complained"
  | "container_completed"
  | "container_reopened"
  | "handed_over"
  | "handover_rejected"
  | "expired"
  | "orphaned"
  | "config_applied";

/** Append-only event log (SPEC §9, §17). */
export const events = pgTable(
  "event",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    roundId: text("round_id").references(() => rounds.id, { onDelete: "cascade" }),
    actorId: text("actor_id").references(() => users.id),
    type: text("type").$type<EventType>().notNull(),
    roundItemId: text("round_item_id"),
    roundBlockId: text("round_block_id"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("event_round_idx").on(t.roundId), index("event_household_idx").on(t.householdId)],
);

export const comments = pgTable(
  "comment",
  {
    id: id(),
    roundBlockId: text("round_block_id")
      .notNull()
      .references(() => roundBlocks.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id),
    text: text("text").notNull(),
    createdAt: createdAt(),
    editedAt: ts("edited_at"),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("comment_block_idx").on(t.roundBlockId)],
);

export type NotificationType =
  | "round_started"
  | "round_updated"
  | "handover_received"
  | "handover_rejected"
  | "complaint";

export const notifications = pgTable(
  "notification",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    type: text("type").$type<NotificationType>().notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    readAt: ts("read_at"),
  },
  (t) => [index("notification_user_idx").on(t.userId, t.householdId)],
);

export const hintDismissals = pgTable(
  "hint_dismissal",
  {
    roundItemId: text("round_item_id")
      .notNull()
      .references(() => roundItems.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roundItemId, t.userId] })],
);
