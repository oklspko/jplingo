// 测试用 mock：@capawesome/capacitor-live-update（经 esbuild --alias 替换）。
// 只模拟热更新 composable 用到的接口，行为尽量贴近原生插件：
// downloadBundle 成功即记录；同 id 已存在抛 BUNDLE_ALREADY_EXISTS；失败可注入错误码。
export const liveUpdateState = {
  currentBundleId: null as string | null,
  nextBundleId: null as string | null,
  downloads: [] as Array<{ url: string; bundleId: string; checksum?: string }>,
  downloadError: null as null | { code?: string; message?: string },
  setNextCalls: [] as string[],
  reloads: 0,
  listeners: [] as Array<(ev: { bundleId: string; downloadedBytes: number; percent: number }) => void>,
};

function reset() {
  liveUpdateState.currentBundleId = null;
  liveUpdateState.nextBundleId = null;
  liveUpdateState.downloads.length = 0;
  liveUpdateState.downloadError = null;
  liveUpdateState.setNextCalls.length = 0;
  liveUpdateState.reloads = 0;
  liveUpdateState.listeners.length = 0;
}

export const LiveUpdate = {
  __mock: true,
  async ready() {
    return {
      currentBundleId: liveUpdateState.currentBundleId,
      previousBundleId: null,
      rollback: false,
    };
  },
  async getCurrentBundle() {
    return { bundleId: liveUpdateState.currentBundleId };
  },
  async getNextBundle() {
    return { bundleId: liveUpdateState.nextBundleId };
  },
  async downloadBundle(o: { url: string; bundleId: string; checksum?: string }) {
    if (liveUpdateState.downloadError) {
      const err = new Error(liveUpdateState.downloadError.message || "download failed");
      throw Object.assign(err, { code: liveUpdateState.downloadError.code });
    }
    if (liveUpdateState.downloads.some((d) => d.bundleId === o.bundleId)) {
      throw Object.assign(new Error("bundle already exists"), { code: "BUNDLE_ALREADY_EXISTS" });
    }
    liveUpdateState.downloads.push({ ...o });
    for (const l of liveUpdateState.listeners) {
      l({ bundleId: o.bundleId, downloadedBytes: 50, percent: 0.5 });
    }
  },
  async setNextBundle(o: { bundleId: string }) {
    liveUpdateState.setNextCalls.push(o.bundleId);
    liveUpdateState.nextBundleId = o.bundleId;
  },
  async reload() {
    liveUpdateState.reloads++;
    if (liveUpdateState.nextBundleId) {
      liveUpdateState.currentBundleId = liveUpdateState.nextBundleId;
      liveUpdateState.nextBundleId = null;
    }
  },
  async addListener(
    event: string,
    fn: (ev: { bundleId: string; downloadedBytes: number; percent: number }) => void,
  ) {
    if (event === "downloadBundleProgress") liveUpdateState.listeners.push(fn);
    return {
      remove: async () => {
        const i = liveUpdateState.listeners.indexOf(fn);
        if (i >= 0) liveUpdateState.listeners.splice(i, 1);
      },
    };
  },
};

export const ErrorCode = {
  BundleAlreadyExists: "BUNDLE_ALREADY_EXISTS",
  BundleNotFound: "BUNDLE_NOT_FOUND",
  RequestFailed: "REQUEST_FAILED",
  SyncInProgress: "SYNC_IN_PROGRESS",
};

export function resetLiveUpdateMock() {
  reset();
}
