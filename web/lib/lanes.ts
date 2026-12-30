// Side-by-side lanes for overlapping events in the week grid. Pure, so it is unit tested without a
// browser.

/** Greedy lanes per cluster of overlapping spans (spans sorted by start). */
export function assignLanes(
  spans: { start: number; end: number }[],
): { lane: number; lanes: number }[] {
  const result: { lane: number; lanes: number }[] = [];
  let cluster: number[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const closeCluster = () => {
    for (const index of cluster) {
      const entry = result[index];
      if (entry) {
        entry.lanes = laneEnds.length;
      }
    }
    cluster = [];
    laneEnds = [];
  };
  spans.forEach((s, index) => {
    if (s.start >= clusterEnd) {
      closeCluster();
    }
    const free = laneEnds.findIndex((end) => end <= s.start);
    const lane = free === -1 ? laneEnds.length : free;
    laneEnds[lane] = s.end;
    clusterEnd = Math.max(clusterEnd, s.end);
    cluster.push(index);
    result.push({ lane, lanes: 1 });
  });
  closeCluster();
  return result;
}
