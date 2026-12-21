// Phase 11 HD haptics feasibility probe (USB only). No app or renderer code.
//
// Run with plain Node so the native audio addon is built for the same runtime:
//   node scripts/hd-haptics-probe.cjs --list            (device listing only)
//   node scripts/hd-haptics-probe.cjs [--device <id>]   (full tone test)
//
// Finds the DualSense USB audio output, opens it as 4-channel / 48 kHz /
// 16-bit PCM, and plays short haptic cues on channels 3-4 (0-based 2-3).
// No fallback: if the native audio addon will not load or the matched endpoint
// will not open as 4ch, the probe stops and reports why. It never plays to the
// default device and never plays without an explicit user trigger.
//
// Stop uses the native addon's `quit('ABORT')` directly. The JS wrapper in
// naudiodon's index.js defines `ioStream.abort(cb)` as
// `audioIOAdon.quit('ABORT', cb)`, but the native method takes exactly one
// argument and returns a Promise, so the wrapper's abort always throws
// "AudioIO Quit expects 1 argument". `quit('ABORT')` runs:
//   PaContext::quit()  -> deactivate the output queue, wait for the current
//                         chunk, sleep 20 ms (one callback)
//   PaContext::stop()  -> Pa_AbortStream (discards PortAudio's buffered
//                         audio), Pa_CloseStream, Pa_Terminate
// `quit('WAIT')` would use Pa_StopStream and drain instead, so it is never used.
//
// Physical disconnect: WDM-KS's processing thread exits on its render timeout
// after the pin stops signalling, so naudiodon's output queue is never drained
// again and waitDone() blocks forever. quit('ABORT') then never resolves and
// its libuv worker can never be joined, so a normal process.exit() would hang.
// On any abort timeout the probe checks whether the endpoint/HID is gone:
//   - gone: "device removed, abort unconfirmed" (FAIL; forced exit, no hang)
//   - still present: "abort failed" (FAIL, unchanged; forced exit)
// The forced exit flushes stdout/stderr and terminates via SIGKILL, because
// normal exit paths wait for that threadpool worker.

const path = require('node:path');
const readline = require('node:readline');

const SAMPLE_RATE = 48000;
const CHANNELS = 4;
const HAPTIC_LEFT_CH = 2; // channel 3 (1-based)
const HAPTIC_RIGHT_CH = 3; // channel 4 (1-based)
const FULL_SCALE = 32767;
const AMPLITUDE = Math.round(FULL_SCALE * 0.2); // 20% of full scale
const FADE_MS = 25;
const CHUNK_FRAMES = 480; // 10 ms at 48 kHz; keeps the addon queue tiny on abort
const MAX_QUEUE = 1;
const SAMPLE_FORMAT_16BIT = 16; // naudiodon SampleFormat16Bit
const MAX_MS = 5000;
const ABORT_TIMEOUT_MS = 1500;
const LABEL_PATTERNS = ['wireless controller', 'dualsense'];

const CUES = [
  { label: 'low 80 Hz, both actuators', freq: 80, left: true, right: true, ms: 900 },
  { label: 'silence', freq: 0, left: false, right: false, ms: 150 },
  { label: 'high 220 Hz, both actuators', freq: 220, left: true, right: true, ms: 900 },
  { label: 'silence', freq: 0, left: false, right: false, ms: 150 },
  { label: '120 Hz, LEFT actuator only', freq: 120, left: true, right: false, ms: 900 },
  { label: 'silence', freq: 0, left: false, right: false, ms: 150 },
  { label: '120 Hz, RIGHT actuator only', freq: 120, left: false, right: true, ms: 900 },
  { label: 'silence', freq: 0, left: false, right: false, ms: 100 }
];

function stamp() {
  return new Date().toISOString().slice(11, 19);
}

function log(message) {
  console.log(`[${stamp()}] ${message}`);
}

