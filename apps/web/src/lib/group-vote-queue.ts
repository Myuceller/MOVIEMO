type VoteQueue = {
  lastRequest: Promise<void>;
  latestVersion: number;
  confirmedShareId: string | null;
};

export class GroupVoteQueue {
  private readonly groups = new Map<string, VoteQueue>();

  hasPendingVote(groupId: string) {
    return this.groups.has(groupId);
  }

  enqueue({ groupId, shareId, initialShareId, saveVote, onFailure, onSettled }: {
    groupId: string;
    shareId: string | null;
    initialShareId: string | null;
    saveVote: (shareId: string | null) => Promise<unknown>;
    onFailure: (confirmedShareId: string | null, error: unknown) => void;
    onSettled: () => void;
  }) {
    let queue = this.groups.get(groupId);
    if (!queue) {
      queue = { lastRequest: Promise.resolve(), latestVersion: 0, confirmedShareId: initialShareId };
      this.groups.set(groupId, queue);
    }
    const activeQueue = queue;
    const requestVersion = ++activeQueue.latestVersion;
    activeQueue.lastRequest = activeQueue.lastRequest.then(async () => {
      try {
        await saveVote(shareId);
        activeQueue.confirmedShareId = shareId;
      } catch (error) {
        if (requestVersion === activeQueue.latestVersion) {
          onFailure(activeQueue.confirmedShareId, error);
        }
      } finally {
        if (requestVersion === activeQueue.latestVersion) {
          this.groups.delete(groupId);
          onSettled();
        }
      }
    });
    return activeQueue.lastRequest;
  }
}
