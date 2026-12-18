import { describe, expect, it, vi } from "vitest";
import { persistWithUploadCompensation } from "./storage-compensation";

describe("persistWithUploadCompensation", () => {
  it("returns the persisted result without deleting the uploaded object", async () => {
    const deleteFile = vi.fn();
    const result = await persistWithUploadCompensation({
      fileKey: "visual/new.png",
      persist: async () => ({ id: 7 }),
      isReferenced: async () => false,
      deleteFile,
      onCleanupError: vi.fn(),
    });

    expect(result).toEqual({ id: 7 });
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it("deletes an uploaded object when persistence failed and no row references it", async () => {
    const persistError = new Error("database transaction rolled back");
    const deleteFile = vi.fn().mockResolvedValue(true);
    const resultError = await persistWithUploadCompensation({
      fileKey: "visual/orphan.png",
      persist: async () => { throw persistError; },
      isReferenced: async () => false,
      deleteFile,
      onCleanupError: vi.fn(),
    }).catch(error => error);

    expect(resultError).toBe(persistError);
    expect(deleteFile).toHaveBeenCalledOnce();
    expect(deleteFile).toHaveBeenCalledWith("visual/orphan.png");
  });

  it("preserves the object when a failed commit acknowledgement left a committed reference", async () => {
    const deleteFile = vi.fn();
    const persistError = new Error("commit acknowledgement lost");
    const resultError = await persistWithUploadCompensation({
      fileKey: "visual/committed.png",
      persist: async () => { throw persistError; },
      isReferenced: async () => true,
      deleteFile,
      onCleanupError: vi.fn(),
    }).catch(error => error);

    expect(resultError).toBe(persistError);
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it("preserves the original persistence error and reports cleanup failures", async () => {
    const persistError = new Error("database unavailable");
    const cleanupError = new Error("storage unavailable");
    const onCleanupError = vi.fn();
    const resultError = await persistWithUploadCompensation({
      fileKey: "visual/orphan.png",
      persist: async () => { throw persistError; },
      isReferenced: async () => false,
      deleteFile: async () => { throw cleanupError; },
      onCleanupError,
    }).catch(error => error);

    expect(resultError).toBe(persistError);
    expect(onCleanupError).toHaveBeenCalledWith(cleanupError);
  });

  it("does not delete when reference verification fails", async () => {
    const deleteFile = vi.fn();
    const verificationError = new Error("database read failed");
    const onCleanupError = vi.fn();
    const persistError = new Error("commit outcome unknown");
    const resultError = await persistWithUploadCompensation({
      fileKey: "visual/maybe-committed.png",
      persist: async () => { throw persistError; },
      isReferenced: async () => { throw verificationError; },
      deleteFile,
      onCleanupError,
    }).catch(error => error);

    expect(resultError).toBe(persistError);
    expect(deleteFile).not.toHaveBeenCalled();
    expect(onCleanupError).toHaveBeenCalledWith(verificationError);
  });
});