function errorText(error) {
  return error && error.message ? error.message : String(error);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function readArgs() {
  const argv = process.argv.slice(2);
  const out = { list: argv.includes('--list'), deviceId: null };
  const i = argv.indexOf('--device');
  if (i !== -1 && argv[i + 1] !== undefined) {
    const n = Number(argv[i + 1]);
    if (Number.isInteger(n) && n >= 0) out.deviceId = n;
  }
  return out;
}

function buildTrack() {
  const fadeFrames = Math.max(1, Math.round((FADE_MS / 1000) * SAMPLE_RATE));
  const totalFrames = CUES.reduce(
    (sum, cue) => sum + Math.round((cue.ms / 1000) * SAMPLE_RATE),
    0
  );
  const left = new Int16Array(totalFrames);
  const right = new Int16Array(totalFrames);
  let start = 0;
  for (const cue of CUES) {
    const frames = Math.round((cue.ms / 1000) * SAMPLE_RATE);
    if (cue.freq > 0 && (cue.left || cue.right)) {
      for (let i = 0; i < frames; i++) {
        const t = i / SAMPLE_RATE;
        const fade = Math.min(1, i / fadeFrames, (frames - 1 - i) / fadeFrames);
        const sample = Math.round(AMPLITUDE * fade * Math.sin(2 * Math.PI * cue.freq * t));
        if (cue.left) left[start + i] = sample;
        if (cue.right) right[start + i] = sample;
      }
    }
    start += frames;
  }
  return {
    left,
    right,
    totalFrames,
    totalMs: Math.round((totalFrames / SAMPLE_RATE) * 1000)
  };
}

/** 4-channel interleaved S16_LE; channels 0-1 stay silent (speaker/headphone). */
function renderChunk(track, offset, frames) {
  const buf = Buffer.alloc(frames * CHANNELS * 2);
  for (let i = 0; i < frames; i++) {
    const base = i * CHANNELS * 2;
    buf.writeInt16LE(track.left[offset + i], base + HAPTIC_LEFT_CH * 2);
    buf.writeInt16LE(track.right[offset + i], base + HAPTIC_RIGHT_CH * 2);
  }
  return buf;
}

function isMatch(device) {
  const lower = String(device.name || '').toLowerCase();
  return LABEL_PATTERNS.some((pattern) => lower.includes(pattern));
}

function describe(device) {
  return (
    `id=${device.id} host=${device.hostAPIName} out=${device.maxOutputChannels}ch ` +
    `rate=${Math.round(device.defaultSampleRate)}Hz name="${device.name}"`
  );
}

async function waitFor(condition, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return true;
    await delay(50);
  }
  return condition();
}

/** Physical controller presence via HID (VID 0x054C, PID 0x0CE6); no serial read. */
function isControllerPresent() {
  try {
    const HID = require('node-hid');
    const devices = HID.devices(0x054c, 0x0ce6);
    return Array.isArray(devices) && devices.length > 0;
  } catch {
    return true; // cannot tell: never claim removal without evidence
  }
}

/**
 * Loads naudiodon's native addon directly, skipping index.js. index.js only
 * wraps the addon in a Node stream (whose abort() is broken) and registers
 * segfault-handler; the native object exposes getDevices/getHostAPIs and
 * create(options) -> { start(), write(buffer), quit('WAIT' | 'ABORT') }.
 */
function loadNativeNaudiodon() {
  const moduleRoot = path.dirname(require.resolve('naudiodon/package.json'));
  const addonPath = path.join(moduleRoot, 'build', 'Release', 'naudiodon.node');
  const native = require(addonPath);
  if (!native || typeof native.getDevices !== 'function' || typeof native.create !== 'function') {
    throw new Error('naudiodon native addon is missing getDevices/create');
  }
  return native;
}

