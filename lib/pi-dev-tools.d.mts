export const PI_OFFICIAL_DOCS: ReadonlyArray<{ id: string; label: string; url: string }>;

export function maskValidationKey(key: unknown): { preview: string; length: number } | null;
export function validationKeyFingerprint(
  key: unknown,
  subtle?: SubtleCrypto,
): Promise<string | null>;
export function isValidFeePreviewAmount(value: unknown): boolean;
