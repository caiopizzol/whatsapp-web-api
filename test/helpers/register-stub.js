// register-stub.js - Preload with `node --import` to replace whatsapp-web.js with the stub

import { register } from 'module';

const stubUrl = new URL('./whatsapp-stub.js', import.meta.url).href;

const hooks = `
  export async function resolve(specifier, context, nextResolve) {
    if (specifier === 'whatsapp-web.js') {
      return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
`;

register(`data:text/javascript,${encodeURIComponent(hooks)}`);

// Marks both output streams, so a test can tell that everything logged before has arrived
let marks = 0;
process.on('SIGUSR2', () => {
  marks++;
  console.log(`[stub] mark ${marks}`);
  console.error(`[stub] mark ${marks}`);
});
