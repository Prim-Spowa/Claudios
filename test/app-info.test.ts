import { describe, it, expect } from 'vitest';
import { APP_NAME, IPC_CHANNELS, WORKFLOW_FORMAT_VERSION } from '../shared/app-info';

describe('app-info', () => {
  it('expose le nom et la version de format', () => {
    expect(APP_NAME).toBe('Claudios');
    expect(WORKFLOW_FORMAT_VERSION).toBe(1);
  });
  it('a des canaux IPC uniques', () => {
    const values = Object.values(IPC_CHANNELS);
    expect(new Set(values).size).toBe(values.length);
  });
});
