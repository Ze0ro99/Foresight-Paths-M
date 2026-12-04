import type { AppLocale } from '@/lib/types';

export type CreatorAssetPermissionScope =
  | 'platform_improvement'
  | 'ai_training'
  | 'third_party_rental'
  | 'commercial_derivative';

export type CreatorPermission = {
  scope: CreatorAssetPermissionScope;
  status: 'granted' | 'revoked';
  consentVersion: number;
  grantedAt: string;
  revokedAt: string | null;
};

export type CreatorAsset = {
  id: string;
  agentId: string;
  agentName: string;
  templateKey: string;
  fingerprintSha256: string;
  attestationVersion: number;
  status: 'declared' | 'withdrawn' | 'disputed';
  attestedAt: string;
  permissions: CreatorPermission[];
};

export type OwnedAgent = {
  id: string;
  template_key: string;
  name: string;
  mission: string;
  status: string;
  created_at: string;
};
