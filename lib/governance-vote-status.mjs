/**
 * Reports the current direction of a proposal ballot without inventing a
 * quorum policy or treating a live tally as permission to execute.
 */
export function getGovernanceVoteStatus({ votesFor, votesAgainst, quorumRequired = null, votingClosed = false } = {}) {
  const validCount = (value) => Number.isSafeInteger(value) && value >= 0;
  if (!validCount(votesFor) || !validCount(votesAgainst)) return { status: 'unavailable', totalVotes: 0, executionAllowed: false };
  const totalVotes = votesFor + votesAgainst;
  const trend = totalVotes === 0 ? 'no_votes' : votesFor > votesAgainst ? 'for_leading' : votesAgainst > votesFor ? 'against_leading' : 'tie';
  if (quorumRequired !== null && (!Number.isSafeInteger(quorumRequired) || quorumRequired < 1)) {
    return { status: 'invalid_quorum_policy', totalVotes, trend, executionAllowed: false };
  }
  if (quorumRequired === null) {
    return { status: 'quorum_policy_missing', totalVotes, trend, executionAllowed: false };
  }
  if (totalVotes < quorumRequired) {
    return { status: 'quorum_not_met', totalVotes, trend, executionAllowed: false };
  }
  if (!votingClosed) {
    return { status: 'voting_open', totalVotes, trend, executionAllowed: false };
  }
  if (votesFor > votesAgainst) return { status: 'approved_for_owner_review', totalVotes, trend, executionAllowed: false };
  return { status: 'rejected_or_reproposal_needed', totalVotes, trend, executionAllowed: false };
}
