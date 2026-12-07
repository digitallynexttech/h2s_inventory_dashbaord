import { cache } from 'react';
import { auth } from './auth.js';

export const readSession = cache(async () => (await auth())?.user ?? null);
