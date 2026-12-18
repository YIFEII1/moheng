import { describe, expect, it, vi } from "vitest";
import { cleanupUnreferencedReplacedObject, persistWithUploadCompensation } from "./storage-compensation";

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


describe("cleanupUnreferencedReplacedObject", () => {
  it("keeps a replaced object and metadata while any asset still references its key", async () => {
    const deleteFile = vi.fn();
    const deleteMetadata = vi.fn();
    const onCleanupError = vi.fn();

    await cleanupUnreferencedReplacedObject({
      fileKey: "visual/shared.png",
      isReferenced: async () => true,
      deleteFile,
      deleteMetadata,
      onCleanupError,
    });

    expect(deleteFile).not.toHaveBeenCalled();
    expect(deleteMetadata).not.toHaveBeenCalled();
    expect(onCleanupError).not.toHaveBeenCalled();
  });

  it("deletes the object before deleting its metadata when no asset references it", async () => {
    const calls: string[] = [];
    await cleanupUnreferencedReplacedObject({
      fileKey: "visual/replaced.png",
      isReferenced: async () => false,
      deleteFile: async key => { calls.push(`object:${key}`); },
      deleteMetadata: async key => { calls.push(`metadata:${key}`); },
      onCleanupError: vi.fn(),
    });

    expect(calls).toEqual([
      "object:visual/replaced.png",
      "metadata:visual/replaced.png",
    ]);
  });

  it("keeps metadata and reports the error when object deletion fails", async () => {
    const cleanupError = new Error("storage unavailable");
    const deleteMetadata = vi.fn();
    const onCleanupError = vi.fn();

    await cleanupUnreferencedReplacedObject({
      fileKey: "visual/replaced.png",
      isReferenced: async () => false,
      deleteFile: async () => { throw cleanupError; },
      deleteMetadata,
      onCleanupError,
    });

    expect(deleteMetadata).not.toHaveBeenCalled();
    expect(onCleanupError).toHaveBeenCalledWith(cleanupError);
  });

  it("fails closed when reference verification fails", async () => {
    const verificationError = new Error("database read failed");
    const deleteFile = vi.fn();
    const deleteMetadata = vi.fn();
    const onCleanupError = vi.fn();

    await cleanupUnreferencedReplacedObject({
      fileKey: "visual/uncertain.png",
      isReferenced: async () => { throw verificationError; },
      deleteFile,
      deleteMetadata,
      onCleanupError,
    });

    expect(deleteFile).not.toHaveBeenCalled();
    expect(deleteMetadata).not.toHaveBeenCalled();
    expect(onCleanupError).toHaveBeenCalledWith(verificationError);
  });
});
