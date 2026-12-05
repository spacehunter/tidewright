// Keeps a test page silent at the speaker.
// Chrome takes --mute-audio; Playwright's WebKit has no such switch and plays through the
// machine's speakers even when headless. This script, added to a page before the game's own,
// puts a closed tap in front of every sound engine's output: everything the game makes still
// runs and can still be measured inside the page, and nothing reaches the speaker.
export const QUIET = `(() => {
  if (!window.AudioNode || !window.AudioDestinationNode) return;
  const connect = AudioNode.prototype.connect;
  const taps = new WeakMap();
  AudioNode.prototype.connect = function (to, ...rest) {
    if (!(to instanceof AudioDestinationNode)) return connect.call(this, to, ...rest);
    let tap = taps.get(to);
    if (!tap) { tap = to.context.createGain(); tap.gain.value = 0; connect.call(tap, to); taps.set(to, tap); }
    connect.call(this, tap, ...rest);
    return to;
  };
})();`;
