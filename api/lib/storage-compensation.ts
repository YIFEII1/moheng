export interface UploadCompensationOptions<T> {
  fileKey: string;
  persist: () => Promise<T>;
  isReferenced: () => Promise<boolean>;
  deleteFile: (fileKey: string) => Promise<unknown>;
  onCleanupError: (error: unknown) => void;
}

/**
 * Persist metadata for an already-uploaded object.
 *
 * A failed transaction can have an ambiguous commit outcome (for example, the
 * connection may drop while COMMIT is acknowledged). Verify the reference
 * before deleting the object so a committed row is never left pointing at a
 * deleted file.
 */
export async function persistWithUploadCompensation<T>(
  options: UploadCompensationOptions<T>,
): Promise<T> {
  try {
    return await options.persist();
  } catch (persistError) {
    try {
      const referenced = await options.isReferenced();
      if (!referenced) {
        await options.deleteFile(options.fileKey);
      }
    } catch (cleanupError) {
      options.onCleanupError(cleanupError);
    }
    throw persistError;
  }
}

export interface ReplacedObjectCleanupOptions {
  fileKey: string;
  isReferenced: () => Promise<boolean>;
  deleteFile: (fileKey: string) => Promise<unknown>;
  deleteMetadata: (fileKey: string) => Promise<unknown>;
  onCleanupError: (error: unknown) => void;
}

/**
 * Remove a superseded object only after confirming no asset still references it.
 * Keep metadata when the object deletion fails so the inconsistency remains
 * discoverable and can be retried by a later cleanup process.
 */
export async function cleanupUnreferencedReplacedObject(
  options: ReplacedObjectCleanupOptions,
): Promise<void> {
  try {
    if (await options.isReferenced()) return;
    await options.deleteFile(options.fileKey);
    await options.deleteMetadata(options.fileKey);
  } catch (cleanupError) {
    options.onCleanupError(cleanupError);
  }
}
