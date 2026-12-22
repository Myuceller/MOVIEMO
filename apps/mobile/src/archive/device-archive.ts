import type { ArchiveResponse, PersonalArchive } from "@moviemo/types";
import { authFailure } from "../auth/config";
import { ApiError, requestJson } from "../native-api";
import { isSameLog } from "./model";

interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

interface DeviceSnapshot extends ArchiveResponse {
  backupTarget?: string;
}

interface Destination {
  project: string;
  userId: string;
  accessToken: string;
}

const archiveKey = "guest-records";

export function hasDeviceRecords({ archive }: ArchiveResponse) {
  return archive.logs.length > 0 || archive.watchlist.length > 0;
}

function requireValidArchive(snapshot: ArchiveResponse) {
  const archive = snapshot?.archive;
  if (!Number.isSafeInteger(snapshot?.revision) || snapshot.revision < 0 ||
      !Array.isArray(archive?.logs) || !Array.isArray(archive.catalog) || !Array.isArray(archive.watchlist)) {
    throw authFailure("invalid_archive");
  }
  const movieIds = new Set(archive.catalog.map(movie => movie.id));
  if (archive.catalog.some(movie => !movie.id || !movie.title || !Array.isArray(movie.genres)) ||
      movieIds.size !== archive.catalog.length ||
      new Set(archive.watchlist).size !== archive.watchlist.length ||
      new Set(archive.logs.map(log => log.id)).size !== archive.logs.length ||
      archive.logs.some(log => !log.id || !movieIds.has(log.movieId) ||
        typeof log.review !== "string" || typeof log.watchedOn !== "string" || !log.themes ||
        typeof log.createdAt !== "string" || (log.rating !== null && !Number.isFinite(log.rating))) ||
      archive.watchlist.some(movieId => !movieIds.has(movieId))) {
    throw authFailure("invalid_archive");
  }
}

// 새 관람과 재관람은 각각 보존한다. 응답이 끊긴 뒤 다시 백업해도 같은 관람 ID는 한 번만 쓴다.
function combineArchives(remote: PersonalArchive, device: PersonalArchive): PersonalArchive {
  const remoteMovies = new Set(remote.catalog.map(movie => movie.id));
  const remoteLogs = new Map(remote.logs.map(log => [log.id, log]));
  const additions = device.logs.filter(log => {
    const stored = remoteLogs.get(log.id);
    if (!stored) return true;
    if (!isSameLog(stored, log)) throw authFailure("backup_log_conflict");
    return false;
  });
  return {
    catalog: [...remote.catalog, ...device.catalog.filter(movie => !remoteMovies.has(movie.id))],
    logs: [...remote.logs, ...additions],
    watchlist: Array.from(new Set([...remote.watchlist, ...device.watchlist])),
  };
}

function includesRecords(archive: PersonalArchive, expected: PersonalArchive) {
  const logs = new Map(archive.logs.map(log => [log.id, log]));
  const watchlist = new Set(archive.watchlist);
  return expected.logs.every(log => isSameLog(logs.get(log.id), log))
    && expected.watchlist.every(movieId => watchlist.has(movieId));
}

export function createDeviceArchive(origin: string, openStorage: () => Promise<Storage>) {
  let storage: Storage | undefined;
  let queue = Promise.resolve();

  // 백업 도중 다른 화면의 저장이 먼저 끝나거나, 새로 저장한 기록이 뒤늦게 지워지지 않게 한다.
  function serialize<T>(operation: (files: Storage) => Promise<T>) {
    const result = queue.then(async () => {
      storage ??= await openStorage();
      return operation(storage);
    });
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  async function read(files: Storage): Promise<DeviceSnapshot> {
    const encoded = await files.getItem(archiveKey);
    if (encoded === null) {
      return { archive: { logs: [], catalog: [], watchlist: [] }, revision: 0 };
    }
    const snapshot: DeviceSnapshot = JSON.parse(encoded);
    requireValidArchive(snapshot);
    if (snapshot.backupTarget !== undefined) {
      const destination = JSON.parse(snapshot.backupTarget);
      if (!Array.isArray(destination) || destination.length !== 2 ||
          destination.some(value => typeof value !== "string" || !value)) {
        throw authFailure("invalid_archive");
      }
    }
    return snapshot;
  }

  async function write(next: ArchiveResponse) {
    return serialize(async files => {
      const current = await read(files);
      if (current.backupTarget) throw authFailure("device_backup_pending");
      if (next.revision !== current.revision + 1) throw authFailure("device_archive_conflict");
      requireValidArchive(next);
      await files.setItem(archiveKey, JSON.stringify(next));
    });
  }

  async function upload(files: Storage, device: DeviceSnapshot, target: Destination) {
    const destination = JSON.stringify([target.project, target.userId]);
    if (device.backupTarget && device.backupTarget !== destination) throw authFailure("backup_target_changed");
    const endpoint = "/api/archive";
    const remote = await requestJson<ArchiveResponse>(origin, endpoint, target.accessToken);
    requireValidArchive(remote);
    if (includesRecords(remote.archive, device.archive)) return;
    const archive = combineArchives(remote.archive, device.archive);
    // 응답이 사라져도 승인한 계정으로만 재시도한다. 토큰은 기록 파일에 넣지 않는다.
    if (!device.backupTarget) {
      await files.setItem(archiveKey, JSON.stringify({ ...device, backupTarget: destination }));
    }
    let saved: ArchiveResponse;
    try {
      saved = await requestJson<ArchiveResponse>(origin, endpoint, target.accessToken, {
        method: "PUT", body: { archive, revision: remote.revision },
      });
    } catch (error) {
      if (!device.backupTarget && error instanceof ApiError && error.status >= 400 && error.status < 500) {
        await files.setItem(archiveKey, JSON.stringify(device));
        throw error;
      }
      throw authFailure("backup_unconfirmed");
    }
    requireValidArchive(saved);
    if (saved.revision !== remote.revision + 1 || !includesRecords(saved.archive, archive)) {
      throw authFailure("backup_unconfirmed");
    }
  }

  function connect(target: Destination, approvedRevision: number, activate?: () => Promise<void>) {
    return serialize(async files => {
      const device = await read(files);
      if (device.revision !== approvedRevision) throw authFailure("device_archive_conflict");
      const hasRecords = hasDeviceRecords(device);
      if (hasRecords) await upload(files, device, target);
      // 서버가 저장을 확인하고 새 세션도 기기에 설치된 뒤에만 기기 원본을 정리한다.
      await activate?.();
      await files.removeItem(archiveKey);
    });
  }

  return { read: () => serialize(read), write, connect };
}

export type LocalArchive = ReturnType<typeof createDeviceArchive>;
