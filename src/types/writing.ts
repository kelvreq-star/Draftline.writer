import type { Timestamp } from 'firebase/firestore';

export type ProjectStatus = 'active' | 'paused' | 'completed';
export type SessionSource = 'editor' | 'manual';
export type BackupTrigger = 'manual' | 'auto' | 'bulk' | 'pre-restore';
export type ResourceKind = 'online' | 'offline' | 'note';
export type ThemePreference = 'light' | 'dark';
export type EthnographyMethod = 'observation' | 'interview' | 'memo' | 'artifact' | 'reflexivity';
export type EthnographyConsentStatus =
  | 'anonymized'
  | 'verbal-consent'
  | 'written-consent'
  | 'public-setting';

export interface UserSettings {
  id: string;
  ownerId: string;
  displayName: string;
  email: string;
  dailyWordGoal: number;
  weeklyWordGoal: number;
  activeDays: number[];
  autoBackupEnabled: boolean;
  themePreference: ThemePreference;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface WritingProject {
  id: string;
  ownerId: string;
  title: string;
  genre: string;
  description: string;
  targetWords: number;
  currentWords: number;
  deadline: string;
  status: ProjectStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface WritingSession {
  id: string;
  ownerId: string;
  projectId: string;
  dateKey: string;
  wordCount: number;
  durationMinutes: number;
  note: string;
  source: SessionSource;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface WritingDocument {
  id: string;
  ownerId: string;
  projectId: string;
  parentId?: string;
  sortOrder?: number;
  title: string;
  content: string;
  wordCount: number;
  backupCount: number;
  lastBackupWordCount: number;
  lastBackupAtMs: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DocumentBackup {
  id: string;
  ownerId: string;
  documentId: string;
  title: string;
  content: string;
  wordCount: number;
  trigger: BackupTrigger;
  summary: string;
  createdAt?: Timestamp | null;
}

export interface ResourceItem {
  id: string;
  ownerId: string;
  projectId: string;
  kind: ResourceKind;
  title: string;
  url: string;
  location: string;
  content: string;
  tags: string[];
  pinned: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface EthnographyNote {
  id: string;
  ownerId: string;
  projectId: string;
  studyName: string;
  title: string;
  method: EthnographyMethod;
  fieldSite: string;
  participants: string;
  observedDate: string;
  fieldNotes: string;
  analysis: string;
  themes: string[];
  consentStatus: EthnographyConsentStatus;
  pinned: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type TeamRole = 'owner' | 'editor' | 'reviewer';
export type InviteDefaultRole = 'editor' | 'reviewer';

export interface UserTeamMembership {
  id: string;
  ownerId: string;
  teamId: string;
  teamName: string;
  joinedAt?: Timestamp | null;
}

export interface WritingTeam {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  sprintGoalWords: number;
  inviteCode: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TeamInvite {
  id: string;
  teamId: string;
  teamName: string;
  createdByUid: string;
  defaultRole: InviteDefaultRole;
  createdAt?: Timestamp | null;
}

export interface TeamMember {
  id: string;
  uid: string;
  displayName: string;
  role: TeamRole;
  inviteCode: string;
  wordsContributed: number;
  joinedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TeamDocument {
  id: string;
  teamId: string;
  title: string;
  content: string;
  wordCount: number;
  lastEditedByUid: string;
  lastEditedByName: string;
  createdByUid: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TeamComment {
  id: string;
  teamId: string;
  documentId: string;
  authorUid: string;
  authorName: string;
  body: string;
  resolved: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TeamResource {
  id: string;
  teamId: string;
  authorUid: string;
  authorName: string;
  kind: ResourceKind;
  title: string;
  url: string;
  location: string;
  content: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

// Blueprint volumetric limits synchronized with firebase-blueprint.json & firestore.rules
export const LIMITS = {
  DISPLAY_NAME_MAX: 120,
  EMAIL_MAX: 200,
  DAILY_GOAL_MIN: 50,
  DAILY_GOAL_MAX: 50000,
  WEEKLY_GOAL_MIN: 50,
  WEEKLY_GOAL_MAX: 350000,
  PROJECT_TITLE_MAX: 140,
  PROJECT_GENRE_MAX: 60,
  PROJECT_DESC_MAX: 500,
  PROJECT_TARGET_MIN: 100,
  PROJECT_TARGET_MAX: 2000000,
  PROJECT_CURRENT_MAX: 5000000,
  DEADLINE_MAX: 20,
  SESSION_WORDS_MIN: 1,
  SESSION_WORDS_MAX: 250000,
  SESSION_DURATION_MAX: 1440,
  SESSION_NOTE_MAX: 400,
  DOC_TITLE_MAX: 180,
  DOC_CONTENT_MAX: 350000,
  DOC_WORDS_MAX: 250000,
  DOC_SORT_MAX: 100000,
  BACKUP_SUMMARY_MAX: 240,
  RESOURCE_TITLE_MAX: 180,
  RESOURCE_URL_MAX: 1000,
  RESOURCE_LOCATION_MAX: 300,
  RESOURCE_CONTENT_MAX: 50000,
  RESOURCE_TAGS_MAX: 8,
  RESOURCE_TAG_LEN_MAX: 40,
  TEAM_NAME_MAX: 120,
  TEAM_DESC_MAX: 400,
  TEAM_GOAL_MIN: 100,
  TEAM_GOAL_MAX: 5000000,
  TEAM_COMMENT_MAX: 2000,
  ETHNO_STUDY_MAX: 140,
  ETHNO_TITLE_MAX: 180,
  ETHNO_SITE_MAX: 180,
  ETHNO_PARTICIPANTS_MAX: 180,
  ETHNO_FIELDNOTES_MAX: 50000,
  ETHNO_ANALYSIS_MAX: 20000,
  ETHNO_THEMES_MAX: 8,
  ETHNO_THEME_LEN_MAX: 40,
} as const;
