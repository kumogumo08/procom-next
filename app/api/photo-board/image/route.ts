import { blockImageHandlers } from '@/lib/blockImageServer';

export const runtime = 'nodejs';
export const { POST, DELETE } = blockImageHandlers('PhotoBoard');
