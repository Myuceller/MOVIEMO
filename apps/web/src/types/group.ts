import type { ArchiveMovie } from "@/lib/archive-movies";
import type { GroupMovieCategory } from "@/types/group-movie";

export type GroupAction =
  | { action: "create"; name: string; invitees: string[]; photoBase64?: string }
  | { action: "setPersonalPhoto"; groupId: string; photoBase64: string | null }
  | { action: "invite"; groupId: string; invitees: string[] }
  | { action: "accept" | "decline"; groupId: string }
  | {
      action: "movie";
      groupId: string;
      movie: ArchiveMovie;
      note: string;
      category: GroupMovieCategory;
    }
  | { action: "vote"; groupId: string; shareId: string | null }
  | { action: "setMovieCategory"; groupId: string; shareId: string; category: GroupMovieCategory }
  | { action: "list"; groupId: string; listId: string; note: string }
  | { action: "removeShare"; groupId: string; shareId: string };

export interface GroupShare {
  id: string;
  authorId: string;
  authorName: string;
  movie: ArchiveMovie | null;
  movieCategory: GroupMovieCategory | null;
  listId: string | null;
  listTitle: string | null;
  note: string;
  voteCount: number;
  myVote: boolean;
}

export interface GroupOverview {
  groups: { id: string; name: string; ownerId: string; memberCount: number; hasPhoto: boolean; hasPersonalPhoto: boolean }[];
  invitations: { id: string; name: string; inviterName: string }[];
}

export interface GroupDetail {
  group: { id: string; name: string; ownerId: string; hasPhoto: boolean; hasPersonalPhoto: boolean };
  members: { id: string; name: string }[];
  shares: GroupShare[];
}
