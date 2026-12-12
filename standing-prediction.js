function estimateRankDelta(rank, participantCount) {
  if (
    !Number.isInteger(rank) ||
    !Number.isInteger(participantCount) ||
    participantCount < 1 ||
    rank < 1 ||
    rank > participantCount
  ) {
    return null;
  }
  if (participantCount === 1) return 0;

  const wins = participantCount - rank + 0.5;
  const losses = rank - 1 + 0.5;
  return Math.round(200 * Math.tanh(Math.log(wins / losses) / 2));
}

if (typeof module !== "undefined") {
  module.exports = { estimateRankDelta };
}
