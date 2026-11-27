// All stems and stereo channels use the same overlap positions so that their
// timing stays linked. The input is never resampled, preserving pitch.
export async function stretchTracks(context, tracks, rate, signal) {
  if (rate === 1) return tracks.map(track => track.buffer);
  signal.throwIfAborted();
  const sampleRate = tracks[0].buffer.sampleRate;
  const step = Math.max(1, Math.round(sampleRate / 11025));
  const overlap = Math.round(sampleRate * .018 / step);
  const search = Math.round(sampleRate * .009 / step);
  const hop = overlap * step;
  const longest = Math.max(...tracks.map(track => track.buffer.length));
  const sources = tracks.map(({ buffer }) => {
    const result = context.createBuffer(buffer.numberOfChannels, Math.ceil(buffer.length / rate), sampleRate);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => ({
      input: buffer.getChannelData(index), output: result.getChannelData(index)
    }));
    return { result, channels };
  });
  const channels = sources.flatMap(source => source.channels);
  const frames = Math.ceil(longest / step);
  const reference = new Float32Array(frames + overlap + search);
  let deadline = performance.now() + 13;
  for (const track of tracks) {
    const input = track.buffer.getChannelData(0);
    for (let i = 0, j = 0; i < input.length; i += step, j++) {
      reference[j] += input[i];
      if ((j & 65535) === 0 && performance.now() >= deadline) {
        await new Promise(resolve => setTimeout(resolve, 0));
        signal.throwIfAborted();
        deadline = performance.now() + 13;
      }
    }
  }

  function align(expectedSample, previousSample) {
    const expected = Math.round(expectedSample / step);
    const previous = Math.round(previousSample / step);
    if (expected >= frames || previous >= frames) return expectedSample;
    const lower = Math.max(0, expected - search);
    const upper = Math.min(expected + search, frames - 1);
    let energy = 0;
    for (let i = 0; i < overlap; i++) energy += reference[previous + i] ** 2;
    if (energy < .00001) return expectedSample;
    let best = expected;
    let bestScore = -Infinity;

    function compare(candidate) {
      let dot = 0;
      let power = 0;
      for (let i = 0; i < overlap; i++) {
        const sample = reference[candidate + i];
        dot += reference[previous + i] * sample;
        power += sample * sample;
      }
      const score = dot / Math.sqrt(energy * Math.max(power, 1e-10)) -
        .15 * Math.abs(candidate - expected) / search;
      if (score > bestScore) {
        best = candidate;
        bestScore = score;
      }
    }

    compare(expected);
    for (let candidate = lower; candidate <= upper; candidate += 3) compare(candidate);
    const closest = best;
    for (let candidate = Math.max(lower, closest - 2); candidate <= Math.min(upper, closest + 2); candidate++) {
      compare(candidate);
    }
    return bestScore > .1 ? best * step : expectedSample;
  }

  let previous = 0;
  for (let outputStart = 0; outputStart < longest / rate; outputStart += hop) {
    const predicted = Math.round(outputStart * rate);
    const from = outputStart ? align(predicted, previous + hop) : 0;
    for (const { input, output } of channels) {
      const count = Math.min(2 * hop, output.length - outputStart);
      for (let i = 0; i < count; i++) {
        const index = outputStart + i;
        const sample = input[from + i] ?? 0;
        if (outputStart && i < hop) {
          const weight = i / hop;
          output[index] = output[index] * (1 - weight) + sample * weight;
        } else {
          output[index] = sample;
        }
      }
    }
    previous = from;
    if (performance.now() >= deadline) {
      await new Promise(resolve => setTimeout(resolve, 0));
      signal.throwIfAborted();
      deadline = performance.now() + 13;
    }
  }
  return sources.map(source => source.result);
}
