export type GovernanceVoteStatusInput = {
  votesFor: number;
  votesAgainst: number;
  quorumRequired?: number | null;
  votingClosed?: boolean;
};
export type GovernanceVoteStatus = {
  status: 'unavailable' | 'invalid_quorum_policy' | 'quorum_policy_missing' | 'quorum_not_met' | 'voting_open' | 'approved_for_owner_review' | 'rejected_or_reproposal_needed';
  totalVotes: number;
  trend?: 'no_votes' | 'for_leading' | 'against_leading' | 'tie';
  executionAllowed: false;
};
export function getGovernanceVoteStatus(input: GovernanceVoteStatusInput): GovernanceVoteStatus;
