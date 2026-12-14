// Phase 1 proof gate: run with `npm run proof`.
// Loads node-hid and dualsense-ts inside the Electron main process, proves the
// native module loads, then reads connection, transport, battery and charge.
// It creates no window and does not touch the renderer.

const { app } = require('electron');

function stamp() {
  return new Date().toISOString().slice(11, 19);
}

function chargeName(value) {
  if (value === undefined || value === null) return 'unknown';
  return ['Discharging', 'Charging', 'Full'][value] || `code ${value}`;
}

function levelPercent(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? `${Math.round(value * 100)}%`
    : 'unknown';
}

async function main() {
  console.log('=== SenseDeck Phase 1 proof gate ===');
  console.log(`[${stamp()}] electron=${process.versions.electron} node=${process.versions.node} chrome=${process.versions.chrome}`);
  console.log(`[${stamp()}] platform=${process.platform} arch=${process.arch}`);

  let HID;
  try {
    HID = require('node-hid');
    console.log(`[${stamp()}] node-hid loaded from Electron main`);
  } catch (error) {
    console.error(`[${stamp()}] FAIL node-hid did not load:`, error);
    app.exit(1);
    return;
  }

  let Dualsense;
  let ChargeStatus;
  try {
    ({ Dualsense, ChargeStatus } = require('dualsense-ts'));
    console.log(`[${stamp()}] dualsense-ts loaded from Electron main`);
  } catch (error) {
    console.error(`[${stamp()}] FAIL dualsense-ts did not load:`, error);
    app.exit(1);
    return;
  }

  let sonyDevices = [];
  try {
    sonyDevices = HID.devices().filter((device) => device.vendorId === 0x054c);
  } catch (error) {
    console.error(`[${stamp()}] FAIL HID enumeration failed:`, error);
    app.exit(1);
    return;
  }

  console.log(`[${stamp()}] Sony HID devices visible: ${sonyDevices.length}`);
  for (const device of sonyDevices) {
    console.log(
      `[${stamp()}]   ${device.product || 'unknown product'} ` +
      `VID=0x${device.vendorId.toString(16)} PID=0x${device.productId.toString(16)} ` +
      `usagePage=${device.usagePage} usage=${device.usage}`
    );
  }

  if (sonyDevices.length === 0) {
    console.log(`[${stamp()}] PROOF_RESULT=FAIL no Sony HID device connected`);
    app.exit(1);
    return;
  }

  let controller;
  let finished = false;

  const snapshot = (label) => {
    if (!controller || finished) return;
    const level = controller.battery?.level?.state;
    const status = controller.battery?.status?.state;
    const wireless = controller.wireless;
    console.log(
      `[${stamp()}] ${label}: connected=${Boolean(controller.connection.active)} ` +
      `transport=${wireless === true ? 'Bluetooth' : wireless === false ? 'USB' : 'unknown'} ` +
      `battery=${levelPercent(level)} charge=${chargeName(status)}`
    );
  };

  try {
    controller = new Dualsense();
    console.log(`[${stamp()}] Dualsense constructed; waiting for input reports`);

    controller.connection.on('change', ({ active }) => {
      console.log(`[${stamp()}] connection change: connected=${active} transport=${controller.wireless ? 'Bluetooth' : 'USB'}`);
    });
    controller.battery.level.on('change', ({ state }) => {
      console.log(`[${stamp()}] battery change: ${levelPercent(state)}`);
    });
    controller.battery.status.on('change', ({ state }) => {
      console.log(`[${stamp()}] charge change: ${chargeName(state)}`);
    });
  } catch (error) {
    console.error(`[${stamp()}] FAIL Dualsense construction failed:`, error);
    app.exit(1);
    return;
  }

  for (const ms of [1000, 3500, 7000, 11000]) {
    setTimeout(() => snapshot(`t+${(ms / 1000).toFixed(1)}s`), ms);
  }

  setTimeout(() => {
    if (finished) return;
    finished = true;
    snapshot('final');
    const level = controller.battery?.level?.state;
    const connected = Boolean(controller.connection.active);
    const batteryKnown = typeof level === 'number' && Number.isFinite(level);
    const pass = connected && batteryKnown;
    console.log(
      `[${stamp()}] PROOF_RESULT=${pass ? 'PASS' : 'FAIL'} ` +
      `connected=${connected} batteryKnown=${batteryKnown}`
    );
    if (!batteryKnown) {
      console.log(`[${stamp()}] Note: battery may take ~1 s after connection; no value was reported.`);
    }
    console.log('=== end proof gate ===');
    app.exit(pass ? 0 : 1);
  }, 14000);
}

app.whenReady()
  .then(main)
  .catch((error) => {
    console.error('FAIL proof gate crashed:', error);
    app.exit(1);
  });