async function main() {
  const args = readArgs();
  console.log('=== SenseDeck Phase 11 HD haptics probe ===');

  let native;
  try {
    native = loadNativeNaudiodon();
  } catch (error) {
    console.error(`[${stamp()}] FAIL naudiodon native addon did not load: ${errorText(error)}`);
    console.error('PROBE_RESULT=FAIL reason=naudiodon-load-failed');
    process.exit(1);
  }
  log('naudiodon native addon loaded');

  let outputs;
  try {
    outputs = native.getDevices().filter((device) => device.maxOutputChannels > 0);
  } catch (error) {
    console.error(`[${stamp()}] FAIL device enumeration failed: ${errorText(error)}`);
    console.error('PROBE_RESULT=FAIL reason=enumeration-failed');
    process.exit(1);
  }

  const matches = outputs.filter(isMatch);
  log(`output endpoints: ${outputs.length}; DualSense label matches: ${matches.length}`);
  for (const device of outputs) {
    console.log(`  ${isMatch(device) ? '*' : ' '} ${describe(device)}`);
  }

  if (args.list) {
    log('--list only; no audio device opened and nothing played');
    process.exit(0);
  }

  let chosen = null;
  if (args.deviceId !== null) {
    chosen = matches.find((device) => device.id === args.deviceId) || null;
    if (!chosen) {
      console.error(`[${stamp()}] FAIL --device ${args.deviceId} is not a matched DualSense output endpoint`);
      process.exit(1);
    }
  } else if (matches.length === 1) {
    chosen = matches[0];
  } else if (matches.length > 1) {
    console.log('More than one endpoint matches. Pick one by number:');
    matches.forEach((device, index) => console.log(`  ${index + 1}) ${describe(device)}`));
    const answer = await ask('Device number: ');
    const index = Number(answer);
    if (!Number.isInteger(index) || index < 1 || index > matches.length) {
      console.error(`[${stamp()}] FAIL no valid device picked; the default device is never used`);
      process.exit(1);
    }
    chosen = matches[index - 1];
  } else {
    console.error(`[${stamp()}] FAIL no output endpoint matched DualSense labels; the default device is never used`);
    process.exit(1);
  }

  log(`selected ${describe(chosen)}`);
  if (chosen.maxOutputChannels < CHANNELS) {
    console.error(
      `[${stamp()}] FAIL matched endpoint reports ${chosen.maxOutputChannels} output channel(s); ` +
        `need ${CHANNELS} (speaker L/R + haptic L/R)`
    );
    console.error('PROBE_RESULT=FAIL reason=not-4-channel');
    process.exit(1);
  }

  let Dualsense;
  try {
    ({ Dualsense } = require('dualsense-ts'));
  } catch (error) {
    console.error(`[${stamp()}] FAIL dualsense-ts did not load: ${errorText(error)}`);
    process.exit(1);
  }

  let controller;
  try {
    controller = new Dualsense();
  } catch (error) {
    console.error(`[${stamp()}] FAIL Dualsense construction failed: ${errorText(error)}`);
    process.exit(1);
  }

  let lastReportAt = 0;
  controller.hid.register(() => {
    if (!controller.hid.provider.connected) return;
    lastReportAt = Date.now();
  });

  const live = await waitFor(() => lastReportAt > 0 && Date.now() - lastReportAt < 1000, 10000);
  if (!live) {
    console.error(`[${stamp()}] FAIL no live controller link`);
    console.error('PROBE_RESULT=FAIL reason=no-controller');
    try {
      controller.dispose();
    } catch {}
    process.exit(1);
  }
  if (controller.wireless !== false) {
    console.error(
      `[${stamp()}] FAIL transport is ${controller.wireless === true ? 'Bluetooth' : 'unknown'}; ` +
        'HD haptics audio is USB only'
    );
    console.error('PROBE_RESULT=FAIL reason=not-usb');
    try {
      controller.dispose();
    } catch {}
    process.exit(1);
  }
  log('controller link live over USB');

  let stopped = false;
  let active = null; // native stream while playing; null once stop()/exit takes it
  let stopPromise = null; // resolves { ok, detail? } once quit('ABORT') settles
  let capTimer = null;
  let linkTimer = null;
  let shuttingDown = false;
  let exited = false;

  /**
   * Last-resort exit when quit('ABORT') never confirmed: the hung addon
   * worker sits in libuv's threadpool, and process.exit()/reallyExit() wait
   * for it, so the process would hang. Flush stdout/stderr, then kill self.
   * (Windows reports the killed child as exit code 1.)
   */
  const flushAndForceExit = () => {
    let pending = 2;
    let killed = false;
    const kill = () => {
      if (killed) return;
      killed = true;
      try {
        process.kill(process.pid, 'SIGKILL');
      } catch {}
    };
    const fallback = setTimeout(kill, 1000);
    if (typeof fallback.unref === 'function') fallback.unref();
    const done = () => {
      pending -= 1;
      if (pending <= 0) {
        clearTimeout(fallback);
        kill();
      }
    };
    try {
      process.stdout.write('', done);
    } catch {
      done();
    }
    try {
      process.stderr.write('', done);
    } catch {
      done();
    }
  };

  const shutdown = (code, force = false) => {
    if (exited) return;
    exited = true;
    try {
      controller.dispose();
    } catch {}
    if (force) {
      flushAndForceExit();
      return;
    }
    process.exit(code);
  };

  /**
   * Stops the stream immediately and returns a
   * Promise<{ ok, timedOut?, detail? }>.
   * - Calls the native `quit('ABORT')`: deactivates the feed, then
   *   Pa_AbortStream discards PortAudio's buffered audio and Pa_CloseStream
   *   closes the device. Never calls quit('WAIT') or stream.end(), which would
   *   drain instead of dropping.
   * - Clears the duration cap and link watchdog. Idempotent: later callers get
   *   the same result promise; no audio is written after stopped is set.
   * - An abort that throws, rejects, or does not confirm within
   *   ABORT_TIMEOUT_MS resolves { ok: false }; timedOut is true only for the
   *   timeout case (callers force-exit then, since the addon worker is stuck).
   */
  const stop = (reason) => {
    if (stopPromise) return stopPromise;
    stopped = true;
    if (capTimer) {
      clearTimeout(capTimer);
      capTimer = null;
    }
    if (linkTimer) {
      clearInterval(linkTimer);
      linkTimer = null;
    }
    log(`STOP reason=${reason}`);
    const current = active;
    active = null;
    stopPromise = new Promise((resolve) => {
      if (!current) {
        resolve({ ok: true });
        return;
      }
      let settled = false;
      let timer = null;
      const finish = (ok, detail, timedOut) => {
        if (settled) return;
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        if (ok) {
          log('stream aborted and closed');
        } else if (timedOut) {
          console.error(`[${stamp()}] abort unconfirmed: ${detail}`);
        } else {
          console.error(`[${stamp()}] abort failed: ${detail}`);
        }
        resolve({ ok, detail, timedOut: timedOut === true });
      };

      let pending;
      try {
        pending = current.quit('ABORT');
      } catch (error) {
        finish(false, errorText(error), false);
        return;
      }
      if (!pending || typeof pending.then !== 'function') {
        finish(false, 'quit(ABORT) did not return a promise', false);
        return;
      }
      pending.then(
        () => finish(true),
        (error) => finish(false, errorText(error), false)
      );
      timer = setTimeout(
        () => finish(false, `no abort confirmation within ${ABORT_TIMEOUT_MS} ms`, true),
        ABORT_TIMEOUT_MS
      );
    });
    return stopPromise;
  };

  /**
   * Reports a failed stop. An abort timeout means the addon's worker thread is
   * stuck in `waitDone()` (see the header), so the process is force-exited
   * after flushing output. A timeout is classified by whether the controller
   * is still physically present: gone = "device removed, abort unconfirmed";
   * present = plain abort failure (still FAIL).
   */
  const reportStopFailure = (result, reason) => {
    if (result.timedOut) {
      const removed = !isControllerPresent();
      if (removed) {
        console.error(
          `[${stamp()}] device removed, abort unconfirmed ` +
            `(quit('ABORT') did not resolve within ${ABORT_TIMEOUT_MS} ms after stop reason=${reason})`
        );
        console.error(`PROBE_RESULT=FAIL reason=device-removed abort=unconfirmed stop=${reason}`);
      } else {
        console.error(
          `[${stamp()}] abort failed: ${result.detail}; device still present`
        );
        console.error(`PROBE_RESULT=FAIL reason=abort-failed stop=${reason}`);
      }
      shutdown(1, true);
      return;
    }
    console.error(`PROBE_RESULT=FAIL reason=abort-failed stop=${reason}`);
    shutdown(1);
  };

  const stopAndExit = async (reason, code) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const result = await stop(reason);
    if (result.ok) {
      console.error(`PROBE_RESULT=FAIL reason=${reason}`);
      shutdown(code);
      return;
    }
    reportStopFailure(result, reason);
  };

  const onSignal = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[${stamp()}] ${signal} received`);
    const result = await stop('signal');
    if (result.ok) {
      console.log(`PROBE_RESULT=ABORTED reason=${signal}`);
      shutdown(130);
      return;
    }
    reportStopFailure(result, signal);
  };
  process.on('SIGINT', () => void onSignal('SIGINT'));
  process.on('SIGTERM', () => void onSignal('SIGTERM'));
  process.on('uncaughtException', (error) => {
    console.error(`[${stamp()}] uncaught exception:`, error);
    void stopAndExit('uncaught-exception', 1);
  });
  process.on('unhandledRejection', (error) => {
    console.error(`[${stamp()}] unhandled rejection:`, error);
    void stopAndExit('unhandled-rejection', 1);
  });
  process.on('exit', () => {
    // Last-resort abort if the process is leaving without going through stop().
    const current = active;
    active = null;
    if (!current) return;
    try {
      const pending = current.quit('ABORT');
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch {}
  });

  controller.connection.on('change', ({ active: isActive }) => {
    if (!isActive && !stopped) void stopAndExit('controller-disconnected', 1);
  });

  const track = buildTrack();
  console.log('Cue schedule:');
  for (const cue of CUES) console.log(`  ${cue.ms} ms  ${cue.label}`);
  console.log(
    `Format: ${CHANNELS}ch ${SAMPLE_RATE}Hz S16_LE, amplitude ${AMPLITUDE}/${FULL_SCALE} (20% FS), ` +
      `${FADE_MS} ms fades, total ${track.totalMs} ms, hard cap ${MAX_MS} ms`
  );
  console.log(
    `Routing: channels 1-2 silent; haptic left = channel ${HAPTIC_LEFT_CH + 1}, ` +
      `haptic right = channel ${HAPTIC_RIGHT_CH + 1} (1-based)`
  );

  await ask('Press Enter to start the tone test (Ctrl+C cancels): ');

  // Leave rumble mode before opening audio: a rumble report mutes audio haptics.
  try {
    controller.hid.releaseRumble();
    log('releaseRumble sent');
  } catch (error) {
    console.error(`[${stamp()}] releaseRumble failed: ${errorText(error)}`);
  }
  await delay(200);

  let stream;
  try {
    stream = native.create({
      outOptions: {
        deviceId: chosen.id,
        channelCount: CHANNELS,
        sampleRate: SAMPLE_RATE,
        sampleFormat: SAMPLE_FORMAT_16BIT,
        maxQueue: MAX_QUEUE
      }
    });
  } catch (error) {
    console.error(
      `[${stamp()}] FAIL could not open device ${chosen.id} as ${CHANNELS}ch ` +
        `${SAMPLE_RATE}Hz 16-bit: ${errorText(error)}`
    );
    console.error('PROBE_RESULT=FAIL reason=open-failed');
    shutdown(1);
    return;
  }
  active = stream;

  try {
    stream.start();
  } catch (error) {
    console.error(`[${stamp()}] FAIL could not start stream: ${errorText(error)}`);
    const result = await stop('start-failed');
    if (result.ok) {
      console.error('PROBE_RESULT=FAIL reason=start-failed');
      shutdown(1);
    } else {
      reportStopFailure(result, 'start-failed');
    }
    return;
  }

  log(`playing (cap ${MAX_MS} ms)`);
  capTimer = setTimeout(() => void stopAndExit('duration-cap', 1), MAX_MS);
  linkTimer = setInterval(() => {
    if (stopped) return;
    if (Date.now() - lastReportAt > 1000) void stopAndExit('controller-link-silent', 1);
  }, 250);

  let cursor = 0;

  const completeSequence = async () => {
    if (stopped) return;
    const result = await stop('sequence-complete');
    if (!result.ok) {
      reportStopFailure(result, 'sequence-complete');
      return;
    }
    const answer = await ask(
      'Confirm: low tone, high tone, LEFT only, RIGHT only felt as labelled? [y/N] '
    );
    const confirmed = /^y(es)?$/i.test(answer);
    log(`device=${chosen.id} host=${chosen.hostAPIName} channels=${chosen.maxOutputChannels}`);
    log(
      `PROBE_RESULT=${confirmed ? 'PASS' : 'FAIL'} discovery=ok playback=ok ` +
        `lr=${confirmed ? 'confirmed' : 'not-confirmed'}`
    );
    shutdown(confirmed ? 0 : 1);
  };

  const writeNext = () => {
    if (stopped) return;
    if (cursor >= track.totalFrames) {
      // Let the last 10 ms chunk and its fade-out tail play, then abort.
      setTimeout(() => void completeSequence(), 250);
      return;
    }
    const frames = Math.min(CHUNK_FRAMES, track.totalFrames - cursor);
    const chunk = renderChunk(track, cursor, frames);
    cursor += frames;
    let pending;
    try {
      pending = stream.write(chunk);
    } catch (error) {
      console.error(`[${stamp()}] write threw: ${errorText(error)}`);
      void stopAndExit('write-threw', 1);
      return;
    }
    if (!pending || typeof pending.then !== 'function') {
      console.error(`[${stamp()}] write did not return a promise`);
      void stopAndExit('write-failed', 1);
      return;
    }
    pending.then(
      (result) => {
        if (stopped) return;
        if (typeof result === 'string' && result.length > 0) {
          console.error(`[${stamp()}] audio stream error: ${result}`);
          void stopAndExit('stream-error', 1);
          return;
        }
        writeNext();
      },
      (error) => {
        if (stopped) return;
        console.error(`[${stamp()}] audio write failed: ${errorText(error)}`);
        void stopAndExit('write-failed', 1);
      }
    );
  };

  writeNext();
}

main().catch((error) => {
  console.error(`[${stamp()}] probe crashed:`, error);
  console.error('PROBE_RESULT=FAIL reason=crash');
  process.exit(1);
});
