import { setupNetwork } from '@yabbadabbadev/pepito';
import { handlers } from '@/mocks/handlers.js';

setupNetwork(handlers, { onUnhandledFrame: 'error' });
