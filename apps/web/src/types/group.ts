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
      /** Only for watched films: who saw it. */
      watcherIds?: string[];
    }
  | { action: "list"; groupId: string; listId: string; note: string }
  | { action: "removeShare"; groupId: string; shareId: string }
  | {
      action: "setShareWatchers";
      groupId: string;
      shareId: string;
      /** 편집 중 다른 멤버가 명단에서 빠졌는지 대조할 최초 명단. */
      expectedWatcherIds: string[];
      watcherIds: string[];
    }
  | { action: "removeSelfFromWatchers"; groupId: string; shareId: string }
  /** The owner takes a member out, or cancels an invitation that has not been answered. */
  | { action: "removeMember"; groupId: string; memberId: string }
  | { action: "leaveGroup"; groupId: string }
  | {
      action: "createPoll";
      groupId: string;
      title: string;
      closesAt: string | null;
      allowsMultiple: boolean;
      isAnonymous?: boolean;
    }
  | { action: "addPollCandidate"; groupId: string; pollId: string; movie: ArchiveMovie }
  | { action: "removePollCandidate"; groupId: string; pollId: string; candidateId: string }
  | { action: "savePollVotes"; groupId: string; pollId: string; candidateIds: string[] }
  | { action: "closePoll" | "deletePoll"; groupId: string; pollId: string }
  | { action: "markPollWatched"; groupId: string; pollId: string; watcherIds?: string[] }
  /** A null candidate asks the server to draw one of the leading films at random. */
  | { action: "decidePoll"; groupId: string; pollId: string; candidateId: string | null };

export interface GroupShare {
  id: string;
  authorId: string;
  authorName: string;
  movie: ArchiveMovie | null;
  movieCategory: GroupMovieCategory | null;
  listId: string | null;
  listTitle: string | null;
  listItemCount: number | null;
  listPosters: string[];
  note: string;
  createdAt: string;
  /** Who watched a film recorded as watched together; empty for everything else. */
  watchers: GroupMember[];
}

export interface GroupPollCandidate {
  id: string;
  movie: ArchiveMovie;
  addedById: string | null;
  addedByName: string | null;
  isMyVote: boolean;
  /** 참여 전에는 마감할 때까지 후보별 득표수를 공개하지 않는다. */
  voteCount: number | null;
  /** 익명 투표는 마감 후에도 투표자 ID를 반환하지 않는다. */
  voterIds: string[] | null;
}

export interface GroupPoll {
  id: string;
  title: string;
  allowsMultiple: boolean;
  isAnonymous: boolean;
  closesAt: string | null;
  isClosed: boolean;
  watchedAt: string | null;
  /** The viewer may end, decide or delete this poll. */
  canManage: boolean;
  voterCount: number;
  decidedCandidateId: string | null;
  candidates: GroupPollCandidate[];
}

export interface GroupMember {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface GroupOverview {
  groups: { id: string; name: string; ownerId: string; memberCount: number; hasPhoto: boolean; hasPersonalPhoto: boolean }[];
  invitations: { id: string; name: string; inviterName: string }[];
}

export interface GroupDetail {
  group: { id: string; name: string; ownerId: string; hasPhoto: boolean; hasPersonalPhoto: boolean };
  members: GroupMember[];
  /** Invitations still waiting for an answer. Only the owner receives them. */
  pendingInvites: GroupMember[];
  shares: GroupShare[];
  polls: GroupPoll[];
}
