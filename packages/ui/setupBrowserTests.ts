import { setupNetwork } from '@yabbadabbadev/pepito';
import { handlers } from '@/mocks/handlers.ts';

setupNetwork(handlers, { onUnhandledFrame: 'error' });
