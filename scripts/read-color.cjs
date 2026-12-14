// Reads the connected controller's body colour (DualsenseColor) and nothing else.
// Run with: npx electron scripts/read-color.cjs
// The serial number is never read, printed, or written.

const { app } = require('electron');

function bodyColorName(controller) {
  try {
    // controller.color is derived from the factory info; the library returns the
    // DualsenseColor enum value with Unknown as the default.
    const value = controller && controller.color;
    return typeof value === 'string' && value.length > 0 ? value : 'Unknown';
  } catch (error) {
    return `Unknown (read error: ${error && error.message ? error.message : 'unknown'})`;
  }
}

async function main() {
  let Dualsense;
  try {
    ({ Dualsense } = require('dualsense-ts'));
  } catch (error) {
    console.log('COLOR=Unknown reason=library-load-failed');
    app.exit(1);
    return;
  }

  let controller;
  try {
    controller = new Dualsense();
  } catch (error) {
    console.log('COLOR=Unknown reason=controller-construct-failed');
    app.exit(1);
    return;
  }

  const samples = [];
  const collect = () => {
    const connected = Boolean(controller.connection.active);
    const color = bodyColorName(controller);
    samples.push({ connected, color });
    if (!connected) return;
    console.log(`COLOR=${color} connected=true transport=${controller.wireless ? 'Bluetooth' : 'USB'}`);
  };

  // Factory info arrives asynchronously after the first feature reports; sample
  // over 8 s so a late value is still caught.
  for (const ms of [500, 1500, 3000, 5000, 8000]) {
    setTimeout(collect, ms);
  }

  setTimeout(() => {
    const connected = samples.some((s) => s.connected);
    const known = samples.map((s) => s.color).filter((c) => c && c !== 'Unknown');
    if (!connected) {
      console.log('COLOR=Unknown reason=no-controller-connected');
    } else if (known.length === 0) {
      console.log('COLOR=Unknown reason=controller-reported-unknown');
    }
    console.log('DONE');
    app.exit(0);
  }, 9000);
}

app.whenReady().then(main).catch((error) => {
  console.log(`COLOR=Unknown reason=crash ${error && error.message ? error.message : ''}`);
  app.exit(1);
});
