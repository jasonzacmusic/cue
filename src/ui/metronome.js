// Follow a track in content time. The click is optional, and visual beats work without audio output.
const metronome = (() => {
  const play = document.querySelector('#metro-play');
  const field = document.querySelector('#metro-bpm');
  const tap = document.querySelector('#metro-tap');
  const sync = document.querySelector('#metro-follow');
  const dots = [...document.querySelectorAll('#metro-beats i')];
  const pending = new Set(), voices = new Set();
  const nowMs = () => performance.timeOrigin + performance.now();
  let audio = null, bus = null, timer = null, next = 0, beat = 0, taps = [], silent = false;
  let wanted = localStorage.getItem('cue-track-sync') !== 'off', eligible = false, following = false;
  let grid = null, candidate = null, track = null, lastPlayed = null, scheduled = null;
  let evidence = null, candidateSince = 0;
  let settingGeneration = 0, reportedStatus = '';

  function cancelScheduled(clearPlayed = false) {
    for (const voice of voices) { try { voice.stop(); } catch {} }
    voices.clear();
    for (const timeout of pending) clearTimeout(timeout);
    pending.clear();
    dots.forEach(dot => dot.classList.remove('current'));
    scheduled = null;
    if (clearPlayed) lastPlayed = null;
  }

  function refreshSyncLabel() {
    sync.setAttribute('aria-pressed', String(wanted));
    sync.textContent = !wanted ? 'Sync off'
      : !following ? 'Sync on'
        : track?.state === 'unavailable' ? 'Sync unavailable'
          : track?.state === 'paused' ? 'Sync · paused'
            : track?.state !== 'playing' ? 'Sync on'
              : grid ? '● In sync' : 'Finding beat…';
    const status = !following ? '' : track?.state === 'playing' ? (grid ? 'locked' : 'finding') : track?.state === 'paused' && grid ? 'paused' : '';
    if (status !== reportedStatus) {
      reportedStatus = status;
      window.cue.send('track-sync-state', { state: status });
    }
    sync.title = track?.state === 'unavailable'
      ? 'The player does not expose audio for beat detection. Tap a tempo to use the metronome manually.'
      : 'Follow the beat of the current music track';
  }

  function runClock() {
    const needsClock = following ? grid && track?.state === 'playing' : audio?.state === 'running';
    if (needsClock && !timer) { schedule(); timer = setInterval(schedule, 35); }
    else if (!needsClock && timer) { clearInterval(timer); timer = null; }
  }

  function setTrack(canFollow) {
    eligible = canFollow;
    const on = wanted && eligible;
    if (on !== following) {
      following = on;
      track = grid = candidate = evidence = null;
      candidateSince = 0;
      cancelScheduled(true);
      if (!on) closeAudio();
      window.cue.send('follow-track', { on });
    }
    refreshSyncLabel();
    runClock();
  }

  function updateTrack(data) {
    if (!following) return;
    if (!track || track.session !== data.session) {
      grid = candidate = evidence = null;
      candidateSince = 0;
      cancelScheduled(true);
    } else {
      const jump = Math.abs(data.position - track.position - (data.at - track.at) * track.rate / 1000) > .22;
      if (jump || track.state !== data.state || track.rate !== data.rate || track.delay !== data.delay) cancelScheduled(jump);
    }
    track = data;
    if (data.state === 'playing') {
      const latest = data.attacks.at(-1)?.t;
      if (latest != null && latest !== evidence) {
        evidence = latest;
        const fit = fitBeatGrid(data.attacks, grid || candidate);
        const span = latest - data.attacks[0].t;
        if (!fit || !candidate || Math.abs(fit.period - candidate.period) > .009) candidateSince = latest;
        const steady = fit && latest - candidateSince > (grid ? 1.5 : .8);
        const clearPulse = fit && (fit.score > 1.04 ? span > 1.9 : span > 4.5);
        if (steady && clearPulse && (!grid || Math.abs(fit.period - grid.period) < .018 || span > 7.5)) grid = fit;
        candidate = fit;
      }
      if (grid) field.value = Math.round(60 * data.rate / grid.period);
    }
    refreshSyncLabel();
    runClock();
  }

  function setMode(live, muted) {
    silent = live || muted;
    if (bus) bus.gain.value = silent ? 0 : 1;
    const mode = document.querySelector('#metro-mode');
    mode.hidden = !silent;
    mode.textContent = live ? 'Visual only · Live' : muted ? 'Cue muted' : '';
  }

  const bpm = () => Math.max(30, Math.min(300, Math.round(Number(field.value) || 100)));
  const stored = Number(localStorage.getItem('cue-metronome-bpm'));
  if (stored >= 30 && stored <= 300) field.value = stored;
  function setWanted(value) {
    wanted = value;
    localStorage.setItem('cue-track-sync', wanted ? 'on' : 'off');
    setTrack(eligible);
  }
  field.onchange = () => {
    if (following) {
      const wasAudible = !!audio;
      setWanted(false);
      if (wasAudible) void startAudio();
    }
    field.value = bpm();
    localStorage.setItem('cue-metronome-bpm', field.value);
  };

  function cueBeat(target, index, time, clock) {
    const latency = Math.max(0, target - clock);
    const indicator = setTimeout(() => {
      pending.delete(indicator);
      dots.forEach((dot, i) => dot.classList.toggle('current', i === index));
      if (time !== null) { lastPlayed = time; scheduled = null; }
    }, latency * 1000);
    pending.add(indicator);
    if (!audio || audio.state !== 'running' || !bus) return;
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.frequency.value = !following && beat % 4 === 0 ? 1350 : 900;
    voices.add(osc);
    osc.onended = () => { voices.delete(osc); osc.disconnect(); gain.disconnect(); };
    gain.gain.setValueAtTime(.16, target);
    gain.gain.exponentialRampToValueAtTime(.001, target + .04);
    osc.connect(gain); gain.connect(bus);
    osc.start(target); osc.stop(target + .045);
  }
  const dotIndex = (n) => ((n % dots.length) + dots.length) % dots.length;

  function schedule() {
    const ctx = audio?.state === 'running' ? audio : null;
    const clock = ctx ? ctx.currentTime : performance.now() / 1000;
    if (following) {
      if (!grid || track?.state !== 'playing' || nowMs() - track.at > 1200 || scheduled !== null) return;
      const elapsed = (nowMs() - track.at) / 1000;
      const result = ctx?.getOutputTimestamp();
      const latency = result?.performanceTime > 0 ? Math.max(0, Math.min(.15,
        clock - result.contextTime - (performance.now() - result.performanceTime) / 1000)) : 0;
      const pos = track.position + (elapsed + latency - (track.delay || 0)) * track.rate;
      const index = Math.ceil((pos - grid.anchor) / grid.period);
      const time = grid.anchor + index * grid.period;
      if (lastPlayed !== null && Math.abs(time - lastPlayed) < grid.period * .55) return;
      const when = clock + (time - pos) / track.rate;
      if (when >= clock + .10) return;
      scheduled = time;
      cueBeat(when, dotIndex(index), time, clock);
      return;
    }
    if (!ctx) return;
    if (next < clock) next = clock + .01;
    while (next < clock + .10) {
      cueBeat(next, dotIndex(beat), null, clock);
      next += 60 / bpm();
      beat++;
    }
  }

  function closeAudio() {
    settingGeneration++;
    if (audio) audio.close().catch(() => {});
    audio = bus = null;
    play.setAttribute('aria-pressed', 'false');
    play.textContent = 'Click off';
  }
  function stop() {
    setTrack(false);
    closeAudio();
    cancelScheduled(true);
    runClock();
  }
  async function startAudio() {
    const generation = ++settingGeneration;
    const ctx = audio = new AudioContext();
    try { await ctx.resume(); } catch { if (audio === ctx) closeAudio(); return; }
    if (generation !== settingGeneration) return;
    bus = ctx.createGain();
    bus.gain.value = silent ? 0 : 1;
    bus.connect(ctx.destination);
    next = ctx.currentTime + .02;
    beat = 0;
    cancelScheduled();
    play.setAttribute('aria-pressed', 'true');
    play.textContent = 'Click on';
    runClock();
  }
  play.onclick = () => {
    if (audio) { closeAudio(); cancelScheduled(); runClock(); }
    else void startAudio();
  };
  sync.onclick = () => setWanted(!wanted);
  tap.onclick = () => {
    const wasAudible = !!audio;
    if (following) setWanted(false);
    if (wasAudible && !audio) void startAudio();
    const now = performance.now();
    if (!taps.length || now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now); taps = taps.slice(-6);
    if (taps.length > 1) { field.value = Math.round(60000 * (taps.length - 1) / (now - taps[0])); field.onchange(); }
  };
  return { stop, setMode, setTrack, updateTrack };
})();
