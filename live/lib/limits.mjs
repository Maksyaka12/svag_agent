// o1's x-ratelimit-* headers describe the limit that is closest to running out: after a burst that is the MINUTE one
// ("254 of 300 left"). Read as the day's rest it stopped every routine refresh until midnight (found 23.12: paired stock
// prices stood still all day). So only a day-sized limit counts; anything smaller → null = nothing learned.
export function dayLeft(h) {
  const limit = Number(h.get('x-ratelimit-limit')), left = h.get('x-ratelimit-remaining');
  return limit >= 10_000 && left != null && left !== '' && Number.isFinite(+left) ? +left : null;
}
